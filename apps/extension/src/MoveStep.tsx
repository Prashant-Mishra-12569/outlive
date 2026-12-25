import { useCallback, useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { StrKey } from '@stellar/stellar-sdk';
import {
  KNOWN_TOKENS, MAX_MOVES, Stop, balanceOf, connect, holdings, passkeyOf, planRescue, readToken, signRescue, stellarTime, tryRescue,
  type Holding, type Wallet,
} from '@outlive/core';
import { FullAddress, NETWORK, Problem, Sheet, Working, amount, short, type Message } from '@outlive/ui';
import { comparePasted, type Rescue } from './requests';
import type { Site } from './site';
import { store } from './store';
import { COST_CHANGED, explain } from './words';

interface Props { rescue: Rescue; site: Site; wallet: Wallet; onOther: () => void; onApproved: (approval: string) => Promise<void> }

const KNOWN = KNOWN_TOKENS[NETWORK.passphrase]!;

export function MoveStep({ rescue, site, wallet, onOther, onApproved }: Props) {
  const [tokens, setTokens] = useState<Holding[]>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [trial, setTrial] = useState<{ seconds: string; waking: bigint }>();
  const [typed, setTyped] = useState('');
  /** Known tokens that gave no answer. */
  const [unread, setUnread] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState('Reading your tokens from Stellar…');
  const [problem, setProblem] = useState<Message & { needsToken?: boolean; stuck?: string | undefined }>();
  const [round, setRound] = useState(0);
  /** Only the newest trial may change the screen. */
  const newest = useRef(0);

  const fail = useCallback(async (e: unknown) => {
    const needsToken = e instanceof Stop && e.code === 'NEW_WALLET_CANNOT_HOLD' && !!e.detail;
    setProblem({ ...explain(e, 'move'), needsToken, stuck: e instanceof Stop && e.code === 'TOKEN_STUCK' ? e.detail : undefined });
    const now = await store.get(rescue.id);
    if (now && needsToken) await store.put({ ...now, state: 'needs-token', token: e.detail! });
  }, [rescue.id]);

  const load = useCallback(async () => {
    setProblem(undefined);
    setBusy('Reading your tokens from Stellar…');
    try {
      const server = await connect(NETWORK.rpc);
      const silent: string[] = [];
      const held = await holdings(server, NETWORK.passphrase, wallet.address, KNOWN, (t) => silent.push(t.code));
      setUnread(silent);
      setTokens(held);
      setChosen(held.slice(0, MAX_MOVES).map((t) => t.contract));
    } catch (e) { await fail(e); } finally { setBusy(''); }
  }, [wallet.address, fail]);
  useEffect(() => { void load(); }, [load]);

  const plan = useCallback((now: number) => planRescue({
    networkPassphrase: NETWORK.passphrase, rescueContract: NETWORK.rescueContract, from: wallet.address, to: rescue.to,
    moves: (tokens ?? []).filter((t) => chosen.includes(t.contract)).map((t) => ({ token: t.contract, amount: t.amount })),
  }, now), [tokens, chosen, wallet.address, rescue.to]);

  // Try the rescue by itself every time the choice changes. Nothing moves in a trial.
  useEffect(() => {
    newest.current += 1;
    const mine = newest.current;
    setTrial(undefined);
    if (!chosen.length) return;
    setProblem(undefined);
    setBusy('Trying it without moving anything…');
    const start = performance.now();
    void (async () => {
      try {
        const server = await connect(NETWORK.rpc);
        const { waking } = await tryRescue(server, plan(await stellarTime(server)), wallet);
        if (mine !== newest.current) return;
        setTrial({ seconds: ((performance.now() - start) / 1000).toFixed(1), waking });
        const now = await store.get(rescue.id);
        if (now?.state === 'needs-token') await store.put({ ...now, state: 'waiting' });
      } catch (e) {
        if (mine === newest.current) await fail(e);
      } finally {
        if (mine === newest.current) setBusy('');
      }
    })();
  }, [chosen, plan, fail, rescue.id, round, wallet]);

  const move = async () => {
    setProblem(undefined);
    setBusy('Trying it one more time…');
    try {
      const server = await connect(NETWORK.rpc);
      const now = plan(await stellarTime(server));
      const { waking } = await tryRescue(server, now, wallet);
      if (trial && waking > trial.waking + trial.waking / 10n) {
        setTrial({ ...trial, waking });
        setProblem(COST_CHANGED);
        return;
      }
      setBusy('Use your passkey to approve. Your browser asks for it now.');
      await onApproved(await signRescue(server, now, wallet, passkeyOf(site.host)));
    } catch (e) { await fail(e); } finally { setBusy(''); }
  };

  const picked = (tokens ?? []).filter((t) => chosen.includes(t.contract));
  const stuck = tokens?.find((t) => t.contract === problem?.stuck)?.code;
  const pasted = comparePasted(typed, rescue.to), same = pasted === 'same';
  return (
    <Sheet step={2} title="We found your wallet">
      <details><summary>{short(wallet.address)}</summary><FullAddress value={wallet.address} /></details>
      {wallet.kind === 'passkey-kit' && wallet.open && (
        <div className="warning">
          <h2>Move everything out soon</h2>
          <p>This old kind of wallet has a publicly known weakness: a stranger can put another passkey in it, and then yours does not open it any more. Your passkey still fits today. Do not send anything to this wallet again.</p>
        </div>
      )}
      {tokens && tokens.length > 0 && (
        <ul className="rows" aria-label="Your tokens">
          {tokens.map((t) => (
            <li key={t.contract}>
              <label>
                <input type="checkbox" checked={chosen.includes(t.contract)} disabled={!!busy || adding || (!chosen.includes(t.contract) && chosen.length >= MAX_MOVES)}
                  onChange={(e) => { const on = e.target.checked; setChosen((c) => (on ? [...c, t.contract] : c.filter((x) => x !== t.contract))); }} />
                <span>{t.code}{!KNOWN.some((k) => k.contract === t.contract) && <small>You added it. We do not know this token: {short(t.contract)}</small>}</span><b>{amount(t.amount, t.decimals)}</b>
              </label>
            </li>
          ))}
        </ul>
      )}
      {tokens && tokens.length > MAX_MOVES && <p className="soft">One rescue moves at most {MAX_MOVES} tokens. Move the others with a second rescue afterwards.</p>}
      {unread.length > 0 && <p className="warning">We could not read this token: {unread.join(', ')}. You may still hold some of it. Try again in a minute.</p>}
      {tokens?.length === 0 && <p className="warning">We see no tokens in this wallet. If you rescued it before, look into your new wallet. If you know there is one, add it below.</p>}
      {tokens && (
        <AddToken owner={wallet.address} known={tokens} disabled={!!busy} busy={adding} setBusy={setAdding} onAdd={(t) => {
          setTokens((all) => [...all ?? [], t]);
          setChosen((c) => (c.length < MAX_MOVES ? [...c, t.contract] : c));
        }} />
      )}
      {busy && <Working>{busy}</Working>}
      {trial && !busy && <p className="good" role="status">We tried it, and nothing moved. It works. The trial took {trial.seconds} seconds.</p>}
      {trial && !busy && trial.waking > 0n && (
        <div className="warning">
          <h2>Your old wallet sleeps</h2>
          <p>Nobody used it for some months, so Stellar put it away. This rescue wakes it up. That costs about {amount(trial.waking)} XLM, and your new wallet pays it. You see the exact cost once more before you send.</p>
        </div>
      )}
      {problem && (
        <Problem {...problem} title={stuck ? `${stuck} does not move` : problem.title}>
          {problem.needsToken && <button onClick={() => void browser.tabs.update(rescue.siteTab, { active: true })}>Go to the Outlive page</button>}
          {!busy && <button onClick={() => (tokens ? setRound(round + 1) : void load())}>Try again</button>}
        </Problem>
      )}
      {picked.length > 0 && (
        <>
          {/* We do not show the address that the page sent until it is the same. Otherwise people copy it from here, and the check protects nobody. */}
          {same ? <div className="field">Your tokens go to<FullAddress value={rescue.to} /><small>Look into your new wallet once more. Does it show the same last 6 characters?</small></div> : (
            <label className="field">Paste the address of your new wallet
              <input name="new-address" className="mono" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="G…" autoComplete="off" spellCheck={false} />
              <small>Open your new wallet, copy its address there and paste it here. Do not copy it from a web page. Only a test wallet shows its address on the Outlive page.</small>
              {pasted === 'not-whole' && <small className="wrong" role="alert">This is not a whole address. It starts with G and has 56 characters.</small>}
              {pasted === 'another' && <small className="wrong" role="alert">This is not the address that the Outlive page sent us. Maybe another account is open in your wallet. If you copied the right one, stop: your tokens would go to a stranger.</small>}
            </label>
          )}
          <p className="soft">You receive exactly these amounts, or nothing moves. The new wallet pays the network cost. You see it before you send.</p>
          <p className="soft">Your browser asks for the same passkey once more. It may want your finger, your face or the PIN of this computer.</p>
          <button className="main" disabled={!!busy || adding || !trial || !same} onClick={() => void move()}>Move these tokens</button>
        </>
      )}
      <button className="quiet" disabled={!!busy || adding} onClick={onOther}>This is not my wallet</button>
    </Sheet>
  );
}

function AddToken({ owner, known, disabled, busy, setBusy, onAdd }: {
  owner: string; known: Holding[]; disabled: boolean; busy: boolean; setBusy: (busy: boolean) => void; onAdd: (t: Holding) => void;
}) {
  const [contract, setContract] = useState('');
  const [note, setNote] = useState('');
  const value = contract.trim();
  const add = async () => {
    setNote('');
    if (known.some((t) => t.contract === value)) { setNote('This token is already in the list.'); return; }
    setBusy(true);
    try {
      const server = await connect(NETWORK.rpc);
      const [token, held] = await Promise.all([
        readToken(server, NETWORK.passphrase, value), balanceOf(server, NETWORK.passphrase, value, owner),
      ]);
      if (!token) setNote('We cannot read a token at this address.');
      else if (!held) setNote(`Your old wallet holds no ${token.code}.`);
      else { onAdd({ ...token, amount: held }); setContract(''); }
    } catch (e) { setNote(explain(e, 'move').text); } finally { setBusy(false); }
  };
  return (
    <details>
      <summary>A token is missing?</summary>
      <form className="buttons" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <p className="soft">We check a known list and may not see every token. Add a token by its address.</p>
        <label className="field">Token address
          <input name="token" className="mono" value={contract} onChange={(e) => setContract(e.target.value)} placeholder="C…" autoComplete="off" spellCheck={false} />
        </label>
        <button disabled={disabled || busy || !StrKey.isValidContract(value)}>Add a token</button>
        {note && <p role="status">{note}</p>}
      </form>
    </details>
  );
}
