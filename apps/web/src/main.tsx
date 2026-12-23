import { Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { Page } from '@outlive/ui';

/** Each page loads only what it needs. The style page does not load the Stellar tools. */
const Rescue = lazy(() => import('./Rescue').then((m) => ({ default: m.Rescue })));
const Styleguide = lazy(() => import('./Styleguide').then((m) => ({ default: m.Styleguide })));

const style = location.pathname.replace(/\/$/, '') === '/styleguide';
if (style) document.title = 'Outlive: style page';

createRoot(document.getElementById('root')!).render(
  <Page wide={style} {...(style && { note: 'Style page' })}>
    <Suspense>{style ? <Styleguide /> : <Rescue />}</Suspense>
  </Page>,
);
