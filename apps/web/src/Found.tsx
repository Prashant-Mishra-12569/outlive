import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { FullAddress, PLACES, Pill, Problem, Reading, Working, amount } from '@outlive/ui';
import { ReadFailed, lookForToken, lookInside, type Holding, type Looked, type Part } from './live';
import alone from './scene/alone-small.webp';
import { useArrival } from './use-arrival';

type State = { at: 'reading' } | { at: 'failed'; why?: string } | { at: 'mistake' } | { at: 'found'; looked: Looked };

/** What we see inside one address, on both networks, and what the person can do next. */
export function Found({ address, onBusy, onAgain }: { address: string; onBusy: (busy: boolean) => void; onAgain: () => void }) {
  const heading = useArrival();
  const [state, setState] = useState<State>({ at: 'reading' });
  const [more, setMore] = useState<Holding[]>([]);
  useEffect(() => {
    let on = true;
    onBusy(true);
    void (async () => {
      try {
        const looked = await lookInside(address);
        if (on) setState(looked === 'mistake' ? { at: 'mistake' } : { at: 'found', looked });
      } catch (e) {
        if (on) setState({ at: 'failed', ...(e instanceof ReadFailed && { why: e.detail ?? e.message }) });
      } finally { if (on) onBusy(false); }
    })();
    return () => { on = false; };
  }, [address, onBusy]);

  return (
    <section className="found">
      <header>
        <h2 ref={heading} tabIndex={-1}>Inside this address</h2>
        <FullAddress value={address} />
      </header>
      {state.at === 'reading' && <div className="sheet"><Reading rows={3}>Reading from Stellar. This takes a few seconds.</Reading></div>}
      {state.at === 'mistake' && <Problem title="There is a typing mistake in this address" text="One or more characters are not right, so we did not look. Copy the whole address again." />}
      {state.at === 'failed' && (
        <Problem title="Stellar does not answer right now" text="We could not look, so we cannot say what is inside. Check your internet, then try again." {...(state.why && { detail: state.why })}>
          <button onClick={onAgain}>Try again</button>
        </Problem>
      )}
      {state.at === 'found' && <Answer address={address} looked={state.looked} more={more} onMore={(t) => setMore((m) => [...m.filter((x) => x.contract !== t.contract), t])} />}
    </section>
  );
}

function Answer({ address, looked: { real, test }, more, onMore }: { address: string; looked: Looked; more: Holding[]; onMore: (t: Holding) => void }) {
  const deposits = real?.deposits ?? [], rewards = real?.rewards ?? [];
  const nothing = !real?.tokens.length && !test?.tokens.length && !deposits.length && !rewards.length && !more.length;
  const missing = !real ? 'Stellar mainnet did not answer, so we cannot say what is there.'
    : real.unread ? 'Some of Phoenix’s pools did not answer. There may be something in them.' : !test ? 'The test network did not answer, so we cannot say what is there.' : '';
  return (
    <div className="answer">
      <div className="sheet">
        {nothing && (
          <div className="nothing">
            <img src={alone} alt="" width="960" height="800" />
            <h3>{missing ? 'We found nothing so far' : 'We found nothing here'}</h3>
            <p className="soft">We looked for the tokens we know and for money in Phoenix. We may not see every token.</p>
          </div>
        )}
        {deposits.length + rewards.length > 0 && (
          <Group name="In Phoenix">
            {deposits.map((d, i) => <Deposited key={i} parts={d} />)}
            {rewards.map((r) => <li key={r.code}>Rewards that wait for you<b><span>{amount(r.amount)} {r.code}</span></b></li>)}
          </Group>
        )}
        {!!real?.tokens.length && <Group name="On Stellar">{real.tokens.map((t) => <Line key={t.contract} token={t} />)}</Group>}
        {!!test?.tokens.length && <Group name="On the test network" pill={<Pill is="sample">Not real money</Pill>}>{test.tokens.map((t) => <Line key={t.contract} token={t} />)}</Group>}
        {more.length > 0 && <Group name="Tokens you added">{more.map((t) => <Line key={t.contract} token={t} />)}</Group>}
        {missing && <p className="warning">{missing}</p>}
        <AddToken address={address} onFound={onMore} />
      </div>
      <Next address={address} looked={{ ...(real && { real }), ...(test && { test }) }} />
    </div>
  );
}

