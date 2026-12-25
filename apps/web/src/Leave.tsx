import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { FullAddress, MAINNET, MONEY, NETWORK, Pill, Problem, Reading, Working, amount, txLink, type Message } from '@outlive/ui';
import { AddressBox } from './AddressBox';
import { ReadFailed, askLeaving, type Exit, type Leaving, type Part } from './live';
import type { NewWallet } from './new-wallet';
import { Phoenix } from './Phoenix';
import { PhoenixSite } from './PhoenixSite';
import type { Left } from './phoenix-wallet';
import { short } from './short';
import { MoneySwitch } from './MoneySwitch';
import { useNetworkSwitch } from './SwitchNetwork';
import { OwnComputer } from './OwnComputer';
import { VARIAL } from './varial';
import { useArrival } from './use-arrival';
import './home.css';
import './leave.css';

const SAMPLE = '/phoenix?sample';
/** An address after # stays in the browser. No server gets to see it. */
const fromLink = () => /^#([GC][A-Z2-7]{55})$/.exec(location.hash)?.[1];

/** The way out of Phoenix with the person's own wallet. With ?sample the same screens run on testnet, in our own pool. */
export function Leave() {
  const sample = new URLSearchParams(location.search).has('sample');
  const switching = useNetworkSwitch(), [doing, setBusy] = useState(''), busy = doing || switching.waits;
  const [wallet, setWallet] = useState<NewWallet>();
  const [asked, setAsked] = useState<{ address: string; time: number } | undefined>(() => {
    const address = sample ? undefined : fromLink();
    return address ? { address, time: 0 } : undefined;
  });
  const [problem, setProblem] = useState<Message>();
  /** Nobody signs anything with real money here before this. It stays until the page closes. */
  const [understood, setUnderstood] = useState(sample);
  const look = useCallback((address: string) => setAsked({ address, time: Date.now() }), []);

  const run = async (what: string, work: () => Promise<void>) => {
    setProblem(undefined); setBusy(what);
    try { await work(); } catch (e) { if (!switching.caught(e, () => void run(what, work))) setProblem(explain(e)); } finally { setBusy(''); }
  };
  const connect = () => run(`Asking ${VARIAL}…`, async () => {
    const found = await (await import('./new-wallet')).connectVarial(MONEY[sample ? 'test' : 'real']);
    setWallet(found);
    if (found.address !== asked?.address) look(found.address);
  });
  const practise = () => run('Making a test wallet…', async () => {
    const [{ keptTestWallet, makeTestWallet }, { depositSample }] = await Promise.all([import('./new-wallet'), import('./phoenix-wallet')]);
    const made = keptTestWallet() ?? await makeTestWallet();
    await depositSample(made, setBusy);
    setWallet(made);
    look(made.address);
  });

  const below = <>{busy && <Working>{busy}</Working>}{problem && <Problem {...problem} />}{switching.steps}</>;
  return (
    <>
      <MoneySwitch money={sample ? 'test' : 'real'} test={SAMPLE} real="/phoenix" />
      <section className="exit-door">
        {sample && <div className="pills"><Pill is="sample">Sample, not real money</Pill></div>}
        <h1>{sample ? 'Practise leaving Phoenix' : 'Take your money out of Phoenix'}</h1>
        {sample ? (
          <>
            <p className="lead soft">This sample pool runs Phoenix’s own code, copied from mainnet. It holds test XLM and SAMPLE, a token that we made up. The transactions are real. The money is not.</p>
            {!asked && <button className="main" disabled={!!busy} onClick={() => void practise()}>{problem ? 'Try again' : 'Put test money in the pool'}</button>}
            {below}
          </>
        ) : (
          <>
            <p className="lead soft">See what you have there, then take it out with your own wallet.</p>
            <PhoenixSite />
            <p className="warning">{BETA}</p>
            <OwnComputer />
            <AddressBox button="See what I have" onAsk={look} />
            <div className="other">
              <button className="small" disabled={!!busy} onClick={() => void connect()}>Connect {VARIAL}</button>
              <p>No money in Phoenix? <a href={SAMPLE}>Practise with test money</a></p>
            </div>
            {!asked && below}
          </>
        )}
      </section>
      {asked && (
        <Inside key={`${asked.address} ${asked.time}`} address={asked.address} sample={sample} {...(wallet?.address === asked.address && { wallet })}
          connecting={sample ? undefined : below} onConnect={() => void connect()} onAgain={() => look(asked.address)}
          understood={understood} onUnderstood={setUnderstood} />
      )}
      {!sample && <Phoenix />}
    </>
  );
}

