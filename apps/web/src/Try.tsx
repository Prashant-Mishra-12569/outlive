import { useEffect, useRef, useState } from 'react';
import {
  KNOWN_TOKENS, NoPasskey, Stop, checkOwner, connect, findWallet, holdings, passkeyOf, planRescue, readWallet, signRescue, stellarTime, tryRescue,
  type RescuePlan, type Holding, type Wallet,
} from '@outlive/core';
import { FullAddress, MoneyBar, NETWORK, Problem, Sheet, Working, amount, type Message } from '@outlive/ui';
import { Finished } from './Finished';
import { isPhone } from './NeedsComputer';
import { makeReady, moveTokens, type Done } from './move';
import { keptTestWallet, makeTestWallet, type NewWallet } from './new-wallet';
import { makeSampleWallet, type SampleWallet } from './sample-wallet';
import { NotSure, Unsure } from './Unsure';

/** After the website is "gone" the page loads again under this address. Nothing about the wallet is in it. */
const GONE = '/try?gone';

type View =
  | { at: 'start' } | { at: 'gone' }
  | { at: 'made'; wallet: SampleWallet }
  | { at: 'found'; wallet: Wallet; tokens: Holding[]; to: NewWallet; plan: RescuePlan; seconds: string }
  | { at: 'unsure'; not: NotSure<Done> }
  | { at: 'done'; done: Done };

/** This page is for test money only. */
export function Try() {
  return <><MoneyBar money="test" /><TryIt /></>;
}

/** A person makes a real test wallet, loses its website, and gets the money out with nothing but the passkey. */
function TryIt() {
  const [view, setView] = useState<View>(() => ({ at: new URLSearchParams(location.search).has('gone') ? 'gone' : 'start' }));
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState<Message>();
  const ready = usePasskeyHere();
  const newWallet = useRef<Promise<NewWallet>>(undefined);

  const run = async (doing: string, work: () => Promise<void>) => {
    setProblem(undefined);
    setBusy(doing);
    try { await work(); } catch (e) { setProblem(explain(e)); } finally { setBusy(''); }
  };

  const make = () => run('Use your passkey. Your browser asks for it now.', async () => {
    const wallet = await makeSampleWallet(() => setBusy('Making your wallet on Stellar and putting 100 test XLM in it…'));
    setView({ at: 'made', wallet });
  });

  /** The new wallet is made while the person uses the passkey, so that nobody waits for it. */
  const readyWallet = () => {
    newWallet.current ??= keptTestWallet() ? Promise.resolve(keptTestWallet()!) : makeTestWallet();
    newWallet.current.catch(() => { newWallet.current = undefined; });
    return newWallet.current;
  };

  const find = () => run('Use your passkey. Your browser asks for it now.', async () => {
    const receiving = readyWallet();
    const challenge = crypto.getRandomValues(new Uint8Array(32)), answer = await passkeyOf(location.hostname)(challenge), { id } = answer;
    setBusy('Looking for your wallet on Stellar…');
    const server = await connect(NETWORK.rpc);
    const { address } = await findWallet(server, id, NETWORK.passphrase);
    const [wallet, tokens, to] = await Promise.all([
      readWallet(server, NETWORK.passphrase, address, id),
      holdings(server, NETWORK.passphrase, address, KNOWN_TOKENS[NETWORK.passphrase]!),
      receiving,
    ]);
    await checkOwner(wallet, answer, challenge);
    if (!tokens.length) throw new OldPasskey('This passkey opens a wallet in which we see no tokens. Maybe you rescued it before.');
    setBusy('Trying the rescue without moving anything…');
    const start = performance.now(), plan = planOf(wallet, tokens, to, await stellarTime(server));
    await tryRescue(server, plan, wallet);
    setView({ at: 'found', wallet, tokens, to, plan, seconds: ((performance.now() - start) / 1000).toFixed(1) });
  });

  const move = (found: Extract<View, { at: 'found' }>) => run('Trying it one more time…', async () => {
    const server = await connect(NETWORK.rpc), plan = planOf(found.wallet, found.tokens, found.to, await stellarTime(server));
    await tryRescue(server, plan, found.wallet);
    setBusy('Use your passkey to approve. Your browser asks for it now.');
    const approval = await signRescue(server, plan, found.wallet, passkeyOf(location.hostname));
    setBusy('Sending it to Stellar and waiting until it is final…');
    const ready = await makeReady(approval, found.to, 'test');
    await end(moveTokens(ready, found.to, () => undefined));
  });
  const end = async (work: Promise<Done>) => {
    try { setView({ at: 'done', done: await work }); } catch (e) {
      if (!(e instanceof NotSure)) throw e;
      setView({ at: 'unsure', not: e });
    }
  };

  const below = <>{busy && <Working>{busy}</Working>}{problem && <Problem {...problem} />}</>;

  if (view.at === 'done') {
    return (
      <Finished done={view.done}>
        <div className="good">
          <h2>That was a real rescue</h2>
          <p>The passkey was enough. No website, no login and no saved address helped.</p>
        </div>
        <p className="soft">This passkey belongs to our own page, so nothing had to be installed. The passkey of another site opens only through our Chrome extension. <a href="/rescue">Rescue a wallet of another site</a></p>
        <a className="button" href="/try">Try it again</a>
      </Finished>
    );
  }

  if (view.at === 'unsure') {
    const { not } = view;
    return <Unsure real={false} hash={not.hash} busy={busy} problem={problem} onLook={() => void run('Asking Stellar how it ended…', () => end(not.look()).catch((e: unknown) => {
      // Stellar gave a clear answer, and it is a no. Then the person can start again.
      setView({ at: 'gone' });
      throw e;
    }))} />;
  }

  if (view.at === 'found') {
    return (
      <Sheet step={2} title="We found your wallet">
        <p className="soft">We worked out its address from your passkey alone.</p>
        <div className="field">Your old wallet<FullAddress value={view.wallet.address} /></div>
        <ul className="rows" aria-label="What moves">
          {view.tokens.map((t) => <li key={t.contract}>{t.code}<b>{amount(t.amount, t.decimals)}</b></li>)}
          <li>Outlive fee<b>None</b></li>
        </ul>
        <div className="field">To your new test wallet, made just now<FullAddress value={view.to.address} /></div>
        {!busy && !problem && <p className="good" role="status">We tried it, and nothing moved. It works. The trial took {view.seconds} seconds.</p>}
        {below}
        <p className="soft">You receive exactly these amounts, or nothing moves. Your browser asks for the same passkey once more, to approve them.</p>
        <button className="main" disabled={!!busy} onClick={() => void move(view)}>Move these tokens</button>
      </Sheet>
    );
  }

  if (view.at === 'gone') {
    return (
      <Sheet step={2} title="The website is gone">
        <p className="soft">This page started again from zero. It does not know your wallet or its address, and there is no login. You have only your passkey.</p>
        <p className="soft">Can you still get your 100 test XLM?</p>
        {below}
        <button className="main" disabled={!!busy} onClick={() => void find()}>Use your passkey</button>
        <p className="soft">If your browser shows more than one passkey, choose the newest “Test wallet”. <a href="/try">No test wallet yet? Make one</a></p>
      </Sheet>
    );
  }

  if (view.at === 'made') {
    return (
      <Sheet step={1} title="Your wallet is ready">
        <ul className="rows"><li>In your wallet<b>{amount(view.wallet.holds)} XLM</b></li></ul>
        <div className="field">Its address on Stellar’s test network<FullAddress value={view.wallet.address} /></div>
        <p className="soft">It runs the same code as wallets made with Smart Account Kit, a public kit for passkey wallets. Only your passkey can move its money. Look at the last 6 characters of the address. You will see them again.</p>
        <p className="soft">Now the bad day comes. The wallet’s website closes, and it takes your login and your address with it.</p>
        <button className="main" onClick={() => location.assign(GONE)}>Make the website disappear</button>
      </Sheet>
    );
  }

  const here = `${location.host}/try`;
  return (
    <Sheet step={1} title="Rescue a wallet yourself">
      <p className="soft">It takes about a minute, with nothing to install. The wallet, the passkey and the transactions are real. Only the money is test money.</p>
      <ol className="rows">
        <li>You make a wallet with your passkey. We put 100 test XLM in it.</li>
        <li>Its website disappears.</li>
        <li>You get the money out with nothing but your passkey.</li>
      </ol>
      {below}
      {ready === 'phone only' && (
        <div className="warning">
          <h2>This device has no passkey ready</h2>
          {isPhone() ? <p>Set up a screen lock on this phone first, then load this page again.</p>
            : <p>Open this page on your phone: <b>{here}</b>. Or stay here: press the button below and scan the code with your phone. Turn on Bluetooth on both.</p>}
        </div>
      )}
      {ready !== 'no'
        ? <button className="main" disabled={!!busy} onClick={() => void make()}>Make a wallet with my passkey</button>
        : <Problem title="This browser has no passkeys" text={`Open this page on your phone: ${here}. Or open it here in Chrome, Safari or Edge.`} />}
      <p className="soft">Your browser asks for your finger, your face or a PIN. The new passkey is only for this test, and you can delete it afterwards.</p>
    </Sheet>
  );
}

