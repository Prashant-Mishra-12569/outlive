import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Stop, allSay, approvalUsed, balanceOf, connectTo, holdings, nextAmount, passkeyOf, patient, planTransfer, signTransfer, stellarTime, transferTokens, tryTransferOnAll,
  type Holding, type LimitedToken, type Wallet,
} from '@outlive/core';
import { FullAddress, PLACES, Problem, Sheet, Working, amount, short, type Message } from '@outlive/ui';
import { NewAddress, OpenToOthers } from './parts';
import { comparePasted, type Rescue } from './requests';
import type { Site } from './site';
import { store } from './store';
import { comeBack, goToPage, useAccepted } from './tabs';
import { explain } from './words';

interface Props { rescue: Rescue; site: Site; wallet: Wallet; onOther: () => void; onFinished: () => Promise<void> }
interface Moving { token: LimitedToken; amount: bigint; before: bigint; approval: string; approved: number }
/** An approval works for about 5 minutes. After a little more than that it can never move anything. */
const APPROVAL_IS_OVER = 7 * 60_000;
/** Time to read the balances on the Outlive page, before this screen comes back for the next part. */
const TIME_TO_READ = 5000;

/**
 * The way for real money, and its practice with test money. Our contract is not in between: the passkey approves one
 * plain transfer of one token. Then the next one, until the person is finished.
 */
