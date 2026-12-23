import { useCallback, useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { StrKey } from '@stellar/stellar-sdk';
import {
  KNOWN_TOKENS, MAX_FLOORS, Stop, balanceOf, connect, holdings, planExit, readToken, signExit, tryExit,
  type Holding, type Wallet,
} from '@outlive/core';
import { FullAddress, NETWORK, Problem, Sheet, Working, amount, short, type Message } from '@outlive/ui';
import { passkeyOf } from './passkey';
import type { Rescue } from './requests';
import type { Site } from './site';
import { store } from './store';
import { explain } from './words';

interface Props { rescue: Rescue; site: Site; wallet: Wallet; onApproved: (approval: string) => Promise<void> }

export function MoveStep({ rescue, site, wallet, onApproved }: Props) {
  const [tokens, setTokens] = useState<Holding[]>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [trial, setTrial] = useState<{ seconds: string }>();
  const [last6, setLast6] = useState('');
  const [busy, setBusy] = useState('Reading your tokens from Stellar…');
  const [problem, setProblem] = useState<Message & { needsToken?: boolean }>();
  const [round, setRound] = useState(0);
  /** Only the newest trial may change the screen. */
  const newest = useRef(0);

  const fail = useCallback(async (e: unknown) => {
    const needsToken = e instanceof Stop && e.code === 'NEW_WALLET_CANNOT_HOLD' && !!e.detail;
    setProblem({ ...explain(e, 'move'), needsToken });
    const now = await store.get(rescue.id);
    if (now && needsToken) await store.put({ ...now, state: 'needs-token', token: e.detail! });
  }, [rescue.id]);

  const load = useCallback(async () => {
    setProblem(undefined);
    setBusy('Reading your tokens from Stellar…');
    try {
      const server = await connect(NETWORK.rpc);
      const held = await holdings(server, NETWORK.passphrase, wallet.address, KNOWN_TOKENS[NETWORK.passphrase]!);
      setTokens(held);
      setChosen(held.slice(0, MAX_FLOORS).map((t) => t.contract));
    } catch (e) { await fail(e); } finally { setBusy(''); }
  }, [wallet.address, fail]);
  useEffect(() => { void load(); }, [load]);

  const plan = useCallback(() => planExit({
    networkPassphrase: NETWORK.passphrase, exitContract: NETWORK.exitContract, from: wallet.address, to: rescue.to,
    moves: (tokens ?? []).filter((t) => chosen.includes(t.contract)).map((t) => ({ token: t.contract, amount: t.amount })),
  }), [tokens, chosen, wallet.address, rescue.to]);

  // Try the exit by itself every time the choice changes. Nothing moves in a trial.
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
        await tryExit(await connect(NETWORK.rpc), plan());
        if (mine !== newest.current) return;
        setTrial({ seconds: ((performance.now() - start) / 1000).toFixed(1) });
        const now = await store.get(rescue.id);
        if (now?.state === 'needs-token') await store.put({ ...now, state: 'waiting' });
      } catch (e) {
        if (mine === newest.current) await fail(e);
      } finally {
        if (mine === newest.current) setBusy('');
      }
    })();
  }, [chosen, plan, fail, rescue.id, round]);

  const move = async () => {
    setProblem(undefined);
    setBusy('Trying it one more time…');
    try {
      const server = await connect(NETWORK.rpc);
      const now = plan();
      await tryExit(server, now);
      setBusy('Use your passkey to approve. Your browser asks for it now.');
      await onApproved(await signExit(server, now, wallet, passkeyOf(site.host)));
    } catch (e) { await fail(e); } finally { setBusy(''); }
  };

  const picked = (tokens ?? []).filter((t) => chosen.includes(t.contract));
  const typed = last6.trim().toUpperCase();
  const sameEnd = typed === rescue.to.slice(-6);
  return (
    <Sheet step={2} title="We found your wallet">
      <details><summary>{short(wallet.address)}</summary><FullAddress value={wallet.address} /></details>
      {tokens && tokens.length > 0 && (
        <ul className="rows" aria-label="Your tokens">
          {tokens.map((t) => (
            <li key={t.contract}>
              <label>
                <input type="checkbox" checked={chosen.includes(t.contract)} disabled={!!busy}
                  onChange={(e) => setChosen(e.target.checked ? [...chosen, t.contract] : chosen.filter((c) => c !== t.contract))} />
                {t.code}<b>{amount(t.amount, t.decimals)}</b>
              </label>
            </li>
          ))}
        </ul>
      )}
      {tokens?.length === 0 && <p className="warning">We see no tokens in this wallet. If you know there is one, add it below.</p>}
      {tokens && (
        <AddToken owner={wallet.address} known={tokens} disabled={!!busy} onAdd={(t) => {
          setTokens([...tokens, t]);
          if (chosen.length < MAX_FLOORS) setChosen([...chosen, t.contract]);
        }} />
      )}
      {busy && <Working>{busy}</Working>}
      {trial && !busy && <p className="good" role="status">We tried it, and nothing moved. It works. The trial took {trial.seconds} seconds.</p>}
      {problem && (
        <Problem {...problem}>
          {problem.needsToken && <button onClick={() => void browser.tabs.update(rescue.siteTab, { active: true })}>Go to the Outlive page</button>}
          {!busy && <button onClick={() => (tokens ? setRound(round + 1) : void load())}>Try again</button>}
        </Problem>
      )}
      {picked.length > 0 && (
        <>
          {/* The end stays hidden until it is typed. Otherwise people copy it from here, and the check protects nobody. */}
          <div className="field">Your new wallet{sameEnd ? <FullAddress value={rescue.to} />
            : <div className="address"><code>{rescue.to.slice(0, -6)}<span aria-label="6 hidden characters">______</span></code></div>}
          </div>
          <label className="field">Type the last 6 characters of your new wallet
            <input name="last6" className="mono" value={last6} onChange={(e) => setLast6(e.target.value)} maxLength={6} autoComplete="off" spellCheck={false} />
            <small>Open your new wallet and read them there. A test wallet shows them on the Outlive page.</small>
            {typed.length === 6 && !sameEnd && <small className="wrong" role="alert">These are not the same. If you typed them right, stop: the tokens would go to another wallet.</small>}
          </label>
          <p className="soft">You receive exactly these amounts, or nothing moves. The new wallet pays the network cost. You see it before you send.</p>
          <p className="soft">Your browser asks for the same passkey once more. It may want your finger, your face or the PIN of this computer.</p>
          <button className="main" disabled={!!busy || !trial || !sameEnd} onClick={() => void move()}>Move these tokens</button>
        </>
      )}
    </Sheet>
  );
}

function AddToken({ owner, known, disabled, onAdd }: {
  owner: string; known: Holding[]; disabled: boolean; onAdd: (t: Holding) => void;
}) {
  const [contract, setContract] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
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
      if (!token) setNote('This address is not a token.');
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
