import { useCallback, useState } from 'react';
import { AddressBox } from './AddressBox';
import { Found } from './Found';
import { CODE, EVIDENCE } from './links';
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
        <p className="lead soft">Outlive gets your money out of Stellar wallets and apps whose websites are gone.</p>
        <AddressBox button="See what is stuck" busy={busy} onAsk={look} />
        <div className="other">
          <a className="button small" href="/try">Try a real rescue</a>
          <button className="small" onClick={sample}>Try the sample app</button>
          <p>Lost the website of a passkey wallet? <a href="/rescue">Rescue your wallet</a></p>
        </div>
      </Opening>
      {asked?.address && <Found key={asked.time} address={asked.address} onBusy={setBusy} onAgain={() => look(asked.address!)} />}
      {asked && !asked.address && <Sample key={asked.time} onAgain={sample} onOwn={own} />}
      <Phoenix />
      <HowItWorks />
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
  ['See the exact amounts, then move them', 'We try the exit first and show you what arrives. You receive exactly that, or nothing moves.'],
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

function Honest() {
  return (
    <section className="honest">
      <h2>Good to know before you start</h2>
      <dl>
        <div><dt>Your money never passes through us</dt><dd>It goes from the old wallet to your new one in a single step. There is no fee, only the network cost.</dd></div>
        <div><dt>The rescue runs on the test network</dt><dd>It moves real money only after experts have checked it. Looking inside an address works for real wallets today.</dd></div>
        <div><dt>We need the passkey</dt><dd>If it was deleted from your phone and computer, we cannot open the wallet. Outlive cannot break into anything.</dd></div>
      </dl>
    </section>
  );
}
