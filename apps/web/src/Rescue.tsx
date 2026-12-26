import { useEffect, useState } from 'react';
import { KNOWN_TOKENS, Stop, acceptToken, connect, readToken, send, transferTokens } from '@outlive/core';
import { FullAddress, PLACES, Pill, Problem, Sheet, Working, amount, short, txLink, type Message, type Place } from '@outlive/ui';
import { askExtension } from './extension';
import { Finished } from './Finished';
import { Install, useExtension } from './Install';
import { makeReady, moveTokens, type Done, type Ready } from './move';
import { MoneySwitch, rescuesLocked } from './MoneySwitch';
import { addTestMoney, connectVarial, hasMoney, keptTestWallet, makeTestWallet, startWith, type NewWallet } from './new-wallet';
import { useNetworkSwitch } from './SwitchNetwork';
import { NotSure, Unsure } from './Unsure';
import { OwnComputer } from './OwnComputer';
import { VARIAL } from './varial';

type View =
  | { at: 'wallet' }
  /** `again`: an approval that we could not check, because a connection had trouble. It is still good for some minutes. */
  | { at: 'extension'; waiting: boolean; needsToken?: string; again?: string }
  | { at: 'approved'; ready: Ready }
  | { at: 'unsure'; not: NotSure<Done> }
  /** One token at a time: `over` when no more comes from the rescue tab. The person said so, or that tab is gone. */
  | { at: 'done'; done: Done; over?: 'finished' | 'gone' };

function explain(e: unknown): Message {
  if (e instanceof Stop) return { title: 'We stopped', text: e.message, ...(e.detail && { detail: `${e.code}: ${e.detail}` }) };
  if (e instanceof Error) return { title: 'That did not work', text: e.message };
  return { title: 'That did not work', text: 'A connection to Stellar had a problem. Try again in a few seconds.', detail: JSON.stringify(e) };
}
const PASSES = ['NO_CONNECTION', 'TOO_FEW_CONNECTIONS', 'NOT_AGREED'];
const NO_EXTENSION = 'We cannot find the Outlive extension';
/** An approval that waited too long cannot be used, so start again. */
const START_AGAIN = 'The approval works for about 5 minutes. If it ran out, start again. Nothing moved.';

/** On every screen you see which money it is. The other one is another address, so nothing goes from here to there. */
export function Rescue({ place }: { place: Place }) {
  return <><MoneySwitch money={PLACES[place].network.money} test={PLACES.test.address} real={PLACES.real.address} locked={rescuesLocked} /><TheRescue place={place} /></>;
}

