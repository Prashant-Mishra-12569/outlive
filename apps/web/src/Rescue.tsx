import { useEffect, useState } from 'react';
import { KNOWN_TOKENS, Stop, acceptToken, connect, readToken, send } from '@outlive/core';
import { FullAddress, NETWORK, Pill, Problem, Sheet, Working, amount, short, type Message } from '@outlive/ui';
import { askExtension } from './extension';
import { Finished } from './Finished';
import { Install, useExtension } from './Install';
import { makeReady, moveTokens, type Done, type Ready } from './move';
import { addTestMoney, connectFreighter, hasMoney, keptTestWallet, makeTestWallet, type NewWallet } from './new-wallet';
import { NotSure, Unsure } from './Unsure';
import { VARIAL } from './varial';

type View =
  | { at: 'wallet' }
  | { at: 'extension'; waiting: boolean; needsToken?: string }
  | { at: 'approved'; ready: Ready }
  | { at: 'unsure'; not: NotSure<Done> }
  | { at: 'done'; done: Done };

function explain(e: unknown): Message {
  if (e instanceof Stop) return { title: 'We stopped', text: e.message, ...(e.detail && { detail: `${e.code}: ${e.detail}` }) };
  return { title: 'That did not work', text: e instanceof Error ? e.message : String(e) };
}
const isKnown = (token: string) => KNOWN_TOKENS[NETWORK.passphrase]!.some((t) => t.contract === token);
const NO_EXTENSION = 'We cannot find the Outlive extension';
/** An approval that waited too long cannot be used, so start again. */
const START_AGAIN = 'The approval works for about 5 minutes. If it ran out, start again. Nothing moved.';