type State = { at: 'reading'; deposits?: Part[][] } | { at: 'failed'; why?: string } | { at: 'mistake' } | { at: 'found'; found: Leaving };

interface Yes { understood: boolean; onUnderstood: (yes: boolean) => void }
function Inside({ address, sample, wallet, connecting, onConnect, onAgain, understood, onUnderstood }: Yes & {
  address: string; sample: boolean; wallet?: NewWallet; connecting: ReactNode; onConnect: () => void; onAgain: () => void;
}) {
  const heading = useArrival();
  const [state, setState] = useState<State>({ at: 'reading' });
  const [left, setLeft] = useState<Record<number, Left>>({}), [now, setNow] = useState(0);
  useEffect(() => {
    let on = true;
    askLeaving(address, sample, (news) => { if (on && 'deposits' in news) setState({ at: 'reading', deposits: news.deposits }); }).then(
      (found) => { if (on) setState(found === 'mistake' ? { at: 'mistake' } : { at: 'found', found }); },
      (e: unknown) => { if (on) setState({ at: 'failed', ...(e instanceof ReadFailed && { why: e.detail ?? e.message }) }); },
    );
    return () => { on = false; };
  }, [address, sample]);

  const deposits = state.at === 'found' ? state.found.deposits : state.at === 'reading' ? state.deposits : undefined;
  const exits = state.at === 'found' ? state.found.exits : [], exit = exits[now];
  // Rewards can still wait in a pool that is empty, so "nothing" is only true at the end.
  const nothing = state.at === 'found' && !deposits?.length && !exits.length;
  const unread = state.at === 'found' ? state.found.unread : 0;
  return (
    <section className="found leave">
      <div className="has">
        {!sample && exits.some((e) => e.plan) && <div className="pills"><Pill is="works">Contract works</Pill></div>}
        <h2 ref={heading} tabIndex={-1}>{nothing && unread ? 'We could not look into every pool' : nothing ? 'We see nothing of yours in Phoenix' : exits.length && Object.keys(left).length === exits.length ? 'What you had there' : 'What you have there'}</h2>
        <FullAddress value={address} />
        {unread > 0 && (
          <div className="warning">
            <p>{unread === 1 ? 'One pool' : `${unread} pools`} did not answer. You may still have something there.</p>
            <button onClick={onAgain}>Look again</button>
          </div>
        )}
        {nothing && !unread && (sample
          ? <div className="warning"><p>The test network does not show your deposit yet.</p><button onClick={onAgain}>Look again</button></div>
          : <p className="soft">We asked every pool, also the empty ones. Did you use another address?</p>)}
        {deposits?.map((d, i) => (
          <ul className="rows" key={i} aria-label={`Your part of the ${d.map((p) => p.code).join(' and ')} pool`}>
            {d.map((p) => <li key={p.code}>{p.code}<b>{amount(p.amount)}</b></li>)}
          </ul>
        ))}
        {exits.length > 1 && (
          <>
            <p className="soft">Phoenix pays out {exits.length} parts, one at a time. Your wallet asks you once for each.</p>
            <ol className="rows">
              {exits.map((e, i) => <li key={i}><span>{e.names.join(' and ')}<small>{since(e)}</small></span><b>{left[i] ? 'Out' : i === now ? 'Now' : 'Next'}</b></li>)}
            </ol>
          </>
        )}
      </div>
      {state.at === 'mistake' && <Problem title="There is a typing mistake in this address" text="One or more characters are not right, so we did not look. Copy the whole address again." />}
      {state.at === 'failed' && (
        <Problem title="Stellar does not answer right now" text="We could not look, so we cannot say what is inside. Try again in a minute." {...(state.why && { detail: state.why })}>
          <button onClick={onAgain}>Try again</button>
        </Problem>
      )}
      {state.at === 'reading' && !nothing && (
        <div className="sheet" aria-busy="true"><h3>{deposits ? 'Trying to leave' : 'Looking inside'}</h3><Reading rows={4}>{deposits ? 'Asking the pool to pay out…' : 'Asking every pool…'}</Reading></div>
      )}
      {state.at === 'found' && exit && (left[now]
        ? <Out exit={exit} left={left[now]} sample={sample} more={exits.length - Object.keys(left).length} onNext={onAgain} />
        : <Take key={now} exit={exit} xlm={state.found.xlm} sample={sample} {...(wallet && { wallet })} connecting={connecting} onConnect={onConnect} onAgain={onAgain} understood={understood} onUnderstood={onUnderstood}
            onOut={(done) => setLeft((l) => ({ ...l, [now]: done }))} {...(exits.length > 1 && { onSkip: () => setNow((now + 1) % exits.length) })} />
      )}
    </section>
  );
}