export function OneByOne({ rescue, site, wallet, onOther, onFinished }: Props) {
  const { network } = PLACES[rescue.place], real = network.money === 'real';
  const [tokens, setTokens] = useState<Holding[]>();
  const [unread, setUnread] = useState<string[]>([]);
  const [chosen, setChosen] = useState('');
  const [trial, setTrial] = useState<{ cost: bigint; waking: bigint }>();
  const [typed, setTyped] = useState('');
  const [understood, setUnderstood] = useState(!real);
  /** The first small part has arrived. From now on we go up to the limit. */
  const [tried, setTried] = useState(rescue.tried === wallet.address);
  const [moving, setMoving] = useState<Moving>();
  /** The approval is too old to work, and we have looked since: it was not used. */
  const [over, setOver] = useState(false);
  const [arrived, setArrived] = useState('');
  const [busy, setBusy] = useState('Reading your tokens from Stellar…');
  const [problem, setProblem] = useState<Message & { needsToken?: boolean }>();
  /** The old wallet holds another amount than a moment ago. It stays on the screen while we read and try again. */
  const [changed, setChanged] = useState(false);
  const [round, setRound] = useState(0);
  /** Only the newest trial may change the screen. */
  const newest = useRef(0);

  const allowed = transferTokens(network.passphrase), limits = new Map(allowed.map((t) => [t.contract, t]));
  const token = limits.get(chosen), held = tokens?.find((t) => t.contract === chosen)?.amount ?? 0n;
  const part = token && held > 0n ? nextAmount(token, held, tried) : 0n;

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
      const servers = await connectTo(network.rpc, network.agree);
      const { list, silent } = await allSay(servers, async (s) => {
        const missing: string[] = [];
        return { list: await holdings(s, network.passphrase, wallet.address, transferTokens(network.passphrase), (t) => missing.push(t.code)), silent: missing };
      });
      setUnread(silent);
      setTokens(list);
      setChosen((c) => (list.some((t) => t.contract === c) ? c : list[0]?.contract ?? ''));
      setRound((n) => n + 1);
    } catch (e) { await fail(e); } finally { setBusy(''); }
  }, [wallet.address, network, fail]);
  useEffect(() => { void load(); }, [load]);

  const plan = useCallback(() => planTransfer({ networkPassphrase: network.passphrase, from: wallet.address, to: rescue.to, token: chosen, amount: part }), [network, wallet.address, rescue.to, chosen, part]);
  /** Every connection must say that it works, and for the same price. */
  const tryIt = useCallback(async () => {
    const servers = await connectTo(network.rpc, network.agree), now = plan();
    return { servers, now, trial: await tryTransferOnAll(servers, now, wallet) };
  }, [network, plan, wallet]);

  // Try it by itself every time the choice changes. Nothing moves in a trial.
  useEffect(() => {
    newest.current += 1;
    const mine = newest.current;
    setTrial(undefined);
    if (part < 1n || moving) return;
    setProblem(undefined);
    setBusy('Trying it without moving anything…');
    void (async () => {
      try {
        const { trial: now } = await tryIt();
        if (mine !== newest.current) return;
        setTrial(now);
        const saved = await store.get(rescue.id);
        if (saved?.state === 'needs-token') await store.put({ ...saved, state: 'waiting' });
      } catch (e) {
        if (mine === newest.current) await fail(e);
      } finally {
        if (mine === newest.current) setBusy('');
      }
    })();
  }, [part, tryIt, fail, rescue.id, round, moving]);

  const move = async () => {
    if (!token) return;
    setProblem(undefined);
    setArrived('');
    setChanged(false);
    setBusy('Trying it one more time…');
    try {
      const { servers, now, trial: again } = await tryIt();
      if (trial && again.cost > trial.cost + trial.cost / 10n) {
        setTrial(again);
        setProblem({ title: 'The cost went up', text: 'Nothing moved. Look at the new cost, then press the button again.' });
        return;
      }
      const before = await allSay(servers, (s) => balanceOf(s, network.passphrase, token.contract, wallet.address));
      if (before !== held) { setChanged(true); await load(); return; }
      // The clock and the newest ledger of every connection. The older ledger counts, so the approval never lasts too long.
      await Promise.all(servers.map((s) => patient(() => stellarTime(s))));
      const ledger = Math.min(...await Promise.all(servers.map(async (s) => (await patient(() => s.getLatestLedger())).sequence)));
      setBusy('Use your passkey to approve. Your browser asks for it now.');
      const approval = await signTransfer(ledger, now, wallet, passkeyOf(site.host)), saved = await store.get(rescue.id);
      // Forgotten in the meantime, because the page changed to the other money.
      if (!saved) throw new Error('This rescue is over. Start again on the Outlive page.');
      await store.put({ ...saved, state: 'approved', approval });
      setOver(false);
      setMoving({ token, amount: now.amount, before: held, approval, approved: Date.now() });
      await goToPage(rescue.siteTab);
    } catch (e) { await fail(e); } finally { setBusy(''); }
  };

  // After the approval we only watch the old wallet, until the page has sent it.
  useEffect(() => {
    if (!moving) return;
    let on = true;
    const look = async () => {
      try {
        const servers = await connectTo(network.rpc, network.agree);
        // Stellar remembers a used approval for as long as it could work. After that the balance says it.
        const [used, now] = await Promise.all([
          allSay(servers, (s) => approvalUsed(s, moving.approval)), allSay(servers, (s) => balanceOf(s, network.passphrase, moving.token.contract, wallet.address)),
        ]);
        if (!on) return;
        if (used || (now !== undefined && now <= moving.before - moving.amount)) {
          const saved = await store.get(rescue.id);
          if (saved) await store.put({ ...saved, tried: wallet.address });
          setTried(true);
          setArrived(`${amount(moving.amount, moving.token.decimals)} ${moving.token.code} left your old wallet.`);
          setMoving(undefined);
          void load();
          return;
        }
        if (Date.now() > moving.approved + APPROVAL_IS_OVER) setOver(true);
      } catch { /* we look again in a moment */ }
      if (on) setTimeout(() => void look(), 3000);
    };
    void look();
    return () => { on = false; };
  }, [moving, network, wallet.address, rescue.id, load]);

  // One part has arrived, and the person looks at the Outlive page. If we see nothing more, that was all, and the page
  // says so by itself. If there is more, this screen comes back when it is ready for the next part.
  const nothingLeft = tokens?.length === 0 && unread.length === 0, asks = !!problem?.needsToken;
  const finish = useRef(onFinished);
  useEffect(() => { finish.current = onFinished; });
  useEffect(() => {
    if (!arrived || busy || asks) return;
    if (nothingLeft) { void finish.current(); return; }
    const back = setTimeout(() => void comeBack(rescue.siteTab), TIME_TO_READ);
    return () => clearTimeout(back);
  }, [arrived, busy, asks, nothingLeft, rescue.siteTab]);

  useAccepted(asks && !busy, () => tryIt().then(() => true, (e: unknown) => e instanceof Stop && !['NEW_WALLET_CANNOT_HOLD', 'NO_CONNECTION', 'NOT_AGREED'].includes(e.code)),
    () => { setRound((n) => n + 1); void comeBack(rescue.siteTab); });

  if (moving) return <Approved moving={moving} over={over} real={real} to={rescue.to} onPage={() => void goToPage(rescue.siteTab)} onAgain={() => { setMoving(undefined); void load(); }} />;

  const same = comparePasted(typed, rescue.to) === 'same';
  return (
    <Sheet step={2} title={!arrived ? 'We found your wallet' : tokens?.length ? 'Now the next part' : 'This part has arrived'}>
      {arrived && <p className="good" role="status">{arrived} The Outlive page shows both balances.</p>}
      <details><summary>{short(wallet.address)}</summary><FullAddress value={wallet.address} /></details>
      <OpenToOthers wallet={wallet} />
      <p className="soft">One token at a time. Your passkey approves each one.</p>
      {tokens && tokens.length > 0 && (
        <ul className="rows" aria-label="Your tokens">
          {tokens.map((t) => (
            <li key={t.contract}>
              <label>
                <input type="radio" name="token" checked={chosen === t.contract} disabled={!!busy} onChange={() => { setArrived(''); setChanged(false); setChosen(t.contract); }} />
                <span>{t.code}</span><b>{amount(t.amount, t.decimals)}</b>
              </label>
            </li>
          ))}
        </ul>
      )}
      <p className="soft">We look only for {allowed.map((t) => t.code).join(', ')} here. You may hold other tokens that we do not show.</p>
      {unread.length > 0 && <p className="warning">We could not read {unread.join(' and ')}. You may still hold some of it. Try again in a minute.</p>}
      {tokens?.length === 0 && <p className="warning">We see none of these tokens in this wallet now.</p>}
      {busy && <Working>{busy}</Working>}
      {changed && <p className="warning" role="status">The amount in your old wallet changed, so we stopped. Nothing moved. Look at the new amount, then press the button again.</p>}
      {trial && !busy && <p className="good" role="status">We tried it, and nothing moved. It works.</p>}
      {problem && (
        <Problem {...problem}>
          {problem.needsToken && <button onClick={() => void goToPage(rescue.siteTab)}>Go to the Outlive page</button>}
          {!busy && <button onClick={() => void load()}>Try again</button>}
        </Problem>
      )}
      {token && part > 0n && (
        <>
          {!tried && part < held && (
            <p className="soft"><b>This goes in two parts.</b> First only {amount(part, token.decimals)} {token.code}, so you can see that it arrives in your new wallet. Then the other {amount(held - part, token.decimals)} {token.code}. You approve each part.</p>
          )}
          <ul className="rows" aria-label="What moves now">
            <li><span>You move now{tried && part < held && <small>Our limit for one move is {amount(token.most, token.decimals)} {token.code}. The rest comes after.</small>}</span><b>{amount(part, token.decimals)} {token.code}</b></li>
            <li>Network cost, paid by the new wallet<b>{trial ? `${amount(trial.cost)} XLM` : '…'}<small>at most</small></b></li>
            <li>Outlive fee<b>None</b></li>
          </ul>
          {trial && trial.waking > 0n && (
            <div className="warning">
              <h2>Your old wallet sleeps</h2>
              <p>Nobody used it for some months, so Stellar put it away. This move wakes it up. That costs about {amount(trial.waking)} XLM of the cost above, only this one time. It goes to the Stellar network, not to us.</p>
            </div>
          )}
          <NewAddress to={rescue.to} typed={typed} onType={setTyped} />
          {real && (
            <label className="understand"><input type="checkbox" checked={understood} disabled={!!busy} onChange={(e) => setUnderstood(e.target.checked)} />
              <span>Beta, not audited. This moves real money, and nobody can undo it. We move at most {allowed.map((t) => `${amount(t.most, t.decimals).replace(/\.00$/, '')} ${t.code}`).join(', ')} at a time. <b>I understand</b></span></label>
          )}
          <p className="soft">Your browser asks for the same passkey once more. It may want your finger, your face or the PIN of this computer.</p>
          <button className="main" disabled={!!busy || !trial || !same || !understood} onClick={() => void move()}>Move this token</button>
        </>
      )}
      {tokens?.length === 0 ? <button disabled={!!busy} onClick={() => void onFinished()}>I am finished</button>
        : tried ? <button className="quiet" disabled={!!busy} onClick={() => void onFinished()}>Stop here. The rest stays in the old wallet</button>
        : <button className="quiet" disabled={!!busy} onClick={onOther}>This is not my wallet</button>}
    </Sheet>
  );
}

function Approved({ moving, over, real, to, onPage, onAgain }: { moving: Moving; over: boolean; real: boolean; to: string; onPage: () => void; onAgain: () => void }) {
  return (
    <Sheet step={3} title="Your passkey approved it">
      <ul className="rows"><li>Approved<b>{amount(moving.amount, moving.token.decimals)} {moving.token.code}</b></li></ul>
      <div className="field">It goes to<FullAddress value={to} /></div>
      <p className="soft">Nothing has moved yet. Your new wallet signs last, on the Outlive page. We opened that page for you. When this part has arrived, we bring you back here if there is more to move.</p>
      <p className="soft">The approval works for this one move, for about 5 minutes.</p>
      {over ? <p className="warning">The approval has run out, and we did not see this amount leave your old wallet. You can approve it again.</p> : <Working>Waiting until {real ? 'the token has' : 'the test token has'} moved…</Working>}
      <button className="main" onClick={onPage}>Go to the Outlive page</button>
      {over ? <button onClick={onAgain}>Approve it again</button> : <button className="quiet" onClick={onAgain}>It did not work? Go back</button>}
    </Sheet>
  );
}
