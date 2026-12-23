import { useEffect, useState } from 'react';
import type { Transaction } from '@stellar/stellar-sdk';
import {
  KNOWN_TOKENS, Stop, acceptToken, balanceOf, connect, prepareSend, readToken, send, sendExit, type ExitPlan, type Token,
} from '@outlive/core';
import { FullAddress, NETWORK, Problem, Sheet, Working, amount, txLink, type Message } from '@outlive/ui';
import { askExtension } from './extension';
import { connectFreighter, keptTestWallet, makeTestWallet, type NewWallet } from './new-wallet';

interface Ready { transaction: Transaction; plan: ExitPlan; maxCost: bigint; tokens: Token[] }
interface Line { code: string; decimals: number; oldBefore: bigint; oldAfter: bigint; newBefore: bigint; newAfter: bigint }
interface Done { hash: string; cost: bigint; lines: Line[]; from: string; to: string }

type View =
  | { at: 'wallet' }
  | { at: 'extension'; waiting: boolean; needsToken?: string }
  | { at: 'approved'; ready: Ready }
  | { at: 'done'; done: Done };

function explain(e: unknown): Message {
  if (e instanceof Stop) return { title: 'We stopped', text: e.message, ...(e.detail && { detail: `${e.code}: ${e.detail}` }) };
  return { title: 'That did not work', text: e instanceof Error ? e.message : String(e) };
}
/** An approval that waited too long cannot be used, so start again. */
const START_AGAIN = 'The approval works for about 5 minutes. If it ran out, start again. Nothing moved.';

