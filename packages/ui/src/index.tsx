import '@fontsource-variable/funnel-display';
import '@fontsource-variable/funnel-sans';
import '@fontsource-variable/jetbrains-mono';
import '../../../design/tokens.css';
import './ui.css';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import mark from '../../../design/brand/mark.svg';

export * from './network';

export function Page({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="top"><img src={mark} alt="" width="30" height="26" /><span>Outlive</span><em>Testnet</em></header>
      <main>{children}</main>
    </>
  );
}

/** One white sheet with the three steps at the top. */
export function Sheet({ step, title, children }: { step: 1 | 2 | 3; title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Tell people who listen to the page that a new step has started.
  useEffect(() => { heading.current?.focus(); }, [title]);
  return (
    <section className="sheet">
      <div className="steps" role="img" aria-label={`Step ${step} of 3`}>
        {[1, 2, 3].map((n) => <i key={n} className={n <= step ? 'on' : ''} />)}
      </div>
      <h1 ref={heading} tabIndex={-1}>{title}</h1>
      {children}
    </section>
  );
}

/**
 * The whole address, never shortened. `compare` is for the place where people
 * must read the end in their own wallet: no highlight and no copying there.
 */
export function FullAddress({ value, compare = false }: { value: string; compare?: boolean }) {
  const [copied, setCopied] = useState(false);
  if (compare) return <div className="address"><code>{value}</code></div>;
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

export function Working({ children }: { children: ReactNode }) {
  return <p className="working" role="status"><i aria-hidden="true" />{children}</p>;
}
