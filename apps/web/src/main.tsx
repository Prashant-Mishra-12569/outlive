import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { PLACES, Page, REAL_RESCUES, placeOf, type Place } from '@outlive/ui';
import { ChooseMoney } from './ChooseMoney';
import { CODE, EVIDENCE } from './links';
import { MoneySwitch, rescuesLocked } from './MoneySwitch';
import { NeedsComputer, isPhone } from './NeedsComputer';
import { Part, part } from './part';

/** Each page loads only what it needs. The home page starts without the Stellar tools. */
const Home = part(() => import('./Home').then((m) => m.Home));
const Rescue = part<{ place: Place }>(() => import('./Rescue').then((m) => m.Rescue));
const Try = part(() => import('./Try').then((m) => m.Try));
const GetExtension = part(() => import('./GetExtension').then((m) => m.GetExtension));
const Leave = part(() => import('./Leave').then((m) => m.Leave));
const Check = part(() => import('./Check').then((m) => m.Check));

const LINKS = [
  ['Try it', '/try'],
  ['Rescue a wallet', '/rescue'],
  ['Leave Phoenix', '/phoenix'],
  ['For wallet teams', '/check'],
  ['Evidence', EVIDENCE],
  ['GitHub', CODE],
] as const;
/** Every page has the same top, so that nobody has to look for the extension. */
const top = { links: LINKS, action: ['Get the extension', '/extension'] } as const;

function RescuePage() {
  const [phone, setPhone] = useState(isPhone);
  const place = placeOf(location.href);
  if (phone) return <>{place && <MoneySwitch money={PLACES[place].network.money} test={PLACES.test.address} real={PLACES.real.address} locked={rescuesLocked} />}<NeedsComputer onGoOn={() => setPhone(false)} /></>;
  return place && (place !== 'real' || REAL_RESCUES) ? <Rescue place={place} /> : <ChooseMoney asked={place === 'real' ? place : undefined} />;
}

const path = location.pathname.replace(/\/$/, '');
const page = path === '/rescue' ? <Page {...top} wide={!placeOf(location.href)}><Part><RescuePage /></Part></Page>
  : path === '/try' ? <Page {...top}><Part><Try /></Part></Page>
  : path === '/extension' ? <Page {...top}><Part><GetExtension /></Part></Page>
  : path === '/phoenix' ? <Page {...top} wide><Part><Leave /></Part></Page>
  : path === '/check' ? <Page {...top} wide><Part><Check /></Part></Page>
    : <Page {...top} wide><Part><Home /></Part></Page>;
if (path === '/rescue') document.title = 'Outlive: rescue a wallet';
if (path === '/try') document.title = 'Outlive: try a rescue';
if (path === '/extension') document.title = 'Outlive: get the extension';
if (path === '/phoenix') document.title = 'Outlive: leave Phoenix';
if (path === '/check') document.title = 'Outlive: can your users leave?';

createRoot(document.getElementById('root')!).render(page);
