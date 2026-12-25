import { PLACES, Pill, REAL_RESCUES, moneyIcon } from '@outlive/ui';
import './choose.css';

/** The first question of every rescue. Nothing is chosen for the person. */
export function ChooseMoney({ asked }: { asked?: 'real' | undefined }) {
  return (
    <section className="choose">
      <h1>Which money do you want to rescue?</h1>
      {asked && !REAL_RESCUES && <p className="warning" role="status">Rescues with real money are not open yet. You can practise with test money.</p>}
      <div>
        <a className="money-card test" href={PLACES.test.address}>
          {moneyIcon('test')}
          <h2>Test money</h2>
          <p>Practise with a wallet on Stellar’s test network. Its tokens have no value, so nothing can go wrong.</p>
          <b className="button">Use test money</b>
        </a>
        {REAL_RESCUES ? (
          <a className="money-card real" href={PLACES.real.address}>
            {moneyIcon('real')}
            <h2>Real money</h2>
            <p>Your own old wallet, with tokens that have value. One token at a time. Beta, not audited.</p>
            <b className="button">Use real money</b>
          </a>
        ) : (
          <div className="money-card real locked">
            {moneyIcon('real')}
            <h2>Real money</h2>
            <p>Your own old wallet, with tokens that have value. We first rescue our own money this way.</p>
            <Pill is="wait">Coming after our first real rescue</Pill>
          </div>
        )}
      </div>
      <p className="soft">You can change it later. Then everything starts again from zero, and nothing goes from one to the other.</p>
    </section>
  );
}
