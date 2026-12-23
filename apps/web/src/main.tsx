import { Suspense, lazy, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Page } from '@outlive/ui';
import { CODE, EVIDENCE } from './links';
import { NeedsComputer, isPhone } from './NeedsComputer';

/** Each page loads only what it needs. The home page starts without the Stellar tools. */
const Home = lazy(() => import('./Home').then((m) => ({ default: m.Home })));
const Rescue = lazy(() => import('./Rescue').then((m) => ({ default: m.Rescue })));
const Try = lazy(() => import('./Try').then((m) => ({ default: m.Try })));
const Leave = lazy(() => import('./Leave').then((m) => ({ default: m.Leave })));
const Check = lazy(() => import('./Check').then((m) => ({ default: m.Check })));
const Styleguide = lazy(() => import('./Styleguide').then((m) => ({ default: m.Styleguide })));

const LINKS = [
  ['Try it', '/try'],
  ['Rescue a wallet', '/rescue'],
  ['Leave Phoenix', '/phoenix'],
  ['For wallet teams', '/check'],
  ['Evidence', EVIDENCE],
  ['GitHub', CODE],
] as const;

function RescuePage() {
  const [phone, setPhone] = useState(isPhone);
  return phone ? <NeedsComputer onGoOn={() => setPhone(false)} /> : <Rescue />;
}

const path = location.pathname.replace(/\/$/, '');
const page = path === '/rescue' ? <Page note="Testnet"><Suspense><RescuePage /></Suspense></Page>
  : path === '/try' ? <Page note="Testnet"><Suspense><Try /></Suspense></Page>
  : path === '/phoenix' ? <Page wide links={LINKS}><Suspense><Leave /></Suspense></Page>
  : path === '/check' ? <Page wide links={LINKS}><Suspense><Check /></Suspense></Page>
  : path === '/styleguide' ? <Page wide note="Style page"><Suspense><Styleguide /></Suspense></Page>
    : <Page wide links={LINKS}><Suspense><Home /></Suspense></Page>;
if (path === '/rescue') document.title = 'Outlive: rescue a wallet';
if (path === '/try') document.title = 'Outlive: try a rescue';
if (path === '/phoenix') document.title = 'Outlive: leave Phoenix';
if (path === '/check') document.title = 'Outlive: can your users leave?';
if (path === '/styleguide') document.title = 'Outlive: style page';

createRoot(document.getElementById('root')!).render(page);
