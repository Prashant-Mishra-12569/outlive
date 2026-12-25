import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Problem, amount } from '@outlive/ui';
import { askPhoenix, type Trial } from './live';
import { PhoenixSite } from './PhoenixSite';
import { short } from './short';

interface Now { pools: { name: string; holds: string }[]; dollars: bigint; rows: Record<number, Trial> }

/** Phoenix right now: what is inside, and if its contracts still let people leave. Nothing here is saved, all of it is read live. */
export function Phoenix() {
  const place = useRef<HTMLElement>(null);
  const [now, setNow] = useState<Now>(), [failed, setFailed] = useState(false), [asking, setAsking] = useState(false);
  const read = useCallback(async () => {
    setFailed(false); setNow(undefined); setAsking(true);
    try {
      await askPhoenix((news) => {
        if ('pools' in news) {
          const pools = news.pools.map((p) => ({
            name: p.map((h) => h.code).join(' and '), holds: p.map((h) => `${amount(h.amount).replace(/\.\d+$/, '')} ${h.code}`).join(', '),
          }));
          setNow({ pools, dollars: news.dollars, rows: {} });
        } else if ('trial' in news) setNow((n) => n && { ...n, rows: { ...n.rows, [news.pool]: news.trial } });
      });
    } catch { setFailed(true); }
  }, []);

  // Read only when the person sees it, so that the first screen is never slowed down.
  useEffect(() => {
    const near = new IntersectionObserver(([seen]) => { if (seen?.isIntersecting) { near.disconnect(); void read(); } });
    near.observe(place.current!);
    return () => near.disconnect();
  }, [read]);

  const all = now?.pools.length ?? 12;
  const rows = Object.values(now?.rows ?? {}), worked = rows.filter((r) => r.worked).length;
  const main = now?.pools.findIndex((p) => p.name === 'XLM and USDC') ?? -1, cost = now?.rows[main]?.cost;
  const finished = !!now && rows.length === all, home = location.pathname === '/';
  return (
    <section className="sheet phoenix" ref={place} aria-labelledby="phoenix">
      <div className="say">
        <h2 id="phoenix">{home ? 'A second example: money in an app' : 'Phoenix’s pools right now'}</h2>
        {home && (
          <>
            <p className="soft">Phoenix is a trading app on Stellar. If its website does not work for you, your own wallet can ask its contracts directly.</p>
            <PhoenixSite />
            <a className="button small" href="/phoenix">Leave Phoenix here</a>
          </>
        )}
      </div>
      {failed && !finished ? (
        <Problem title="Stellar does not answer right now" text="These numbers are read live, so we cannot show them. Check your internet, then try again.">
          <button onClick={() => void read()}>Try again</button>
        </Problem>
      ) : (
        <div className="figures" aria-busy={asking && !finished}>
          <Figure text={now && `$${amount(now.dollars, 0).replace(/\.00$/, '')}`} label={now ? `still inside ${all} pools` : 'still inside its pools'} />
          <Figure text={finished ? `${worked} of ${all}` : now && `${worked}`} label={finished ? 'trial exits worked just now' : 'trial exits worked so far'} />
          <Figure text={cost && `${short(cost)} XLM`} label="network cost to leave the XLM and USDC pool" />
        </div>
      )}
      {!(failed && !finished) && (
        <div className="asked">
          <div className="rail many" style={{ '--all': all } as CSSProperties} role="img" aria-label={`${worked} of ${all} pools let people leave`}>
            {Array.from({ length: all }, (_, i) => <span key={i} data-is={now?.rows[i] ? (now.rows[i].worked ? 'yes' : 'no') : undefined} />)}
          </div>
          <p className="soft">Your browser asks every pool for a small exit. A green ball means that the pool would pay. These are trials, so nothing moves.</p>
          <details>
            <summary>See every pool</summary>
            {finished ? (
              <ul className="rows pools">
                {now.pools.map((p, i) => {
                  const r = now.rows[i]!;
                  return <li key={i}><span>{p.name}<small>{p.holds}</small></span><b>{r.worked ? `${short(r.cost!)} XLM` : 'Refused'}<small>{r.worked ? 'to leave, ' : ''}answered in {r.seconds.toFixed(1)} s</small></b></li>;
                })}
              </ul>
            ) : <p className="soft">Still asking…</p>}
            <p className="soft">Read from Stellar mainnet, from Phoenix’s own contracts. The dollar amount uses the prices inside these pools and counts 1 USDC as $1. The trials use shares that Phoenix’s staking contract keeps, never a person’s address. Your own cost can be different. A pool that nobody used for a long time costs more, because Stellar must first wake it up.</p>
          </details>
        </div>
      )}
    </section>
  );
}

function Figure({ text, label }: { text: string | 0n | undefined; label: string }) {
  return <p className="figure">{text ? <b>{text}</b> : <b className="wait"><span className="unseen">Reading</span></b>}<span className="soft">{label}</span></p>;
}
