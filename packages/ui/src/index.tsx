import '@fontsource-variable/funnel-display';
import '@fontsource-variable/funnel-sans';
import '@fontsource-variable/jetbrains-mono';
import '../../../design/tokens.css';
import './ui.css';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import mark from '../../../design/brand/mark.svg';

import { amount } from './network';

export * from './network';

type Link = readonly [name: string, to: string];
export type Links = readonly Link[];

export function Page({ children, wide, note, links, action }: { children: ReactNode; wide?: boolean; note?: string; links?: Links; action?: Link }) {
  return (
    <>
      <header className={wide || links ? 'top wide' : 'top'}>
        <a className="brand" href="/"><img src={mark} alt="" width="30" height="26" />Outlive</a>
        {note && <em>{note}</em>}
        {links && <Menu links={links} action={action} />}
      </header>
      <main className={wide ? 'wide' : undefined}>{children}</main>
    </>
  );
}

const here = (to: string) => (to === location.pathname.replace(/\/$/, '') ? 'page' : undefined);
/** Links in a row, and one that always shows. On a small screen the links stand behind one button, on a phone all of them do. */
function Menu({ links, action }: { links: Links; action?: Link | undefined }) {
  const [open, setOpen] = useState(false), all = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !all.current?.contains(e.target as Node)) setOpen(false); };
    addEventListener('keydown', close); addEventListener('pointerdown', close);
    return () => { removeEventListener('keydown', close); removeEventListener('pointerdown', close); };
  }, [open]);
  return (
    <div className="links" ref={all}>
      {action && <a className="button small action" href={action[1]} aria-current={here(action[1])}>{action[0]}</a>}
      <button type="button" className="small" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>Menu</button>
      <nav id="menu" className={open ? 'open' : undefined} onClick={() => setOpen(false)}>
        {links.map(([name, to]) => <a key={to} href={to} aria-current={here(to)}>{name}</a>)}
        {action && <a className="again" href={action[1]} aria-current={here(action[1])}>{action[0]}</a>}
      </nav>
    </div>
  );
}

export type Step = 1 | 2 | 3;
let lastStep: Step = 1;
/** The ball stands at the step you are on. Move it only when a step is really finished. */
export function Track({ step, names }: { step: Step; names?: readonly [string, string, string] }) {
  const track = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(lastStep);
  // A new screen starts with the ball where the last screen left it, so that it always rolls and never jumps.
  useEffect(() => { void track.current?.offsetWidth; lastStep = step; setAt(step); }, [step]);
  return (
    <div className="track" ref={track} style={{ '--at': (at - 1) / 2 } as CSSProperties}>
      <div className="rail" role="img" aria-label={`Step ${step} of 3`}><i /><i /><i /><b /></div>
      {names && <ol>{names.map((name, i) => <li key={name} aria-current={i + 1 === step ? 'step' : undefined}>{name}</li>)}</ol>}
    </div>
  );
}

/** One white sheet with the three steps at the top. */
export function Sheet({ step, title, children }: { step: Step; title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Tell people who listen to the page that a new step has started.
  useEffect(() => { heading.current?.focus(); }, [title]);
  return (
    <section className="sheet">
      <Track step={step} />
      <h1 ref={heading} tabIndex={-1}>{title}</h1>
      {children}
    </section>
  );
}

const COUNT = 500;
/** An amount that counts up to its real value in half a second. Screen readers hear only the real value. */
export function CountUp({ value, decimals = 7 }: { value: bigint; decimals?: number }) {
  const real = amount(value, decimals), shown = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const places = real.split('.')[1]!.length, start = performance.now();
    let frame = 0;
    const next = (now: number) => {
      const t = Math.min(Math.max((now - start) / COUNT, 0), 1);
      if (!shown.current) return;
      if (t === 1) { shown.current.textContent = real; return; }
      const part = value * BigInt(Math.round((1 - (1 - t) ** 3) * 1000)) / 1000n;
      const [whole, rest = ''] = amount(part, decimals).split('.');
      shown.current.textContent = `${whole}.${rest.padEnd(places, '0').slice(0, places)}`;
      frame = requestAnimationFrame(next);
    };
    frame = requestAnimationFrame(next);
    return () => { cancelAnimationFrame(frame); if (shown.current) shown.current.textContent = real; };
  }, [value, decimals, real]);
  return <><span className="unseen">{real}</span><span ref={shown} aria-hidden="true">{real}</span></>;
}

/** The whole address, never shortened, with the last 6 characters easy to see. */
export function FullAddress({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="address">
      <code>{value.slice(0, -6)}<b>{value.slice(-6)}</b></code>
      <button type="button" className="small" onClick={() => {
        void navigator.clipboard.writeText(value).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); });
      }}>{copied ? 'Copied' : 'Copy'}</button>
    </div>
  );
}

export const short = (address: string) => `${address.slice(0, 4)}…${address.slice(-6)}`;

export interface Message { title: string; text: string; detail?: string }

/** Something stopped. Says what happened and what to do next. */
export function Problem({ title, text, detail, children }: Message & { children?: ReactNode }) {
  return (
    <div className="problem" role="alert">
      <h2>{title}</h2>
      <p>{text}</p>
      {children}
      {detail && <details><summary>Details for experts</summary><pre>{detail}</pre></details>}
    </div>
  );
}

export function Working({ children, plain }: { children: ReactNode; plain?: boolean }) {
  return <p className="working" role={plain ? undefined : 'status'}><i aria-hidden="true" />{children}</p>;
}

export function Pill({ is, children }: { is?: 'works' | 'wait' | 'sample'; children: ReactNode }) {
  return <span className={is ? `pill ${is}` : 'pill'}>{children}</span>;
}

/** Empty rows with the size of the real ones, while we read from Stellar. */
export function Reading({ rows = 3, children }: { rows?: number; children: ReactNode }) {
  return (
    <div role="status">
      <Working plain>{children}</Working>
      <div className="ghost" aria-hidden="true">
        {Array.from({ length: rows }, (_, i) => <span key={i}><i style={{ width: `${[34, 46, 28][i % 3]}%` }} /><i style={{ width: `${[22, 16, 26][i % 3]}%` }} /></span>)}
      </div>
    </div>
  );
}