export function Rescue() {
  const [wallet, setWallet] = useState<NewWallet | undefined>(keptTestWallet);
  const [view, setView] = useState<View>({ at: 'wallet' });
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState<Message>();

  const run = async (doing: string, work: () => Promise<void>) => {
    setProblem(undefined);
    setBusy(doing);
    try { await work(); } catch (e) { setProblem(explain(e)); } finally { setBusy(''); }
  };

  const waiting = view.at === 'extension' && view.waiting;
  useEffect(() => {
    if (!waiting || !wallet) return;
    let on = true;
    const ask = async () => {
      const reply = await askExtension(wallet.address);
      if (!on) return;
      if (reply.state === 'approved') { on = false; void open(reply.approval, wallet); return; }
      if (reply.state === 'missing' || reply.state === 'closed' || reply.state === 'refused') {
        on = false;
        setView({ at: 'extension', waiting: false });
        setProblem({
          missing: { title: 'We cannot find the Outlive extension', text: 'Add it to Chrome on this computer, then reload this page. The steps are below.' },
          closed: { title: 'The rescue tab was closed', text: 'Nothing moved. Start again when you are ready.' },
          refused: { title: 'The extension did not accept this page', text: 'Nothing moved. Reload this page and try again.' },
        }[reply.state]);
        return;
      }
      setView({ at: 'extension', waiting: true, ...(reply.state === 'needs-token' && { needsToken: reply.token }) });
      setTimeout(() => { if (on) void ask(); }, 1000);
    };
    void ask();
    return () => { on = false; };
  }, [waiting, wallet]);

  /** Reads the approval, checks that it is our exit to this wallet, and tries it. */
  const open = (approval: string, to: NewWallet) => run('Checking the approval…', async () => {
    try {
      const server = await connect(NETWORK.rpc);
      const ready = await prepareSend(server, approval, {
        networkPassphrase: NETWORK.passphrase, exitContract: NETWORK.exitContract, to: to.address,
      });
      const known = KNOWN_TOKENS[NETWORK.passphrase]!;
      const tokens = await Promise.all(ready.plan.moves.map(async ({ token }) =>
        known.find((t) => t.contract === token) ?? await readToken(server, NETWORK.passphrase, token)
          ?? { code: 'Token', contract: token, decimals: 0 }));
      setView({ at: 'approved', ready: { ...ready, tokens } });
    } catch (e) {
      setView({ at: 'extension', waiting: false });
      throw e;
    }
  });

  const move = (ready: Ready, by: NewWallet) => run('Your new wallet signs now…', async () => {
    const server = await connect(NETWORK.rpc);
    const { from, to } = ready.plan;
    const read = () => Promise.all(ready.tokens.map((t) => Promise.all([from, to].map((who) =>
      balanceOf(server, NETWORK.passphrase, t.contract, who).then((b) => b ?? 0n)))));
    const before = await read();
    const signed = await by.sign(ready.transaction);
    setBusy('Sending it to Stellar and waiting until it is final…');
    const { hash, cost } = await sendExit(server, signed);
    const after = await read();
    setView({
      at: 'done',
      done: {
        hash, cost, from, to,
        lines: ready.tokens.map((t, i) => ({
          code: t.code, decimals: t.decimals,
          oldBefore: before[i]![0]!, oldAfter: after[i]![0]!, newBefore: before[i]![1]!, newAfter: after[i]![1]!,
        })),
      },
    });
  });

  const accept = (token: string, by: NewWallet) => run('Your new wallet signs now…', async () => {
    const server = await connect(NETWORK.rpc);
    const { transaction } = await acceptToken(server, NETWORK.passphrase, token, by.address);
    await send(server, await by.sign(transaction));
    setView({ at: 'extension', waiting: true });
    setProblem({ title: 'Your new wallet accepts this token now', text: 'Go back to the rescue tab and press "Try again".' });
  });

  const trouble = problem && <Problem {...problem} />;

  if (view.at === 'done') return <Finished done={view.done} />;

  if (view.at === 'approved' && wallet) {
    const { ready } = view;
    return (
      <Sheet step={3} title="Your new wallet signs last">
        <p className="soft">Your passkey approved this exit. We tried it once more, and nothing moved yet.</p>
        <ul className="rows" aria-label="What moves">
          {ready.plan.moves.map((m, i) => (
            <li key={m.token}>{ready.tokens[i]!.code}<b>{amount(m.amount, ready.tokens[i]!.decimals)}</b></li>
          ))}
          <li>Network cost, paid by the new wallet<b>{amount(ready.maxCost)} XLM<small>at most</small></b></li>
        </ul>
        <div className="field">To your new wallet<FullAddress value={ready.plan.to} /></div>
        <p className="soft">You receive exactly these amounts, or nothing moves.</p>
        {busy && <Working>{busy}</Working>}
        {trouble}
        {problem && <p className="soft">{START_AGAIN}</p>}
        <button className="main" disabled={!!busy} onClick={() => void move(ready, wallet)}>Move these tokens</button>
        {problem && <button disabled={!!busy} onClick={() => { setProblem(undefined); setView({ at: 'extension', waiting: false }); }}>Start again</button>}
      </Sheet>
    );
  }

  if (view.at === 'extension' && wallet) {
    return (
      <Sheet step={2} title={view.waiting ? 'Continue in the rescue tab' : 'Rescue with the extension'}>
        <p className="soft">{view.waiting
          ? 'The Outlive extension opened a new tab. Find your old wallet there and approve the exit. Keep this page open.'
          : 'The extension uses the passkey of the old site. We send it your new address and nothing else.'}</p>
        <div className="field">Your new wallet<FullAddress value={wallet.address} /></div>
        {view.waiting && !busy && <Working>Waiting for your approval…</Working>}
        {view.needsToken && (
          <div className="warning">
            <h2>Your new wallet must accept this token first</h2>
            <TokenName contract={view.needsToken} />
            <button disabled={!!busy} onClick={() => void accept(view.needsToken!, wallet)}>Add this token</button>
          </div>
        )}
        {busy && <Working>{busy}</Working>}
        {problem && !view.needsToken && (view.waiting
          ? <p className="good" role="status">{problem.title}. {problem.text}</p> : trouble)}
        {problem && view.needsToken && trouble}
        {!view.waiting && (
          <button className="main" disabled={!!busy} onClick={() => { setProblem(undefined); setView({ at: 'extension', waiting: true }); }}>Start the rescue</button>
        )}
        {!view.waiting && <Install />}
      </Sheet>
    );
  }

  return (
    <Sheet step={1} title="Where should your tokens go?">
      <p className="soft">Connect a new wallet that you control. It receives your tokens and pays the network cost.</p>
      {wallet && <div className="field">{wallet.name}<FullAddress value={wallet.address} /></div>}
      {wallet?.name === 'Test wallet' && <p className="soft">This test wallet lives in this browser tab only. Its money is not real.</p>}
      {busy && <Working>{busy}</Working>}
      {trouble}
      {wallet && <button className="main" disabled={!!busy} onClick={() => { setProblem(undefined); setView({ at: 'extension', waiting: false }); }}>Use this wallet</button>}
      <div className="buttons">
        <button className={wallet ? '' : 'main'} disabled={!!busy} onClick={() => void run('Asking Freighter…', async () => setWallet(await connectFreighter()))}>Connect Freighter</button>
        {wallet?.name !== 'Test wallet' && (
          <button disabled={!!busy} onClick={() => void run('Making a test wallet on Stellar testnet…', async () => setWallet(await makeTestWallet()))}>Make a test wallet for me</button>
        )}
      </div>
    </Sheet>
  );
}

