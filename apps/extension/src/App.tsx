import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { StrKey } from '@stellar/stellar-sdk';
import { Stop, connect, findWallet, passkeyOf, readWallet, type Wallet } from '@outlive/core';
import { NETWORK, SITE, Problem, Sheet, Working, type Message } from '@outlive/ui';
import { MoveStep } from './MoveStep';
import type { Rescue } from './requests';
import { checkSite, readSite, type Site, type SiteAnswer } from './site';
import { giveBack, store } from './store';
import { NOT_ALLOWED, NOT_A_SITE, explain } from './words';

type View =
  | { at: 'loading' } | { at: 'start' }
  | { at: 'site'; rescue: Rescue }
  | { at: 'move'; rescue: Rescue; site: Site; wallet: Wallet }
  | { at: 'approved'; rescue: Rescue; site: Site; gone: boolean };

export function App() {
  const [view, setView] = useState<View>({ at: 'loading' });
  useEffect(() => {
    const id = new URLSearchParams(location.search).get('id');
    void (id ? store.get(id) : Promise.resolve(undefined))
      .then((rescue) => setView(rescue && ['waiting', 'needs-token'].includes(rescue.state) ? { at: 'site', rescue } : { at: 'start' }));
  }, []);

  switch (view.at) {
    case 'loading': return null;
    case 'start': return <Start />;
    case 'site':
      return <SiteStep rescue={view.rescue} onFound={(site, wallet) => setView({ at: 'move', rescue: view.rescue, site, wallet })} />;
    case 'move':
      return (
        <MoveStep {...view} onApproved={async (approval) => {
          const gone = await giveBack(view.site.permission);
          await store.put({ ...(await store.get(view.rescue.id) ?? view.rescue), state: 'approved', approval });
          setView({ at: 'approved', rescue: view.rescue, site: view.site, gone });
          await browser.tabs.update(view.rescue.siteTab, { active: true }).catch(() => undefined);
        }} />
      );
    case 'approved':
      return (
        <Sheet step={3} title="Your passkey approved it">
          <p className="soft">Nothing has moved yet. Go back to the Outlive page. Your new wallet signs there, and then the tokens move.</p>
          <p className="soft">The approval works for this one rescue, for about 5 minutes.</p>
          {view.gone ? <p className="good">We gave back the permission for {view.site.host}.</p>
            : <p className="warning">Your browser did not take back the permission for {view.site.host}. Open chrome://extensions, choose Outlive, then Details, and remove the site there.</p>}
          <button className="main" onClick={() => void browser.tabs.update(view.rescue.siteTab, { active: true })}>Go to the Outlive page</button>
        </Sheet>
      );
  }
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

function SiteStep({ rescue, onFound }: { rescue: Rescue; onFound: (site: Site, wallet: Wallet) => void }) {
  const [typed, setTyped] = useState('');
  const [checked, setChecked] = useState<{ site: Site; answer: SiteAnswer }>();
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState<Message>();
  /** Set when the passkey works but its wallet address cannot be calculated. */
  const [passkey, setPasskey] = useState<Uint8Array>();
  const [address, setAddress] = useState('');

  const run = async (doing: string, work: () => Promise<void>) => {
    setProblem(undefined);
    setBusy(doing);
    try { await work(); } catch (e) { setProblem(explain(e, 'find')); } finally { setBusy(''); }
  };

  const change = (value: string) => {
    // Another address needs its own permission. The old one goes back.
    if (checked) void giveBack(checked.site.permission);
    setTyped(value); setChecked(undefined); setConfirm(''); setProblem(undefined); setPasskey(undefined);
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

  const find = (site: Site) => run('Use your passkey. Your browser asks for it now.', async () => {
    setPasskey(undefined);
    const answer = await passkeyOf(site.host)(crypto.getRandomValues(new Uint8Array(32)));
    setBusy('Looking for your wallet on Stellar…');
    const server = await connect(NETWORK.rpc);
    try {
      const { address: found } = await findWallet(server, answer.id, NETWORK.passphrase);
      onFound(site, await readWallet(server, NETWORK.passphrase, found, answer.id));
    } catch (e) {
      if (e instanceof Stop && e.code === 'NO_WALLET') setPasskey(answer.id);
      throw e;
    }
  });

  const findByAddress = (site: Site, id: Uint8Array) => run('Looking for your wallet on Stellar…', async () => {
    const server = await connect(NETWORK.rpc);
    onFound(site, await readWallet(server, NETWORK.passphrase, address.trim(), id));
  });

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
          <h2>This site still answers</h2>
          <p>If you can still log in there, move your tokens there. Only continue if you cannot get in.</p>
          <label className="field">Type {checked.site.host} to go on
            <input name="confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
        </div>
      )}
      {busy && <Working>{busy}</Working>}
      {problem && (
        <Problem {...problem}>
          {passkey && checked && (
            <form className="buttons" onSubmit={(e) => { e.preventDefault(); void findByAddress(checked.site, passkey); }}>
              <label className="field">Your old wallet address
                <input name="address" className="mono" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="C…" autoComplete="off" spellCheck={false} />
              </label>
              <button disabled={!!busy || !StrKey.isValidContract(address.trim())}>Look for this wallet</button>
            </form>
          )}
        </Problem>
      )}
      {checked && (
        <>
          <button className="main" disabled={!!busy || !mayGoOn} onClick={() => void find(checked.site)}>Use your passkey</button>
          <p className="soft">This first time only finds your wallet. If your browser shows your passkey on this computer, pick that one: it is the easiest. If not, pick your phone and turn on Bluetooth on both.</p>
        </>
      )}
    </Sheet>
  );
}
