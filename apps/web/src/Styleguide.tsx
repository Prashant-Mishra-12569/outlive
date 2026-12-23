import { useState, type ReactNode } from 'react';
import {
  CountUp, FullAddress, NETWORK, Pill, Problem, Reading, Track, Working, type Step,
} from '@outlive/ui';
import { Opening } from './scene/Opening';
import alone from './scene/alone-small.webp';
import outside from './scene/outside-small.webp';
import './styleguide.css';

/** Every part of the site on one page. The other pages use only these parts. */
export function Styleguide() {
  return (
    <>
      <Opening>
        <p className="lead soft">Outlive gets your money out of Stellar wallets and apps whose websites are gone.</p>
        <AddressBox button="See what is stuck" />
        <p className="soft">This is the style page. It shows every part of the site. Amounts marked “sample” are not real.</p>
      </Opening>

      <Part title="Colours" about="Grey is gone. Green is alive. Your money, the main button and good news are green, and nothing else is.">
        <Colours />
      </Part>

      <Part title="Letters" about="Three free fonts, saved on our own site, so the page asks no other company for them.">
        <div className="letters">
          <div><p className="huge">Funnel Display</p><p className="soft">Headlines, amounts and the name</p></div>
          <div><p className="reading">Funnel Sans is for everything you read. It is 17 pixels tall, and never smaller than 14.</p></div>
          <div><p className="code">{NETWORK.exitContract.slice(0, 14)}…</p><p className="soft">JetBrains Mono, only for addresses and code</p></div>
        </div>
      </Part>

      <Part title="Buttons" about="Buttons are raised, like real keys, and go down when you press them. Each screen has one green button: the next step.">
        <Buttons />
      </Part>

      <Part title="Fields" about="Fields are pressed into the page, so you see where to type. They answer in plain words while you type.">
        <div className="fields">
          <Field label="Empty" help="Starts with G or C" />
          <Field label="Something is wrong" value="GCQ7 my wallet" wrong="A Stellar address has 56 letters and numbers. Copy it again." />
          <Field label="Filled in" value={NETWORK.exitContract} right="This has the form of a Stellar address" />
          <div className="field">An address you can copy<FullAddress value={NETWORK.exitContract} /></div>
        </div>
      </Part>

      <Part title="Steps" about="The ball rolls to the next step only when the last one is really finished. It never pretends.">
        <Steps />
      </Part>

      <Part title="Amounts" about="When your tokens are out, the amounts count up to their real value in half a second.">
        <Amounts />
      </Part>

      <Part title="Messages" about="First what happened, then what to do next. Difficult details stay closed until you open them.">
        <div className="messages">
          <div className="pills">
            <Pill>Website paused</Pill><Pill is="works">Contract works</Pill><Pill is="wait">Still answers</Pill><Pill is="sample">Sample</Pill>
          </div>
          <div className="warning"><h2>This site still answers</h2><p>If you can log in there, that is the easier way. To go on here, type the name of the site.</p></div>
          <Problem title="We stopped" text="The trial did not work, so nothing moved. Try again in a minute." detail="What an expert needs to find the cause stands here." />
          <div className="good"><h2>We tried it, and nothing moved yet</h2><p>You will receive exactly these amounts, or nothing moves.</p></div>
        </div>
      </Part>

      <Part title="Waiting, empty, stopped, done" about="Every page has all four, so you are never left with a blank screen.">
        <div className="four">
          <div className="sheet"><h2>Looking inside this address</h2><Reading>Reading from Stellar…</Reading></div>
          <div className="sheet nothing">
            <img src={alone} alt="" width="960" height="800" loading="lazy" />
            <h2>We found nothing here</h2>
            <p className="soft">We check a known list and may not see every token. If you know one, add it by its address.</p>
            <button>Add a token</button>
          </div>
          <div className="sheet">
            <h2>Stellar does not answer</h2>
            <p className="soft">Your money is safe and nothing moved. Check your internet, then try again.</p>
            <button>Try again</button>
          </div>
          <div className="sheet nothing">
            <img src={outside} alt="" width="960" height="800" loading="lazy" />
            <h2>Your tokens are out</h2>
            <p className="soft">They arrived in one transaction.</p>
            <button>Save a receipt</button>
          </div>
        </div>
      </Part>

      <Part title="All together" about="First what you have. Then what you get, what it costs, and one button.">
        <Leave />
      </Part>
    </>
  );
}

function Part({ title, about, children }: { title: string; about: string; children: ReactNode }) {
  return <section className="part"><header><h2>{title}</h2><p className="soft">{about}</p></header><div>{children}</div></section>;
}

