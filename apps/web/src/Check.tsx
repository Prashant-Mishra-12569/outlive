import { useEffect, useRef, useState } from 'react';
import type { CheckLine, CheckState, WalletCheck } from '@outlive/core';
import { FullAddress, Pill, Problem, Reading } from '@outlive/ui';
import sample from '../../../deployments/sample-wallet.json';
import { AddressBox } from './AddressBox';
import { CODE } from './links';
import { ReadFailed, checkOne } from './live';
import './check.css';

const QUESTIONS = [
  ['Can the wallet be found without your server?', 'We work out its address from the passkey alone.'],
  ['Do we know this wallet’s code?', 'We compare its fingerprint with the published versions.'],
  ['Can money leave without your website?', 'We try to move its tokens. A trial moves nothing.'],
  ['Can someone else pay the network cost?', 'We look for rules that would ask for your service.'],
  ['Is there a second way in?', 'We look for a backup key.'],
] as const;

/** For wallet teams: "If you shut down, can your users leave?" */
export function Check() {
  const [asked, setAsked] = useState<{ address: string; time: number }>();
  const [busy, setBusy] = useState(false);
  /** The last wallet that we could really read. The command below is for this one. */
  const [read, setRead] = useState(sample.address);
  const look = (address: string) => { setBusy(true); setAsked({ address, time: Date.now() }); };
  return (
    <>
      <div className="check">
        <header>
          <h1>If you shut down, can your users leave?</h1>
          <p className="lead soft">For teams that make passkey wallets. Paste the address of one of your wallets. We read it from Stellar and tell you what would still work without you.</p>
          <AddressBox button="Check this wallet" busy={busy} onAsk={look} ifSite="We need the address of one wallet. It starts with C." />
          <button className="small" aria-disabled={busy || undefined} onClick={() => { if (!busy) look(sample.address); }}>Try it with our sample wallet</button>
        </header>
        {asked ? <Answer key={asked.time} address={asked.address} onDone={(r) => { setBusy(false); if (r.lines.length) setRead(asked.address); }} onAgain={() => look(asked.address)} /> : (
          <section className="sheet">
            <h2>What we check</h2>
            <ul className="rows checks">{QUESTIONS.map(([title, text]) => <li key={title}><div><h3>{title}</h3><p className="soft">{text}</p></div></li>)}</ul>
          </section>
        )}
      </div>
      <Command address={read} />
      <Limits />
    </>
  );
}

function Answer({ address, onDone, onAgain }: { address: string; onDone: (result: WalletCheck) => void; onAgain: () => void }) {
  const [result, setResult] = useState<WalletCheck>(), place = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    let on = true;
    checkOne(address).catch((e: unknown): WalletCheck => ({
      is: 'unknown', says: 'Stellar does not answer right now', why: 'We could not check, so this is not a yes and not a no. Try again in a minute.',
      detail: e instanceof ReadFailed ? e.detail ?? e.message : String(e), lines: [],
    })).then((r) => { if (on) { setResult(r); done.current(r); } });
    // The focus stays here when the answer comes. On a small screen the answer stands below the box, so go there.
    place.current?.focus({ preventScroll: true });
    if (matchMedia('(max-width: 1099px)').matches) place.current?.scrollIntoView({ block: 'start' });
    return () => { on = false; };
  }, [address]);

  return <div className="place" ref={place} tabIndex={-1}>{result && !result.lines.length ? (
    <Problem title={result.says.replace(/\.$/, '')} text={result.why ?? ''} {...(result.detail && { detail: result.detail })}>
      {result.is === 'unknown' && <button onClick={onAgain}>Try again</button>}
    </Problem>
  ) : (
    <section className="sheet" aria-busy={!result}>
      <div role="status"><h2>{result ? result.says : 'Checking this wallet'}</h2></div>
      <div className="pills">
        {address === sample.address && <Pill is="sample">Our sample wallet</Pill>}
        {result && <Pill is="sample">{result.network === 'mainnet' ? 'Stellar mainnet' : 'Test network, not real money'}</Pill>}
      </div>
      {result
        ? <ul className="rows checks">{result.lines.map((l) => <Row key={l.id} line={l} />)}</ul>
        : <Reading rows={5}>Reading from Stellar. This takes a few seconds.</Reading>}
      {result?.note && <p className="warning">{result.note}</p>}
      <FullAddress value={address} />
    </section>
  )}</div>;
}

const PILLS: Record<CheckState, [text: string, look?: 'works' | 'wait' | 'sample']> = {
  pass: ['Pass', 'works'], fix: ['Fix this', 'wait'], fail: ['Fail'], unknown: ['Not checked', 'sample'],
};
function Row({ line }: { line: CheckLine }) {
  const [text, look] = PILLS[line.is];
  return (
    <li>
      <div>
        <h3>{line.says}</h3>
        <p className="soft">{line.why}</p>
        {line.detail && <details><summary>Details for experts</summary><pre>{line.detail}</pre></details>}
      </div>
      <Pill {...(look && { is: look })}>{text}</Pill>
    </li>
  );
}

function Command({ address }: { address: string }) {
  const [copied, setCopied] = useState(false), text = `npm run check -- --wallet ${address}`;
  return (
    <section className="command">
      <header>
        <h2>Ask again on every change</h2>
        <p className="soft">The same check runs as one command, so your automatic tests can stop a release that would lock users in. Run it in a copy of our code, after <code>npm ci</code>.</p>
        <a href={CODE}>Get the code on GitHub</a>
      </header>
      <div className="run">
        <div className="address">
          <code>{text}</code>
          <button type="button" className="small" onClick={() => {
            void navigator.clipboard.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
          }}>{copied ? 'Copied' : 'Copy'}</button>
        </div>
        {address === sample.address && <p className="soft">This is our sample wallet. Put the address of your own wallet there.</p>}
        <ul className="rows">
          <li>Users can leave<b>ends with 0</b></li>
          <li>Users cannot leave<b>ends with 1</b></li>
          <li>We could not check<b>ends with 2</b></li>
        </ul>
      </div>
    </section>
  );
}

const Limits = () => (
  <section className="limits">
    <h2>What this check cannot tell you</h2>
    <ul>
      <li>It never uses a passkey. It reads that one passkey may approve a move, but only a real rescue proves that the passkey works.</li>
      <li>It looks at one wallet. If your site makes different kinds of wallets, check one of each.</li>
      <li>It tries the tokens that we know. We may not see every token.</li>
    </ul>
    <a className="button" href="/try">Try a real rescue with a test wallet</a>
  </section>
);
