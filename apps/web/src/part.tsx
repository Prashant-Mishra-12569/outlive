import { Component, Suspense, lazy, type ComponentType, type ReactNode } from 'react';
import { Problem } from '@outlive/ui';

/** One page of the site, loaded when it is needed. On a weak line it is asked for three times. */
export const part = <P = object,>(load: () => Promise<ComponentType<P>>) => lazy(async () => {
  for (let i = 1; ; i++) {
    try { return { default: await load() }; } catch (e) {
      if (i === 3) throw e;
      await new Promise((ok) => setTimeout(ok, 600 * i));
    }
  }
});

/** Without this, one file that does not load would leave the whole page empty. */
export class Part extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  override render() {
    if (!this.state.broken) return <Suspense>{this.props.children}</Suspense>;
    return (
      <Problem title="This page did not load completely" text="Your internet may be weak. If you were moving tokens just now, look into your new wallet before you try again.">
        <button className="main" onClick={() => location.reload()}>Load it again</button>
      </Problem>
    );
  }
}
