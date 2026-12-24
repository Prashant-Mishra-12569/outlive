import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Page, Problem } from '@outlive/ui';
import { App } from '../../src/App';

/** Without this, one fault of ours would leave the whole screen empty. Nothing is ever sent from here, so nothing moved. */
class Caught extends Component<{ children: ReactNode }, { error?: unknown }> {
  override state: { error?: unknown } = {};
  static getDerivedStateFromError(error: unknown) { return { error }; }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <Problem title="Something went wrong on this screen" text="Nothing moved. Load it again and start with the site address." detail={String(this.state.error)}>
        <button className="main" onClick={() => location.reload()}>Load it again</button>
      </Problem>
    );
  }
}

createRoot(document.getElementById('root')!).render(<Page><Caught><App /></Caught></Page>);