function TheRescue({ place }: { place: Place }) {
  const { network, oneByOne } = PLACES[place], real = network.money === 'real';
  const isKnown = (token: string) => KNOWN_TOKENS[network.passphrase]!.some((t) => t.contract === token);
  const [wallet, setWallet] = useState<NewWallet | undefined>(() => { startWith(network.money); return keptTestWallet(network); });
  const switching = useNetworkSwitch(), [doing, setBusy] = useState(''), busy = doing || switching.waits;
  /** Every token that has arrived since this page was opened. */
  const [arrived, setArrived] = useState<Done[]>([]);
  /** Nobody signs anything with real money before this. It stays until the page closes. */
  const [understood, setUnderstood] = useState(!real);
  const [view, setView] = useState<View>({ at: 'wallet' });
  const [problem, setProblem] = useState<Message>();
  /** The new wallet pays the network cost, so it needs a little XLM before anything else. */
  const [empty, setEmpty] = useState(false);
  const there = useExtension();

  const run = async (what: string, work: () => Promise<void>) => {
    setProblem(undefined);
    setBusy(what);
    try { await work(); } catch (e) { if (!switching.caught(e, () => void run(what, work))) setProblem(explain(e)); } finally { setBusy(''); }
  };

  // While we send, and until we know how it ended, the browser asks before it closes this page.
  const sending = view.at === 'unsure' || (view.at === 'approved' && !!doing);
  useEffect(() => {
    if (!sending) return;
    const stay = (e: Event) => e.preventDefault();
    addEventListener('beforeunload', stay);
    return () => removeEventListener('beforeunload', stay);
  }, [sending]);

  // One token at a time: when one has arrived, we already listen for the next.
  const next = view.at === 'done' && oneByOne && !view.over;
  const waiting = next || (view.at === 'extension' && view.waiting);
  useEffect(() => {
    if (!waiting || !wallet) return;
    let on = true;
    const ask = async () => {
      const reply = await askExtension(wallet.address);
      if (!on) return;
      if (reply.state === 'approved') { on = false; void open(reply.approval, wallet); return; }
      if (reply.state === 'missing' || reply.state === 'closed' || reply.state === 'finished' || reply.state === 'refused') {
        on = false;
        const over = reply.state === 'finished' ? 'finished' : 'gone';
        if (next) { setView((v) => (v.at === 'done' ? { ...v, over } : v)); return; }
        setView({ at: 'extension', waiting: false });
        setProblem({
          missing: { title: NO_EXTENSION, text: 'Add it to Chrome on this computer. The steps are below.' },
          finished: { title: 'You are finished in the rescue tab', text: 'Start again if you want to move more.' },
          closed: { title: 'The rescue tab was closed', text: 'Nothing moved. Start again when you are ready.' },
          refused: { title: 'The extension did not accept this page', text: 'Nothing moved. Reload this page and try again.' },
        }[reply.state]);
        return;
      }
      // While the last balances are on the screen they stay there, until the person needs something for the next token.
      if (!next || reply.state === 'needs-token') setView({ at: 'extension', waiting: true, ...(reply.state === 'needs-token' && { needsToken: reply.token }) });
      setTimeout(() => { if (on) void ask(); }, 1000);
    };
    void ask();
    return () => { on = false; };
  }, [waiting, next, wallet]);

  /** Reads the approval, checks that it is our rescue to this wallet, and tries it. */
  const open = (approval: string, to: NewWallet) => run('Checking the approval…', async () => {
    try {
      setView({ at: 'approved', ready: await makeReady(approval, to, place) });
    } catch (e) {
      setView({ at: 'extension', waiting: false, ...(e instanceof Stop && PASSES.includes(e.code) && { again: approval }) });
      throw e;
    }
  });

  const move = (ready: Ready, by: NewWallet) => run('Your new wallet signs now…', async () => {
    await end(moveTokens(ready, by, () => setBusy('Sending it to Stellar and waiting until it is final…')));
  });
  const end = async (work: Promise<Done>) => {
    try {
      const done = await work;
      setArrived((all) => [...all, done]);
      setView({ at: 'done', done });
    } catch (e) {
      if (!(e instanceof NotSure)) throw e;
      setView({ at: 'unsure', not: e });
    }
  };

  const connectWallet = () => run(`Asking ${VARIAL}…`, async () => {
    const found = await connectVarial(network);
    setBusy('Looking at your wallet on Stellar…');
    // When Stellar does not answer now, go on. The trial looks at this again before the passkey.
    setEmpty(!await hasMoney(found.address, network).catch(() => true));
    setWallet(found);
  });
  const another = () => { setProblem(undefined); setEmpty(false); setWallet(undefined); };

  const accept = (token: string, by: NewWallet) => run('Your new wallet signs now…', async () => {
    if (oneByOne && !transferTokens(network.passphrase).some((t) => t.contract === token)) throw new Error('We do not move this token here.');
    const server = await connect(network.rpc);
    const { transaction } = await acceptToken(server, network.passphrase, token, by.address);
    await send(server, await by.sign(transaction));
    setView({ at: 'extension', waiting: true });
    setProblem({ title: 'Your new wallet accepts this token now', text: 'We try it again now. The rescue tab opens by itself in a few seconds, and you go on there.' });
  });

  const trouble = <>{problem && <Problem {...problem} />}{switching.steps}</>;
  const agree = real && (
    <label className="understand"><input type="checkbox" checked={understood} disabled={!!busy} onChange={(e) => setUnderstood(e.target.checked)} />
      <span>Beta, not audited. This moves real money, and nobody can undo it. <b>I understand</b></span></label>
  );

  if (view.at === 'done') {
    return (
      <Finished done={view.done} {...(oneByOne && { title: view.over === 'finished' ? 'You are finished' : 'This token has arrived' })}>
        {arrived.length > 1 && (
          <ul className="rows" aria-label="Everything that arrived">
            {arrived.map((d, i) => <li key={i}><span>{d.moved.map((m) => `${amount(m.amount, m.decimals)} ${m.code}`).join(', ')}</span>{d.hash && <a href={txLink(d.hash, network.explorer)} target="_blank" rel="noreferrer">Transaction</a>}</li>)}
          </ul>
        )}
        {oneByOne && !view.over && (
          <>
            <p className="good" role="status"><b>You need to do nothing now.</b> We look what is left in your old wallet. If there is more, the rescue tab opens by itself in a few seconds, and you move the next part there. If not, this page says that you are finished.</p>
            <Working>Looking what is left…</Working>
            <p className="soft">Nothing opens? Click the tab with the name “Rescue tab: Outlive” at the top of Chrome.</p>
          </>
        )}
        {view.over === 'gone' && (
          <div className="warning" role="status">
            <h2>The rescue tab is gone</h2>
            <p>What arrived is yours. Your old wallet may still hold more.</p>
            <button className="main" onClick={() => { setProblem(undefined); setView({ at: 'extension', waiting: false }); }}>Move more</button>
          </div>
        )}
        {(!oneByOne || view.over === 'finished') && <p className="soft">We check a known list and may not see every token. If one is missing, {oneByOne ? 'your old wallet still holds it' : 'start again and add it by its address'}.</p>}
      </Finished>
    );
  }

  if (view.at === 'unsure') {
    const { not } = view;
    return <Unsure real={real} hash={not.hash} busy={busy} problem={problem} onLook={() => void run('Asking Stellar how it ended…', () => end(not.look()).catch((e: unknown) => {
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
        {agree}
        <button className="main" disabled={!!busy || !understood} onClick={() => void move(ready, wallet)}>{oneByOne ? 'Move this token' : 'Move these tokens'}</button>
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
            <TokenName contract={view.needsToken} place={place} />
            {real && <p>Your new wallet keeps 0.5 XLM set aside for it. That XLM stays yours.</p>}
            {agree}
            <button disabled={!!busy || !understood} onClick={() => void accept(view.needsToken!, wallet)}>Add this token</button>
          </div>
        )}
        {busy && <Working>{busy}</Working>}
        {problem && view.waiting && !view.needsToken ? <p className="good" role="status">{problem.title}. {problem.text}</p> : trouble}
        {view.again && (
          <>
            {!busy && <p className="good" role="status">Your approval still works for a few minutes. You do not need your passkey again.</p>}
            <button className="main" disabled={!!busy} onClick={() => void open(view.again!, wallet)}>Try again</button>
          </>
        )}
        {!view.waiting && !view.again && (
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
            <h2>This wallet needs a little {real ? 'XLM' : 'test money'} first</h2>
            <p>{real ? 'It pays the network cost at the end, and it holds no XLM yet. Send it a few XLM, for example 5, from an exchange or another wallet.'
              : 'It pays the network cost at the end, and it holds no XLM on the test network yet. Stellar gives test money for free.'}</p>
          </div>
        )}
        {busy && <Working>{busy}</Working>}
        {trouble}
        {empty && real
          ? <button className="main" disabled={!!busy} onClick={() => void run('Looking at your wallet on Stellar…', async () => { setEmpty(!await hasMoney(wallet.address, network)); })}>I sent XLM, look again</button>
          : empty ? <button className="main" disabled={!!busy} onClick={() => void run('Adding test money. This takes a few seconds…', async () => { await addTestMoney(wallet.address); setEmpty(false); })}>Add free test money</button>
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
        {!real && <button disabled={!!doing} onClick={() => { switching.stop(); void run('Making a test wallet on Stellar testnet…', async () => setWallet(await makeTestWallet())); }}>{switching.waits ? 'Use a free test wallet instead' : 'Make a test wallet for me'}</button>}
      </div>
      <OwnComputer />
      <p className="soft">Connect uses the account that is open in {VARIAL}. For another account, change it there first.</p>
      {real && <p className="warning">Beta, not audited. First a small part moves, then the rest. We move only {transferTokens(network.passphrase).map((t) => `${t.code} (at most ${amount(t.most, t.decimals).replace(/\.00$/, '')} at a time)`).join(', ')}.</p>}
      {place === 'test' && <><p className="soft">Here one touch moves all tokens, with our contract. With real money it is one token at a time, without our contract.</p><a className="button" href={PLACES.practice.address}>Practise one token at a time</a></>}
      {place === 'practice' && <><p className="soft">You practise the way for real money: one token at a time, first a small part and then the rest, without our contract.</p><a className="button" href={PLACES.test.address}>Move all with one touch instead</a></>}
    </Sheet>
  );
}

function TokenName({ contract, place }: { contract: string; place: Place }) {
  const { network } = PLACES[place];
  const [code, setCode] = useState('');
  useEffect(() => {
    void connect(network.rpc).then((s) => readToken(s, network.passphrase, contract)).then((t) => setCode(t?.code ?? ''), () => undefined);
  }, [contract, network]);
  return <><p>{code ? `Token: ${code}` : 'Reading the token name…'}</p><FullAddress value={contract} /></>;
}
