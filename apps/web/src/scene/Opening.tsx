import { useCallback, useState, type ReactNode } from 'react';
import { Scene, type Moment } from './Scene';
import './opening.css';

/** The one big moment of the site: the words, the arch and the ball that rolls out. */
export function Opening({ children }: { children: ReactNode }) {
  const [moment, setMoment] = useState<Moment>('before');
  const [again, setAgain] = useState(0);
  const change = useCallback((m: Moment) => setMoment(m), []);
  return (
    <section className="opening" data-moment={moment}>
      <h1>
        <span className="died">The website died.<span aria-hidden="true">The website died.</span></span>{' '}
        <span className="alive">Your money didn’t.</span>
      </h1>
      <div className="stage">
        <Scene onMoment={change} again={again} />
        <button type="button" className="small replay" onClick={() => setAgain((n) => n + 1)}>Roll it again</button>
      </div>
      <div className="next">{children}</div>
    </section>
  );
}