export function Rescue() {
  const [wallet, setWallet] = useState<NewWallet | undefined>(keptTestWallet);
  const [view, setView] = useState<View>({ at: 'wallet' });
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState<Message>();
  /** The new wallet pays the network cost, so it needs a little XLM before anything else. */
  const [empty, setEmpty] = useState(false);
  const there = useExtension();

  const run = async (doing: string, work: () => Promise<void>) => {
    setProblem(undefined);
    setBusy(doing);
    try { await work(); } catch (e) { setProblem(explain(e)); } finally { setBusy(''); }
  };

  // While we send, and until we know how it ended, the browser asks before it closes this page.
  const sending = view.at === 'unsure' || (view.at === 'approved' && !!busy);
  useEffect(() => {
    if (!sending) return;
    const stay = (e: Event) => e.preventDefault();
    addEventListener('beforeunload', stay);
    return () => removeEventListener('beforeunload', stay);
  }, [sending]);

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
          missing: { title: NO_EXTENSION, text: 'Add it to Chrome on this computer. The steps are below.' },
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

  /** Reads the approval, checks that it is our rescue to this wallet, and tries it. */
  const open = (approval: string, to: NewWallet) => run('Checking the approval…', async () => {
    try {
      setView({ at: 'approved', ready: await makeReady(approval, to) });
    } catch (e) {
      setView({ at: 'extension', waiting: false });
      throw e;
    }
  });

  const move = (ready: Ready, by: NewWallet) => run('Your new wallet signs now…', async () => {
    await end(moveTokens(ready, by, () => setBusy('Sending it to Stellar and waiting until it is final…')));
  });
  const end = async (work: Promise<Done>) => {
    try { setView({ at: 'done', done: await work }); } catch (e) {
      if (!(e instanceof NotSure)) throw e;
      setView({ at: 'unsure', not: e });
    }
  };

  const connectWallet = () => run(`Asking ${VARIAL}…`, async () => {
    const found = await connectFreighter();
    setBusy('Looking at your wallet on Stellar…');
    // When Stellar does not answer now, go on. The trial looks at this again before the passkey.
    setEmpty(!await hasMoney(found.address).catch(() => true));
    setWallet(found);
  });
  const another = () => { setProblem(undefined); setEmpty(false); setWallet(undefined); };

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

  if (view.at === 'unsure') {
    const { not } = view;
    return <Unsure hash={not.hash} busy={busy} problem={problem} onLook={() => void run('Asking Stellar how it ended…', () => end(not.look()).catch((e: unknown) => {
      // Stellar gave a clear answer, and it is a no. Then the person can start again.
      setView({ at: 'extension', waiting: false });
      throw e;
    }))} />;
  }

  if (view.at === 'approved' && wallet) {
    const { ready } = view;
    return (
      <Sheet step={3} title="Your new wallet signs last">
        <p className="soft">Your passkey approved this rescue. We tried it once more, and nothing moved yet.</p>
        <ul className="rows" aria-label="What moves">
          {ready.plan.moves.map((m, i) => (
            <li key={m.token}><span>{ready.tokens[i]!.code}{!isKnown(m.token) && <small>We do not know this token: {short(m.token)}</small>}</span><b>{amount(m.amount, ready.tokens[i]!.decimals)}</b></li>
          ))}
          <li>Network cost, paid by the new wallet<b>{amount(ready.maxCost)} XLM<small>at most</small></b></li>
        </ul>
        <div className="field">To your new wallet<FullAddress value={ready.plan.to} /></div>
        <p className="soft">You receive exactly these amounts, or nothing moves.</p>
        {ready.waking > 0n && (
          <div className="warning">
            <h2>This costs more than usual</h2>
            <p>Your old wallet sleeps, because nobody used it for some months. Waking it up costs {amount(ready.waking)} XLM of the cost above. This money goes to the Stellar network, not to us.</p>
          </div>
        )}
        {busy && <Working>{busy}</Working>}
        {trouble}
        {problem && <p className="soft">{START_AGAIN}</p>}
        <button className="main" disabled={!!busy} onClick={() => void move(ready, wallet)}>Move these tokens</button>
        {problem && <button disabled={!!busy} onClick={() => { setProblem(undefined); setView({ at: 'extension', waiting: false }); }}>Start again</button>}
      </Sheet>
    );
  }

  if (view.at === 'extension' && wallet && !view.waiting && (there === 'missing' || there === 'old')) {
    return (
      <Sheet step={2} title={there === 'old' ? 'Your Outlive extension is too old' : 'First add the Outlive extension'}>
        <p className="soft">{there === 'old' ? 'This page needs the new one. Nothing is lost, it takes about a minute.' : 'It asks for the passkey of the old site. You add it once.'}</p>
        {trouble}
        <Install old={there === 'old'} />
        <button className="main" onClick={() => location.reload()}>I added it, go on</button>
        <p className="soft">This page loads again and finds it. {wallet.name === VARIAL && `Then connect ${VARIAL} once more. `}It is not in the Chrome store yet, so it needs these steps. It starts without permission for any website, and you can remove it afterwards.</p>
      </Sheet>
    );
  }

  if (view.at === 'extension' && wallet) {
    return (
      <Sheet step={2} title={view.waiting ? 'Continue in the rescue tab' : 'Rescue with the extension'}>
        <p className="soft">{view.waiting
          ? 'The Outlive extension opened a new tab. Find your old wallet there and approve the rescue. Keep this page open.'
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
      </Sheet>
    );
  }

  if (wallet) {
    return (
      <Sheet step={1} title="Your new wallet is connected">
        <Pill is="works">{wallet.name}</Pill>
        <p className="soft">{wallet.name === 'Test wallet' ? 'This test wallet lives in this browser tab only. Its money is not real.' : `Your tokens go to this address. Is it the one that you see in ${VARIAL}?`}</p>
        <FullAddress value={wallet.address} />
        {empty && (
          <div className="warning">
            <h2>This wallet needs a little test money first</h2>
            <p>It pays the network cost at the end, and it holds no XLM on the test network yet. Stellar gives test money for free.</p>
          </div>
        )}
        {busy && <Working>{busy}</Working>}
        {trouble}
        {empty
          ? <button className="main" disabled={!!busy} onClick={() => void run('Adding test money. This takes a few seconds…', async () => { await addTestMoney(wallet.address); setEmpty(false); })}>Add free test money</button>
          : <button className="main" disabled={!!busy} onClick={() => { setProblem(undefined); setView({ at: 'extension', waiting: false }); }}>Use this wallet</button>}
        <button className="quiet" disabled={!!busy} onClick={another}>Use another wallet</button>
      </Sheet>
    );
  }

  return (
    <Sheet step={1} title="Where should your tokens go?">
      <p className="soft">Connect a new wallet that you control. It receives your tokens and pays the network cost.</p>
      {busy && <Working>{busy}</Working>}
      {trouble}
      <div className="buttons">
        <button className="main" disabled={!!busy} onClick={() => void connectWallet()}>Connect {VARIAL}</button>
        <button disabled={!!busy} onClick={() => void run('Making a test wallet on Stellar testnet…', async () => setWallet(await makeTestWallet()))}>Make a test wallet for me</button>
      </div>
      <p className="soft">Connect uses the account that is open in {VARIAL}. For another account, change it there first.</p>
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