function TokenName({ contract }: { contract: string }) {
  const [code, setCode] = useState('');
  useEffect(() => {
    void connect(NETWORK.rpc).then((s) => readToken(s, NETWORK.passphrase, contract)).then((t) => setCode(t?.code ?? ''), () => undefined);
  }, [contract]);
  return <><p>{code ? `Token: ${code}` : 'Reading the token name…'}</p><FullAddress value={contract} /></>;
}

function Install() {
  return (
    <details>
      <summary>How to add the extension</summary>
      <ol className="soft">
        <li>In the Outlive folder, run <code>npm run build</code>.</li>
        <li>Open <code>chrome://extensions</code> and turn on Developer mode.</li>
        <li>Press "Load unpacked" and choose <code>apps/extension/dist/chrome-mv3</code>.</li>
      </ol>
    </details>
  );
}

function Finished({ done }: { done: Done }) {
  const receipt = [
    'Outlive receipt, Stellar testnet', `Transaction: ${done.hash}`, `Old wallet: ${done.from}`, `New wallet: ${done.to}`,
    ...done.lines.map((l) => `${l.code}: old wallet ${amount(l.oldBefore, l.decimals)} before, ${amount(l.oldAfter, l.decimals)} after. New wallet ${amount(l.newBefore, l.decimals)} before, ${amount(l.newAfter, l.decimals)} after.`),
    `Network cost: ${amount(done.cost)} XLM, paid by the new wallet`, '',
  ].join('\n');
  return (
    <Sheet step={3} title="Your tokens are out">
      <p className="soft">They arrived in one transaction. We read these balances from Stellar before and after.</p>
      <ul className="rows" aria-label="Balances">
        {done.lines.map((l) => [
          <li key={`${l.code} old`}>{l.code}, old wallet<b>{amount(l.oldAfter, l.decimals)}<small>before {amount(l.oldBefore, l.decimals)}</small></b></li>,
          <li key={`${l.code} new`}>{l.code}, new wallet<b>{amount(l.newAfter, l.decimals)}<small>before {amount(l.newBefore, l.decimals)}</small></b></li>,
        ])}
        <li>Network cost, paid by the new wallet<b>{amount(done.cost)} XLM</b></li>
      </ul>
      <div className="field">They are in<FullAddress value={done.to} /></div>
      <div className="buttons">
        <a className="button main" href={txLink(done.hash)} target="_blank" rel="noreferrer">See the transaction</a>
        <a className="button" download="outlive-receipt.txt" href={`data:text/plain;charset=utf-8,${encodeURIComponent(receipt)}`}>Save a receipt</a>
      </div>
      <p className="soft">We check a known list and may not see every token. If one is missing, start again and add it by its address.</p>
    </Sheet>
  );
}
