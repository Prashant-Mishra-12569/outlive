import { useEffect, useState } from 'react';
import { Stop, acceptToken, connect, readToken, send } from '@outlive/core';
import { FullAddress, NETWORK, Problem, Sheet, Working, amount, type Message } from '@outlive/ui';
import { askExtension } from './extension';
import { Finished } from './Finished';
import { makeReady, moveTokens, type Done, type Ready } from './move';
import { connectFreighter, keptTestWallet, makeTestWallet, type NewWallet } from './new-wallet';

type View =
  | { at: 'wallet' }
  | { at: 'extension'; waiting: boolean; needsToken?: string }
  | { at: 'approved'; ready: Ready }
  | { at: 'done'; done: Done };

function explain(e: unknown): Message {
  if (e instanceof Stop) return { title: 'We stopped', text: e.message, ...(e.detail && { detail: `${e.code}: ${e.detail}` }) };
  return { title: 'That did not work', text: e instanceof Error ? e.message : String(e) };
}
const NO_EXTENSION = 'We cannot find the Outlive extension';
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
          missing: { title: NO_EXTENSION, text: 'Add it to Chrome on this computer. The three steps are below.' },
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
      setView({ at: 'approved', ready: await makeReady(approval, to) });
    } catch (e) {
      setView({ at: 'extension', waiting: false });
      throw e;
    }
  });

  const move = (ready: Ready, by: NewWallet) => run('Your new wallet signs now…', async () => {
    setView({ at: 'done', done: await moveTokens(ready, by, () => setBusy('Sending it to Stellar and waiting until it is final…')) });
  });

  const accept = (token: string, by: NewWallet) => run('Your new wallet signs now…', async () => {
    const server = await connect(NETWORK.rpc);
    const { transaction } = await acceptToken(server, NETWORK.passphrase, token, by.address);
    await send(server, await by.sign(transaction));
    setView({ at: 'extension', waiting: true });
    setProblem({ title: 'Your new wallet accepts this token now', text: 'Go back to the rescue tab and press "Try again".' });
  });

  const trouble = problem && <Problem {...problem} />;

  if (view.at === 'done') {
    return (
      <Finished done={view.done}>
        <p className="soft">We check a known list and may not see every token. If one is missing, start again and add it by its address.</p>
      </Finished>
    );
  }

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
        {!view.waiting && <Install open={problem?.title === NO_EXTENSION} />}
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

function Install({ open }: { open: boolean }) {
  return (
    <details open={open}>
      <summary>Add the Outlive extension first, in three steps</summary>
      <ol className="rows">
        <li><span>Download it, then unpack the file. On Windows: right-click it, then "Extract all".<a className="button small" href="/outlive-extension.zip" download>Download the extension</a></span></li>
        <li><span>Open a new tab in Chrome and go to this address. Turn on "Developer mode" at the top right.<CopyLine text="chrome://extensions" /></span></li>
        <li><span>Press "Load unpacked" and choose the folder that you just unpacked. Then come back here and reload this page.</span></li>
      </ol>
      <p className="soft">It is not in the Chrome store yet, so it needs these steps. It starts without permission for any website, and you can remove it afterwards.</p>
    </details>
  );
}

/** Chrome does not let a page link to its own settings, so the person pastes the address. */
function CopyLine({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="copy-line"><code>{text}</code><button type="button" className="small" onClick={() => {
      void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
    }}>{copied ? 'Copied' : 'Copy'}</button></span>
  );
}