/** Can this device use a passkey by itself? If not, a phone can still help. We say nothing until the browser answers. */
function usePasskeyHere(): 'yes' | 'phone only' | 'no' {
  const has = 'PublicKeyCredential' in window;
  const [own, setOwn] = useState(true);
  useEffect(() => {
    if (has) void PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(setOwn, () => undefined);
  }, [has]);
  return !has ? 'no' : own ? 'yes' : 'phone only';
}

const planOf = (wallet: Wallet, tokens: Holding[], to: NewWallet, now: number) => planRescue({
  networkPassphrase: NETWORK.passphrase, rescueContract: NETWORK.rescueContract, from: wallet.address, to: to.address,
  moves: tokens.map((t) => ({ token: t.contract, amount: t.amount })),
}, now);

/** The person has tried this page before and chose a passkey from that time. */
class OldPasskey extends Error {}

function explain(e: unknown): Message {
  // The wallet kit wraps the answer of the browser, so look at both names.
  if (e instanceof NoPasskey || (e instanceof Error && e.name === 'NotAllowedError')) {
    return { title: 'The passkey was not used', text: 'Nothing moved. Try again when you are ready.', detail: e.message };
  }
  if (e instanceof OldPasskey || (e instanceof Stop && e.code === 'NO_WALLET')) {
    return { title: 'This may be an older passkey', text: `${e instanceof OldPasskey ? e.message : 'We found no wallet for this passkey.'} Try again and choose the newest “Test wallet”.` };
  }
  if (e instanceof Stop) return { title: 'We stopped', text: e.message, detail: `${e.code}: ${e.detail ?? e.message}` };
  return {
    title: 'That did not work this time', text: 'The test network may be busy. Try again in a minute.',
    detail: e instanceof Error ? `${e.name}: ${e.message}` : String(e),
  };
}