const FORM = /^[GC][A-Z2-7]{55}$/;
function AddressBox({ button }: { button: string }) {
  const [text, setText] = useState(''), [said, setSaid] = useState<{ right: boolean; text: string }>();
  return (
    <form className="ask" noValidate onSubmit={(e) => {
      e.preventDefault();
      const right = FORM.test(text.trim());
      setSaid({ right, text: right ? 'This has the form of a Stellar address. The home page will look inside it.' : 'A Stellar address starts with G or C and has 56 letters and numbers. Copy it again.' });
    }}>
      <input aria-label="Stellar address" aria-describedby="said" aria-invalid={said && !said.right ? true : undefined} placeholder="Paste a Stellar address" value={text} autoComplete="off" spellCheck={false} onChange={(e) => { setText(e.target.value); setSaid(undefined); }} />
      <button className="main">{button}</button>
      <p id="said" role="status" className={said ? (said.right ? 'right' : 'wrong') : 'soft'}>{said?.text ?? 'Free to look. No sign-in, no wallet needed.'}</p>
    </form>
  );
}

const COLOURS = [
  ['mist', 'Mist', 'the page', 'wide'], ['paper', 'Paper', 'sheets', 'wide'],
  ['ink', 'Ink', 'text', 'dark'], ['exit', 'Exit', 'living money', 'dark'],
  ['gone', 'Gone', 'dead things', ''], ['exit-soft', 'Exit, soft', 'good news', ''],
  ['warn-soft', 'Warning', 'look twice', ''], ['bad-soft', 'Stopped', 'it did not work', ''],
] as const;
function Colours() {
  return (
    <ul className="colours">
      {COLOURS.map(([token, name, use, look]) => (
        <li key={token} className={`${token} ${look}`} style={{ background: `var(--${token})` }}><b>{name}</b><span>{use}</span></li>
      ))}
    </ul>
  );
}

function Buttons() {
  const [moving, setMoving] = useState(false);
  return (
    <div className="keys">
      <div className="live">
        <button className="main" disabled={moving} onClick={() => { setMoving(true); setTimeout(() => setMoving(false), 2200); }}>{moving ? 'Moving…' : 'Move these tokens'}</button>
        <button>Connect a wallet</button>
        <button className="small">Copy</button>
      </div>
      {moving && <Working>Sample of waiting. In a rescue this ends when Stellar is finished.</Working>}
      <ul className="looks">
        {([['Still', undefined], ['Mouse on it', 'hover'], ['Pressed', 'press'], ['Chosen with the keyboard', 'focus']] as const).map(([name, look]) => (
          <li key={name}><button className="main" data-look={look} tabIndex={-1}>Move these tokens</button><span className="soft">{name}</span></li>
        ))}
        <li><button className="main" disabled>Move these tokens</button><span className="soft">Not yet possible</span></li>
      </ul>
    </div>
  );
}

function Field({ label, value = '', help, right, wrong }: { label: string; value?: string; help?: string; right?: string; wrong?: string }) {
  const [text, setText] = useState(value);
  const said = text === value;
  return (
    <label className="field">{label}
      <input className={value ? 'mono' : ''} placeholder="Paste a Stellar address" value={text} spellCheck={false} aria-invalid={(said && !!wrong) || undefined} onChange={(e) => setText(e.target.value)} />
      <small className={said && wrong ? 'wrong' : said && right ? 'right' : ''}>{(said && (wrong ?? right)) || help || 'Starts with G or C'}</small>
    </label>
  );
}

const NAMES = ['New wallet', 'Your passkey', 'Move'] as const;
function Steps() {
  const [step, setStep] = useState<Step>(1);
  return (
    <div className="sheet">
      <Track step={step} names={NAMES} />
      <div className="live">
        {step < 3 ? <button onClick={() => setStep((step + 1) as Step)}>Finish this step</button> : <button onClick={() => setStep(1)}>Start again</button>}
        <Pill is="sample">Sample</Pill>
      </div>
    </div>
  );
}

function Amounts() {
  const [run, setRun] = useState(0);
  return (
    <div className="sheet">
      <p className="amount" key={run}><CountUp value={100_2000000n} /> XLM</p>
      <ul className="rows">
        <li>Old wallet<b>0.00<small>before 100.20</small></b></li>
        <li>New wallet<b>100.20<small>before 0.00</small></b></li>
        <li>Network cost<b>0.03 XLM</b></li>
      </ul>
      <div className="live"><button onClick={() => setRun(run + 1)}>Count again</button><Pill is="sample">Sample</Pill></div>
    </div>
  );
}

function Leave() {
  return (
    <div className="leave">
      <div className="has">
        <div className="pills"><Pill>Website gone</Pill><Pill is="works">Contract works</Pill><Pill is="sample">Sample</Pill></div>
        <h3>The sample app</h3>
        <p className="soft">Its website does not answer. Its contract on Stellar still does, so you can leave without the site.</p>
        <ul className="rows"><li>In the savings box<b>100.20 XLM</b></li><li>Rewards<b className="none">None to claim</b></li></ul>
      </div>
      <div className="sheet">
        <h3>Leave this app</h3>
        <ul className="rows"><li>You receive at least<b>99.70 XLM</b></li><li>Network cost<b>0.22 XLM</b></li><li>Outlive fee<b>None</b></li></ul>
        <button className="main">Connect a wallet to leave</button>
        <p className="soft">Outlive never holds your money. The app pays you directly.</p>
      </div>
    </div>
  );
}
