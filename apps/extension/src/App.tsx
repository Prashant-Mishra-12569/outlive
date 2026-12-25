import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { StrKey } from '@stellar/stellar-sdk';
import { Stop, allSay, checkOwner, connectTo, findWallet, passkeyOf, readWallet, type PasskeyAnswer, type Wallet } from '@outlive/core';
import { MoneyBar, PLACES, Problem, SITE, Sheet, Working, type Message } from '@outlive/ui';
import { MoveStep } from './MoveStep';
import { OneByOne } from './OneByOne';
import { release, takeScreen, type Released, type Rescue } from './requests';
import { checkSite, readSite, type Site, type SiteAnswer } from './site';
import { giveBack, isOurScreen, store } from './store';
import { comeBack, goToPage } from './tabs';
import { NOT_ALLOWED, NOT_A_SITE, STILL_ANSWERS, explain } from './words';

/** What the passkey answered to our first question. With it we see if a wallet really belongs to it. */
interface Touch { challenge: Uint8Array; passkey: PasskeyAnswer }
/** The site was asked, and its passkey was used. */
interface Opened { site: Site; answer: SiteAnswer; touch: Touch }
type View =
  | { at: 'loading' } | { at: 'start' }
  | { at: 'elsewhere'; tab: number }
  | { at: 'site'; rescue: Rescue; opened?: Opened }
  | { at: 'move'; rescue: Rescue; opened: Opened; wallet: Wallet }
  | { at: 'approved'; rescue: Rescue; site: Site; permission: Released }
  | { at: 'finished'; rescue: Rescue; site: Site; permission: Released };

/** Every screen of a rescue says which money it is about. */
export function App() {
  const [rescue, setRescue] = useState<Rescue>();
  return (
    <>
      {rescue && <MoneyBar money={PLACES[rescue.place].network.money} />}
      <Screens onRescue={setRescue} />
    </>
  );
}

function Screens({ onRescue }: { onRescue: (rescue: Rescue) => void }) {
  const [view, setView] = useState<View>({ at: 'loading' });
  useEffect(() => {
    const id = new URLSearchParams(location.search).get('id');
    void (async () => {
      const mine = id ? await takeScreen(id, (await browser.tabs.getCurrent())?.id, store, isOurScreen) : undefined;
      if (mine && !('elsewhere' in mine)) onRescue(mine);
      if (mine && 'elsewhere' in mine) {
        const there = await store.get(id!);
        if (there) onRescue(there);
        setView({ at: 'elsewhere', tab: mine.elsewhere });
      // One token at a time goes on after an approval, also when somebody loads this tab again before the page has taken it.
      } else setView(mine && (['waiting', 'needs-token'].includes(mine.state) || (mine.state === 'approved' && PLACES[mine.place].oneByOne)) ? { at: 'site', rescue: mine } : { at: 'start' });
    })();
  }, [onRescue]);

  /** The site goes back to the browser's own keeping. Says if that worked. */
  const giveSiteBack = async (rescue: Rescue, site: Site) => {
    // First take the site out of this rescue. Then two rescues that end together do not wait for each other.
    const now = await store.get(rescue.id);
    if (now) { const { permission: _, ...rest } = now; await store.put(rest); }
    return release(site.permission, rescue.id, store, giveBack);
  };

  switch (view.at) {
    case 'loading': return null;
    case 'start': return <Start />;
    case 'elsewhere':
      return (
        <Sheet step={1} title="This rescue is open in another tab">
          <p className="soft">Go on there. You can close this tab.</p>
          <button className="main" onClick={() => void browser.tabs.update(view.tab, { active: true })}>Go to that tab</button>
        </Sheet>
      );
    case 'site':
      return <SiteStep rescue={view.rescue} opened={view.opened} onFound={(opened, wallet) => setView({ at: 'move', rescue: view.rescue, opened, wallet })} />;
    case 'move':
      if (PLACES[view.rescue.place].oneByOne) {
        return <OneByOne rescue={view.rescue} site={view.opened.site} wallet={view.wallet} onOther={() => setView({ at: 'site', rescue: view.rescue, opened: view.opened })}
          onFinished={async () => {
            const permission = await giveSiteBack(view.rescue, view.opened.site), now = await store.get(view.rescue.id);
            if (now) await store.put({ ...now, ...(permission === 'stuck' && { permission: view.opened.site.permission }), state: 'finished' });
            setView({ at: 'finished', rescue: view.rescue, site: view.opened.site, permission });
            // A permission that is stuck needs the person here. Otherwise the Outlive page shows how it ended.
            await (permission === 'stuck' ? comeBack(view.rescue.siteTab) : goToPage(view.rescue.siteTab));
          }} />;
      }
      return (
        <MoveStep rescue={view.rescue} site={view.opened.site} wallet={view.wallet} onOther={() => setView({ at: 'site', rescue: view.rescue, opened: view.opened })} onApproved={async (approval) => {
          const { site } = view.opened, { id } = view.rescue;
          const permission = await giveSiteBack(view.rescue, site), rescue = await store.get(id);
          // Forgotten in the meantime, because the page changed to the other money.
          if (!rescue) throw new Error('This rescue is over. Start again on the Outlive page.');
          // The approval is written once, as the last step. After that the page takes it, and it must not come back.
          await store.put({ ...rescue, ...(permission === 'stuck' && { permission: site.permission }), state: 'approved', approval });
          setView({ at: 'approved', rescue: view.rescue, site, permission });
          // A permission that is stuck needs the person here first.
          if (permission !== 'stuck') await goToPage(view.rescue.siteTab);
        }} />
      );
    case 'approved':
      return (
        <Sheet step={3} title="Your passkey approved it">
          <p className="soft">Nothing has moved yet. Your new wallet signs last, on the Outlive page. Then the tokens move.</p>
          <p className="soft">The approval works for this one rescue, for about 5 minutes.</p>
          <GivenBack site={view.site} permission={view.permission} />
          <button className="main" onClick={() => void goToPage(view.rescue.siteTab)}>Go to the Outlive page</button>
        </Sheet>
      );
    case 'finished':
      return (
        <Sheet step={3} title="You are finished here">
          <p className="soft">The Outlive page shows what moved. You can close this tab.</p>
          <GivenBack site={view.site} permission={view.permission} />
          <button className="main" onClick={() => void goToPage(view.rescue.siteTab)}>Go to the Outlive page</button>
        </Sheet>
      );
  }
}