const day = (seconds: bigint) => new Date(Number(seconds) * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const since = ({ part, plan, claim }: Exit) => (!plan && claim ? 'Only rewards are left' : part.stakedSince === undefined ? 'Not staked' : `Staked on ${day(part.stakedSince)}`);

/** What one exit pays, and the button that does it. */
function Take({ exit, xlm, sample, wallet, connecting, onConnect, onAgain, onOut, onSkip, understood, onUnderstood }: Yes & {
  exit: Exit; xlm: bigint; sample: boolean; wallet?: NewWallet; connecting: ReactNode;
  onConnect: () => void; onAgain: () => void; onOut: (left: Left) => void; onSkip?: () => void;
}) {
  const [problem, setProblem] = useState<Message>();
  /** We sent it, and did not hear how it ended. */
  const [unsure, setUnsure] = useState<{ hash: string; look: () => Promise<void> }>();
  /** The person has seen the rewards and leaves them behind. */
  const [giveUp, setGiveUp] = useState(false);
  /** The rewards came out with this transaction. */
  const [taken, setTaken] = useState<string>();
  const { plan, names, stopped, part, claim } = exit;
  const waiting = claim?.owed.filter((o) => o.amount > 0n) ?? [], waitingText = waiting.map((o) => `${amount(o.amount, o.decimals)} ${o.code}`).join(' and ');
  /** Our last step wants 5 XLM to spare when something must be woken up first. */
  const tooPoor = (cost: bigint, waking: bigint) => !passkey && xlm < cost + (waking < 1_0000000n ? 1_0000000n : 5_0000000n) && <p className="warning">This address holds {short(xlm)} XLM. That may be too little for the network cost. Send XLM to it first.</p>;
  const passkey = part.owner.startsWith('C');
  const switching = useNetworkSwitch(), [doing, setBusy] = useState(''), busy = doing || switching.waits;
  const run = async (what: string, work: () => Promise<void>) => {
    setProblem(undefined); setBusy(what);
    try { await work(); } catch (e) { if (!switching.caught(e, () => void run(what, work))) setProblem(explain(e)); } finally { setBusy(''); }
  };
  // While we send, and until we know how it ended, the browser asks before it closes this page.
  useEffect(() => {
    if (!busy && !unsure) return;
    const stay = (e: Event) => e.preventDefault();
    addEventListener('beforeunload', stay);
    return () => removeEventListener('beforeunload', stay);
  }, [busy, unsure]);
  /** Then the old offer is no longer true, and only a new look helps. */
  const lookAgain = problem?.title === PRICE_MOVED || problem?.title === NOT_THIS_TIME || problem?.title === NOTHING_WAITS || problem?.title === REWARDS_FIRST;
  const below = <>{busy && <Working>{busy}</Working>}{problem && <Problem {...problem}><button onClick={onAgain}>Look again</button></Problem>}{switching.steps}{!busy && !problem && connecting}</>;
  const yes = !sample && wallet && <label className="understand"><input type="checkbox" checked={understood} disabled={!!busy} onChange={(e) => onUnderstood(e.target.checked)} /><span>{BETA} <b>I understand</b></span></label>;
  const connect = <button className="main" onClick={onConnect}>Connect a wallet to leave</button>;
  /** On every screen. A part that is too expensive must not stand in the way of the others. */
  const next = onSkip && <button className="quiet" disabled={!!busy} onClick={onSkip}>Look at the next part</button>;

  if (stopped?.code === 'NEW_WALLET_CANNOT_HOLD') {
    const token = stopped.detail, code = names[part.pool.holds.findIndex((h) => h.token === token)];
    return (
      <div className="sheet">
        <h3>Your wallet must accept {code} first</h3>
        <p className="soft">This pool pays in {names.join(' and ')}. A Stellar wallet says yes to each token once. It keeps 0.5 XLM set aside for that, and it stays yours.</p>
        {below}
        {yes}
        {wallet ? <button className="main" disabled={!!busy || !understood} onClick={() => void run(`Look at ${wallet.name}. It asks you to approve.`, async () => {
          await (await import('./phoenix-wallet')).accept(token, wallet, (sample ? NETWORK : MAINNET).passphrase);
          onAgain();
        })}>Accept {code}</button> : !passkey && connect}
        {next}
      </div>
    );
  }
  /** Does it, and stays on "not sure" as long as nobody knows how it ended. */
  const untilKnown = async <T,>(work: Promise<T>, then: (done: T) => void): Promise<void> => {
    try {
      const done = await work;
      setUnsure(undefined);
      then(done);
    } catch (e) {
      // By its parts, not by its class: that class loads later than this page.
      if (!(e instanceof Error && 'look' in e && 'hash' in e)) throw e;
      const { hash, look } = e as unknown as { hash: string; look: () => Promise<T> };
      setUnsure({ hash, look: () => untilKnown(look(), then) });
    }
  };
  if (unsure) {
    return (
      <div className="sheet">
        <h3>We are not sure yet</h3>
        <p className="soft">We sent it to Stellar, but we did not hear how it ended. It is either in your wallet or still in Phoenix. Look again until you know, before you do anything else. After about 5 minutes there is always an answer.</p>
        {busy && <Working>{busy}</Working>}
        {problem && <Problem {...problem} />}
        <button className="main" disabled={!!busy} onClick={() => void run('Asking Stellar how it ended…', () => unsure.look().catch((e: unknown) => {
          // Stellar gave a clear answer, and it is a no. Then nobody has to wait here any more.
          setUnsure(undefined);
          throw e;
        }))}>Look again</button>
        <a className="button" href={txLink(unsure.hash, sample ? 'testnet' : 'public')} target="_blank" rel="noreferrer">See the transaction</a>
      </div>
    );
  }
  const network = sample ? NETWORK : MAINNET;
  if (taken) {
    return (
      <div className="sheet">
        <div role="status"><h3>Your rewards are in your wallet</h3></div>
        <ul className="rows" aria-label="Your rewards">{waiting.map((o) => <li key={o.token}>{o.code}<b>{amount(o.amount, o.decimals)}</b></li>)}</ul>
        <p className="soft">{plan ? 'Now you can take your money out.' : 'Nothing else is left in this pool.'}</p>
        <button className="main" onClick={onAgain}>{plan ? 'Go on' : 'Look what is left'}</button>
        <a className="button" href={txLink(taken, sample ? 'testnet' : 'public')} target="_blank" rel="noreferrer">See the transaction</a>
      </div>
    );
  }
  if (claim && !giveUp && !passkey) {
    const closed = claim.owed.find((o) => !o.accepted);
    const sign = (work: (tools: typeof import('./phoenix-wallet'), by: NewWallet) => Promise<void>) => wallet && void run(`Look at ${wallet.name}. It asks you to approve.`, async () => {
      await work(await import('./phoenix-wallet'), wallet);
      onAgain();
    });
    return (
      <div className="sheet">
        <div role="status"><h3>{plan ? 'Take your rewards first' : 'Rewards are waiting for you'}</h3></div>
        <p className="soft">{plan ? `Phoenix still owes you this for your stake in the ${names.join(' and ')} pool:`
          : `Phoenix still owes you this from its old ${names.join(' and ')} pool. The pool itself is empty now, so only the rewards are left.`}</p>
        <ul className="rows" aria-label="Your rewards">
          {waiting.map((o) => <li key={o.token}>{o.code}<b>{amount(o.amount, o.decimals)}</b></li>)}
          {!closed && !claim.refused && <li>Network cost<b>{short(claim.cost)} XLM</b></li>}
        </ul>
        {plan && <p className="warning">Phoenix forgets these rewards when your stake ends. So take them before you take your money out. They go to this same address.</p>}
        <Waking cost={claim.waking} />
        {claim.loses && <p className="warning">At the prices in Phoenix’s pools, taking these rewards costs more than they are worth.</p>}
        {claim.refused && <p className="warning">Phoenix does not pay them out right now. We tried it, and its contract said no. It may work later. You can still take your money out without them.</p>}
        {!closed && !claim.refused && tooPoor(claim.cost, claim.waking)}
        {closed && <p className="soft">Your wallet must accept {closed.code} first. A Stellar wallet says yes to each token once. It keeps 0.5 XLM set aside for that, and it stays yours. Then you see what it costs to take the rewards.</p>}
        {below}
        {!claim.refused && yes}
        {claim.refused ? <button disabled={!!busy} onClick={onAgain}>Try again</button> : !wallet ? connect : closed
          ? <button className="main" disabled={!!busy || !understood} onClick={() => sign(({ accept }, by) => accept(closed.token, by, network.passphrase))}>Accept {closed.code}</button>
          : <button className={claim.loses ? undefined : 'main'} disabled={!!busy || !understood} onClick={() => void run('Trying it one more time…', async () => untilKnown((await import('./phoenix-wallet')).takeRewards(part, claim.cost, network.passphrase, wallet, setBusy), ({ hash }) => setTaken(hash)))}>Take my rewards</button>}
        {plan && <button className="quiet" disabled={!!busy} onClick={() => { setProblem(undefined); setGiveUp(true); }}>Leave without these rewards</button>}
        {next}
      </div>
    );
  }
  if (stopped?.code === 'NO_CONNECTION') {
    return (
      <Problem title="Phoenix did not answer everything" text="Without its answer we could forget something of yours, so we do not go on. Nothing moved. Try again in a minute." detail={stopped.detail}>
        <button onClick={onAgain}>Try again</button>
        {next}
      </Problem>
    );
  }
  if (!plan) {
    return passkey && claim ? (
      <div className="sheet">
        <h3>Rewards are waiting there</h3>
        <p className="soft">Phoenix owes this address {waitingText}. The address is a contract, for example a passkey wallet, and we cannot take them out for it yet. They stay in Phoenix’s contracts until then.</p>
        {next}
      </div>
    ) : (
      <Problem title="The trial did not work" text={!stopped || stopped.code === 'TRIAL_FAILED' ? 'We asked the pool for your money and it said no, so we stopped. Nothing moved. It may work later.' : 'Something was not as it should be, so we stopped. Nothing moved. Try again in a minute.'} detail={stopped ? `${stopped.code}: ${stopped.detail}` : ''}>
        <button onClick={onAgain}>Try again</button>
        {next}
      </Problem>
    );
  }
  return (
    <div className="sheet">
      <div role="status"><h3>You can leave</h3></div>
      <p className="soft">{names.join(' and ')} pool. {since(exit)}.</p>
      <ul className="rows">
        {names.map((n, i) => <li key={n}>You receive at least<b>{amount(plan.atLeast[i]!)} {n}<small>the trial paid {amount(plan.receives[i]!)}</small></b></li>)}
        <li>Network cost<b>{short(plan.cost)} XLM</b></li>
        <li>Outlive fee<b className="none">None</b></li>
      </ul>
      <p className="soft">We tried it just now, in {plan.seconds.toFixed(1)} seconds, and nothing moved. {plan.stakedSince !== undefined && 'Your stake ends in the same step. '}Everything goes to this same address.</p>
      {giveUp && (
        <div className="warning">
          <p>You leave {waitingText} behind. Phoenix forgets it when you leave.</p>
          <button disabled={!!busy} onClick={() => setGiveUp(false)}>Take the rewards first</button>
        </div>
      )}
      <Waking cost={plan.waking} canWait />
      {exit.loses && <p className="warning">At the prices in Phoenix’s pools, you would pay more than you get. It is better to wait.</p>}
      {tooPoor(plan.cost, plan.waking)}
      {passkey ? (
        <>
          <p className="soft">{waiting.length > 0 && `Phoenix also owes it ${waitingText} in rewards. `}This address is a contract, for example a passkey wallet. We cannot take its money out of Phoenix yet. It stays in Phoenix’s contracts until then.</p>
          {next}
        </>
      ) : (
        <>
          {below}
          {!lookAgain && yes}
          {lookAgain ? null : wallet ? <button className={exit.loses ? undefined : 'main'} disabled={!!busy || !understood} onClick={() => void run('Trying it one more time…', async () => {
            await untilKnown((await import('./phoenix-wallet')).leavePhoenix(plan, wallet, giveUp, setBusy), onOut);
          })}>Take my money out</button> : connect}
          <p className="soft">{sample ? 'Your test wallet lives in this browser tab only.' : 'Your own wallet sends this to Phoenix’s own contract. Our contract is not in between, and we never see your keys.'}</p>
          {next}
        </>
      )}
    </div>
  );
}

/** On Stellar everything sleeps that nobody used for some months. The first one who needs it pays for waking it up. */
function Waking({ cost, canWait }: { cost: bigint; canWait?: boolean }) {
  // Less than 1 XLM is nothing to think about. It is part of the network cost above.
  if (cost < 1_0000000n) return null;
  return (
    <div className="warning">
      <p>This costs more than usual. Nobody used a part of Phoenix for some months, so it sleeps. Your transaction wakes it up, and that alone costs about {short(cost)} XLM. It goes to the Stellar network, not to us.</p>
      <p>{canWait ? 'Compare it with what you receive. When somebody else has woken it up, it is much cheaper for you, so you can also wait.' : 'Compare it with your rewards before you go on.'}</p>
    </div>
  );
}

/** The balances before and after, read from Stellar. */
function Out({ exit, left, sample, more, onNext }: { exit: Exit; left: Left; sample: boolean; more: number; onNext: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.scrollIntoView({ block: 'center' }); }, []);
  return (
    <div className="sheet">
      <div role="status"><h3 ref={title}>Your money is out</h3></div>
      <ul className="rows" aria-label="Balances">
        {left.lines.map((l, i) => <li key={i}>{exit.names[i]} in your wallet<b>{amount(l.after)}<small>before {amount(l.before)}</small></b></li>)}
        <li>Network cost<b>{amount(left.cost)} XLM</b></li>
      </ul>
      {more > 0 && <button className="main" onClick={onNext}>Go to the next part</button>}
      <a className={more > 0 ? 'button' : 'button main'} href={txLink(left.hash, sample ? 'testnet' : 'public')} target="_blank" rel="noreferrer">See the transaction</a>
      <p className="soft">{left.lines.length > 0 ? 'We read these balances from Stellar before and after.' : 'Stellar says that it worked, but we could not read the balances just now. Your wallet shows them.'}</p>
    </div>
  );
}

