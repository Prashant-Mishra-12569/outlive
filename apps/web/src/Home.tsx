import { useCallback, useState } from 'react';
import { AddressBox } from './AddressBox';
import { Found } from './Found';
import { CODE, EVIDENCE } from './links';
import { Pill } from '@outlive/ui';
import { Phoenix } from './Phoenix';
import { Sample } from './Sample';
import { Opening } from './scene/Opening';
import './home.css';

export function Home() {
  const [asked, setAsked] = useState<{ address?: string; time: number }>();
  const [busy, setBusy] = useState(false);
  const look = useCallback((address: string) => { setAsked({ address, time: Date.now() }); }, []);
  const sample = () => { setBusy(false); setAsked({ time: Date.now() }); };
  const own = () => { const box = document.querySelector<HTMLInputElement>('.ask input'); box?.scrollIntoView({ block: 'center' }); box?.focus({ preventScroll: true }); };
  return (
    <>
      <Opening>
        <p className="lead soft">Outlive gets your tokens out of a Stellar passkey wallet when its website is gone.</p>
        <AddressBox button="See what is stuck" busy={busy} onAsk={look} />
        <div className="other">
          <a className="button small" href="/try">Try a real rescue</a>
          <a className="button small" href="/rescue">Rescue my wallet</a>
          <button className="small" onClick={sample}>Try the sample app</button>
        </div>
      </Opening>
      {asked?.address && <Found key={asked.time} address={asked.address} onBusy={setBusy} onAgain={() => look(asked.address!)} />}
      {asked && !asked.address && <Sample key={asked.time} onAgain={sample} onOwn={own} />}
      <HowItWorks />
      <Today />
      <Phoenix />
      <Honest />
      <footer className="foot">
        <p className="soft">Outlive is open source and takes no fee.</p>
        <a href={EVIDENCE}>Evidence</a><a href={CODE}>GitHub</a>
      </footer>
    </>
  );
}

const STEPS = [
  ['Connect a new wallet', 'It receives your tokens. You choose it, and only you control it.'],
  ['Use your old passkey', 'You type the name of the site that is gone. Our Chrome extension then asks for the passkey you used there, on this computer or on your phone.'],
  ['See the exact amounts, then move them', 'We try the rescue first and show you what arrives. You receive exactly that, or nothing moves.'],
] as const;

/** The ball rolls down the groove while the person reads. */
function HowItWorks() {
  return (
    <section className="how" id="how">
      <header>
        <h2>Your passkey still works. Only its website is missing.</h2>
        <p className="soft">A passkey opens only on the site that made it. The Outlive extension can use it when that site is gone.</p>
        <a className="button main" href="/try">Try a real rescue with a test wallet</a>
        <a href="/rescue">Rescue my own wallet</a>
      </header>
      <div className="path">
        <div className="groove" aria-hidden="true"><b /></div>
        <ol>{STEPS.map(([title, text]) => <li key={title}><h3>{title}</h3><p className="soft">{text}</p></li>)}</ol>
      </div>
    </section>
  );
}

const CAN = [
  ['Passkey wallets made with Smart Account Kit', 'With one passkey that may approve everything. Real money is beta: so far only 5 XLM of our own.'],
  ['Passkey wallets made with passkey-kit', 'Ten published versions, with a passkey that has no limits. Real money is beta: we tried these with test money only.'],
  ['Money in Phoenix’s pools', 'With your own Stellar wallet, for real money. Beta: we have only run trials there.'],
] as const;
const CANNOT = [
  ['Other tokens, with real money', 'With real money we move only XLM, USDC and EURC, up to a limit for each move.'],
  ['Money in other apps', 'Each app needs its own way out. Phoenix is the only one we know.'],
  ['Money on an exchange', 'The exchange holds the keys. Only it can pay you.'],
  ['A passkey that was deleted', 'If it is gone from your phone and computer, nobody can open the wallet. Outlive cannot break into anything.'],
] as const;

/** Short and honest, before anybody spends time here. */
function Today() {
  const list = (all: typeof CAN | typeof CANNOT) => <ul className="rows">{all.map(([what, why]) => <li key={what}><span><strong>{what}</strong><small>{why}</small></span></li>)}</ul>;
  return (
    <section className="today" aria-labelledby="today">
      <h2 id="today">What Outlive can rescue today</h2>
      <div><h3><Pill is="works">Yes</Pill></h3>{list(CAN)}</div>
      <div><h3><Pill>No</Pill></h3>{list(CANNOT)}</div>
    </section>
  );
}

function Honest() {
  return (
    <section className="honest">
      <h2>Good to know before you start</h2>
      <dl>
        <div><dt>Your money never passes through us</dt><dd>It goes straight from the old wallet to your new one. There is no fee, only the network cost.</dd></div>
        <div><dt>You need a computer with Chrome</dt><dd>The rescue uses our extension, and phone browsers do not run it. The passkey itself can stay on your phone.</dd></div>
        <div><dt>This is not audited</dt><dd>We checked it ourselves, again and again. No outside expert has. Everything is open, so you can look.</dd></div>
      </dl>
    </section>
  );
}