function Group({ name, pill, children }: { name: string; pill?: ReactNode; children: ReactNode }) {
  return <div className="group"><h3>{name}{pill}</h3><ul className="rows">{children}</ul></div>;
}
const Line = ({ token }: { token: Holding }) => <li>{token.code}<b>{amount(token.amount, token.decimals)}</b></li>;

const Deposited = ({ parts }: { parts: Part[] }) => (
  <li>{parts.map((p) => p.code).join(' and ')} pool<b>{parts.map((p) => <span key={p.code}>{amount(p.amount)} {p.code}</span>)}<small>your part right now</small></b></li>
);

/** One clear next step. It says so when we cannot help yet. */
function Next({ address, looked: { real, test } }: { address: string; looked: Looked }) {
  const passkey = address.startsWith('C');
  const steps: ReactNode[] = [];
  const phoenix = !!real && real.deposits.length + real.rewards.length > 0;
  if (phoenix) steps.push(<div key="phoenix"><h3>Leave Phoenix</h3><p className="soft">Try Phoenix’s own website first. If it does not work for you, you can take this out here with your own wallet.</p><a className="button main" href={`/phoenix#${address}`}>Leave Phoenix</a></div>);
  if (test?.type === 'known') {
    steps.push(<div key="rescue"><h3>Rescue this wallet</h3><p className="soft">This is a passkey wallet on the test network. If its website is gone, your passkey can still move the tokens to a new wallet.</p><a className="button main" href="/rescue?money=test">Rescue this wallet</a></div>);
  } else if (real?.type === 'known') {
    steps.push(<div key="real"><h3>This is a passkey wallet</h3><p className="soft">Our rescue can open this type. If its website still works, move your tokens there. If it is gone, your passkey can move them to a new wallet. Beta, not audited. We never ask you for secret words.</p><a className="button main" href={PLACES.real.address}>Rescue this wallet</a></div>);
  } else if (real?.type === 'unknown' || test?.type === 'unknown') {
    steps.push(<div key="unknown"><h3>We do not know this type yet</h3><p className="soft">There is a contract at this address, but not a wallet that our rescue can open.</p></div>);
  } else if (!passkey && !phoenix && (real?.tokens.length || test?.tokens.length)) {
    steps.push(<div key="key"><h3>These tokens are not stuck</h3><p className="soft">An address with G belongs to secret words or a secret key, not to one website. Any Stellar wallet app opens it with them.</p></div>);
  }
  if (!steps.length) steps.push(<div key="other"><h3>Is it another address?</h3><p className="soft">If you used a passkey and do not know your address, you do not need it. Your passkey finds the wallet.</p><a className="button" href="/rescue">Rescue a passkey wallet</a></div>);
  return <div className="next-step">{steps}</div>;
}

function AddToken({ address, onFound }: { address: string; onFound: (token: Holding) => void }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [said, setSaid] = useState('');
  const look = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setSaid('');
    try {
      const found = await lookForToken(address, text.trim()), some = found.filter((f) => f.token.amount > 0n);
      some.forEach((f) => onFound({ ...f.token, code: f.net === 'test' ? `${f.token.code}, test network` : f.token.code }));
      setSaid(some.length ? '' : `This address holds no ${found[0]!.token.code}.`);
      if (some.length) setText('');
    } catch (e) { setSaid(e instanceof Error ? e.message : 'That did not work. Try again.'); } finally { setBusy(false); }
  };
  return (
    <details>
      <summary>Is a token missing?</summary>
      <form className="add" onSubmit={(e) => void look(e)}>
        <label className="field">Address of the token
          <input value={text} placeholder="Starts with C" autoComplete="off" autoCapitalize="off" spellCheck={false} aria-invalid={!!said || undefined} onChange={(e) => { setText(e.target.value); setSaid(''); }} />
          <small className={said ? 'wrong' : ''} role="status">{said || 'We may not see every token. If you know one, look for it here.'}</small>
        </label>
        {busy ? <Working>Looking for it…</Working> : <button>Look for this token</button>}
      </form>
    </details>
  );
}