const BETA = 'Beta, not audited. We have only run trials here, no real exit yet.';
const NOT_THIS_TIME = 'Stellar did not do it this time';
const PRICE_MOVED = 'The pool pays less than a moment ago', REWARDS_FIRST = 'New rewards are waiting for you', NOTHING_WAITS = 'No rewards wait for you here any more';
function explain(e: unknown): Message {
  // Codes, not classes: the Stellar tools load later than this page.
  const { code, detail, message } = (e ?? {}) as { code?: string; detail?: string; message?: string };
  if (code === 'NOT_CONFIRMED') return { title: 'Stellar has not confirmed it yet', text: 'Check your wallet before you try again.', ...(detail && { detail }) };
  if (code === 'SEND_FAILED') return { title: NOT_THIS_TIME, text: 'Most often somebody else used the pool in the same second. No tokens of yours moved. Only the small network cost may be gone. Look again, then you can simply try once more.', ...(detail && { detail }) };
  if (code === 'PRICE_MOVED') return { title: PRICE_MOVED, text: 'Somebody used the pool, so its price moved. We stopped, and nothing moved. Look again to get a new offer.', ...(detail && { detail }) };
  if (code === 'NEW_WALLET_TOO_POOR') return { title: 'Your wallet needs more XLM first', text: `It must hold about ${/^\d+$/.test(detail ?? '') ? short(BigInt(detail!)) : 'a few'} XLM, because this step wakes up a part of Phoenix. Nothing moved.`, ...(detail && { detail }) };
  if (code === 'BAD_PLAN' && message?.startsWith('No rewards')) return { title: NOTHING_WAITS, text: 'Maybe you took them a moment ago. Look again.', ...(detail && { detail }) };
  if (code === 'REWARDS_FIRST') return { title: REWARDS_FIRST, text: 'Phoenix forgets them when you leave. We stopped, and nothing moved. Look again and take them first.', ...(detail && { detail }) };
  if (code) return { title: 'We stopped', text: message ?? 'Nothing moved.', detail: `${code}: ${detail ?? message}` };
  return { title: 'That did not work', text: message ?? String(e) };
}