function GivenBack({ site, permission }: { site: Site; permission: Released }) {
  return permission === 'gone' ? <p className="good">We gave back the permission for {site.host}.</p>
    : permission === 'needed' ? <p className="soft">Your other rescue of {site.host} still needs the permission. It gives it back at its end.</p>
    : <p className="warning">Your browser did not take back the permission for {site.host}. Open chrome://extensions, choose Outlive, then Details, and remove the site there.</p>;
}

/** Opened from the toolbar, so there is no new address yet. */
function Start() {
  return (
    <Sheet step={1} title="Start with your new wallet">
      <p className="soft">Your tokens need a place to go. Open the Outlive page and connect your new wallet there. That page then opens this screen again.</p>
      <a className="button main" href={`${SITE}/rescue`}>Open the Outlive page</a>
      <p className="soft">Page does not open? Run <code>npm run web</code> in the Outlive folder, then open <code>localhost:4180/rescue</code>.</p>
    </Sheet>
  );
}

function SiteStep({ rescue, opened, onFound }: { rescue: Rescue; opened?: Opened | undefined; onFound: (opened: Opened, wallet: Wallet) => void }) {
  const { network } = PLACES[rescue.place];
  const [typed, setTyped] = useState(opened?.site.host ?? '');
  const [checked, setChecked] = useState<{ site: Site; answer: SiteAnswer } | undefined>(opened);
  const [confirm, setConfirm] = useState(opened?.site.host ?? '');
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState<Message>();
  /** Set when the passkey works, but the address that we worked out is not the right wallet. */
  const [touch, setTouch] = useState<Touch | undefined>(opened?.touch);
  const [address, setAddress] = useState('');

  const run = async (doing: string, work: () => Promise<void>) => {
    setProblem(undefined);
    setBusy(doing);
    try { await work(); } catch (e) { setProblem(explain(e, 'find')); } finally { setBusy(''); }
  };

  const change = (value: string) => {
    // Another address needs its own permission. The old one goes back.
    if (checked) void forget(checked.site.permission);
    setTyped(value); setChecked(undefined); setConfirm(''); setProblem(undefined); setTouch(undefined);
  };

  const forget = async (permission: string) => {
    if (await release(permission, rescue.id, store, giveBack) === 'stuck') return;
    const { permission: _, ...now } = await store.get(rescue.id) ?? rescue;
    await store.put(now);
  };

  const check = () => {
    const site = readSite(typed);
    if (!site) { setProblem(NOT_A_SITE); return; }
    // The browser only shows its question right after a click, so ask first.
    const allowed = browser.permissions.request({ origins: [site.permission] });
    void run(`Asking ${site.host} if it is still there…`, async () => {
      if (!(await allowed)) { setProblem(NOT_ALLOWED); return; }
      const now = await store.get(rescue.id);
      if (now) await store.put({ ...now, permission: site.permission });
      setChecked({ site, answer: await checkSite(site) });
    });
  };

  const find = ({ site, answer: said }: { site: Site; answer: SiteAnswer }) => run('Use your passkey. Your browser asks for it now.', async () => {
    setTouch(undefined);
    const challenge = crypto.getRandomValues(new Uint8Array(32)), passkey = await passkeyOf(site.host)(challenge);
    setBusy('Looking for your wallet on Stellar…');
    try {
      const servers = await connectTo(network.rpc, network.agree);
      const { address: found } = await allSay(servers, (s) => findWallet(s, passkey.id, network.passphrase));
      await open(servers, { site, answer: said, touch: { challenge, passkey } }, found);
    } catch (e) {
      // Anybody can put something at an address that we work out. So the person can always type the right one.
      if (e instanceof Stop && e.code !== 'NO_CONNECTION') setTouch({ challenge, passkey });
      throw e;
    }
  });

  const findByAddress = (at: Opened) => run('Looking for your wallet on Stellar…', async () => open(await connectTo(network.rpc, network.agree), at, address.trim()));

  /** Is the key inside this wallet really the one that just answered? We say it now, before the person chooses anything. */
  const open = async (servers: Awaited<ReturnType<typeof connectTo>>, at: Opened, wallet: string) => {
    const { challenge, passkey } = at.touch, found = await allSay(servers, (s) => readWallet(s, network.passphrase, wallet, passkey.id));
    await checkOwner(found, passkey, challenge);
    onFound(at, found);
  };

  const up = checked?.answer.kind === 'up';
  const mayGoOn = checked && (!up || confirm.trim().toLowerCase() === checked.site.host);
  return (
    <Sheet step={1} title="Which site made your wallet?">
      <p className="soft">We ask your browser for permission to use this one address, and give it back at the end.</p>
      <form className="buttons" onSubmit={(e) => { e.preventDefault(); if (!busy && !checked) check(); }}>
        <label className="field">Site address
          <input name="site" value={typed} onChange={(e) => change(e.target.value)} placeholder="wallet-name.com" autoComplete="off" spellCheck={false} disabled={!!busy} />
        </label>
        {!checked && <button className="main" disabled={!!busy || !typed.trim()}>Check this site</button>}
      </form>

      {checked && !up && (
        <p className="pill" role="status">{checked.answer.kind === 'error'
          ? `This site answers with an error (${checked.answer.status})` : 'This site does not answer'}</p>
      )}
      {checked && up && (
        <div className="warning" role="alert">
          <h2>{STILL_ANSWERS.title}</h2>
          <p>{STILL_ANSWERS.text}</p>
          <label className="field">Type {checked.site.host} to go on
            <input name="confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
        </div>
      )}
      {busy && <Working>{busy}</Working>}
      {problem && (
        <Problem {...problem} />
      )}
      {touch && checked && (
        <form className="buttons" onSubmit={(e) => { e.preventDefault(); void findByAddress({ ...checked, touch }); }}>
          <label className="field">Your old wallet address
            <input name="address" className="mono" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="C…" autoComplete="off" spellCheck={false} />
            <small>You may find it in an old message, a receipt or a block explorer. It starts with C.</small>
          </label>
          <button disabled={!!busy || !StrKey.isValidContract(address.trim())}>Look for this wallet</button>
        </form>
      )}
      {checked && (
        <>
          <button className="main" disabled={!!busy || !mayGoOn} onClick={() => void find(checked)}>Use your passkey</button>
          <p className="soft">This first time only finds your wallet. If your browser shows your passkey on this computer, pick that one: it is the easiest. If not, pick your phone and turn on Bluetooth on both.</p>
        </>
      )}
    </Sheet>
  );
}
