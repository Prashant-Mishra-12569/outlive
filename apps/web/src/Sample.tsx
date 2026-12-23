import { useEffect, useState } from 'react';
import { NETWORK, FullAddress, Pill, Problem, Reading, SAMPLE, amount, txLink } from '@outlive/ui';
import { ReadFailed, trySample, type AppTrial } from './live';
import { short } from './short';
import { useArrival } from './use-arrival';
import './leave.css';

/** Our own app without a website. The visitor's browser really tries to leave it, so nobody needs a wallet to see that it works. */
export function Sample({ onAgain, onOwn }: { onAgain: () => void; onOwn: () => void }) {
  const heading = useArrival();
  const [inside, setInside] = useState<bigint>(), [trial, setTrial] = useState<AppTrial>(), [failed, setFailed] = useState<{ why: string }>();
  useEffect(() => {
    let on = true;
    trySample((news) => { if (on && 'inside' in news) setInside(news.inside); }).then(
      (t) => { if (on) setTrial(t); },
      (e: unknown) => { if (on) setFailed({ why: e instanceof ReadFailed ? e.detail ?? e.message : String(e) }); },
    );
    return () => { on = false; };
  }, []);

  return (
    <section className="found leave">
      <div className="has">
        <div className="pills"><Pill is="sample">Sample, not real money</Pill><Pill>No website</Pill>{trial && <Pill is="works">Contract works</Pill>}</div>
        <h2 ref={heading} tabIndex={-1}>The sample app</h2>
        <p className="lead soft">This savings box is our own. We put it on Stellar’s test network, with 100 test XLM inside, and gave it no website. That is how an app looks when its site is gone. Can the money still come out?</p>
        <ul className="rows"><li>In the savings box{inside ? <b>{amount(inside)} XLM</b> : <b className="none">{failed ? 'Not read' : 'Reading…'}</b>}</li></ul>
        <details>
          <summary>For experts</summary>
          <div className="experts">
            <div className="field">The app<FullAddress value={SAMPLE.app} /></div>
            <div className="field">Our exit contract<FullAddress value={NETWORK.exitContract} /></div>
            <p className="soft">First the browser asks the app for all the money of one account. Then it tries that call through our exit contract, which refuses if less than the promised amount arrives.</p>
          </div>
        </details>
      </div>
      {failed ? (
        <Problem title="The trial did not work this time" text="Nothing moved. The test network may be busy. Try again in a minute." detail={failed.why}>
          <button onClick={onAgain}>Try again</button>
        </Problem>
      ) : (
        <div className="sheet" aria-busy={!trial}>
          {trial ? (
            <>
              <div role="status"><h3>Yes, all of it</h3></div>
              <ul className="rows">
                <li>The trial paid<b>{amount(trial.receives)} XLM</b></li>
                <li>You receive at least<b>{amount(trial.atLeast)} XLM</b></li>
                <li>Network cost<b>{short(trial.cost)} XLM</b></li>
                <li>Outlive fee<b className="none">None</b></li>
              </ul>
              <p className="soft">Your browser tried this exit on Stellar just now, in {trial.seconds.toFixed(1)} seconds. A trial moves nothing. <a href={txLink(SAMPLE.realExit)} target="_blank" rel="noreferrer">See an exit that we really sent</a>.</p>
              <button className="main" onClick={onOwn}>Look inside my own address</button>
              <button onClick={onAgain}>Try the sample again</button>
            </>
          ) : <><h3>{inside ? 'Trying to leave' : 'Looking inside'}</h3><Reading rows={4}>{inside ? 'Asking the app to pay out…' : 'Reading from Stellar…'}</Reading></>}
        </div>
      )}
    </section>
  );
}
