// What a person does on the screens, done by a script: press buttons and read what appears.
import { StrKey, TransactionBuilder } from '@stellar/stellar-sdk';
import { addReader } from './browser.mjs';
import { must } from './start.mjs';

const visible = (page, text) => page.getByText(text, { exact: false }).filter({ visible: true }).first();
export const see = (page, text) => visible(page, text).waitFor({ timeout: 45_000 });
export const press = (page, name) => page.getByRole('button', { name, exact: true }).click();

/** Which tab does the person see now? Asked in the rescue tab, because only the extension knows its tabs. */
export const inFront = (ext) => ext.evaluate(async () => {
  const mine = await chrome.tabs.getCurrent();
  if (mine.active) return 'rescue tab';
  return (await chrome.tabs.get(mine.openerTabId)).active ? 'our page' : 'another tab';
});
/** Nobody presses anything, and still the right tab comes to the front. */
export async function comesToFront(ext, which, when) {
  const end = Date.now() + 45_000;
  while (await inFront(ext) !== which) {
    must(Date.now() < end, `The ${which} did not come to the front ${when}`);
    await new Promise((ok) => { setTimeout(ok, 250); });
  }
}

/** Waits for a text. When the screen shows a problem first, throws what it says. */
export async function seeOrProblem(page, text) {
  const problem = page.locator('.problem').filter({ visible: true });
  await visible(page, text).or(problem).first().waitFor({ timeout: 60_000 });
  if (!(await visible(page, text).isVisible())) throw new Error((await problem.first().innerText()).replaceAll('\n', ' '));
}

/** Watches the questions that a page asks a Stellar connection, and the answers it gets. */
export function watchStellar(page, rpcUrl, onAnswer) {
  page.on('response', async (response) => {
    if (!response.url().startsWith(rpcUrl) || response.request().method() !== 'POST') return;
    try { onAnswer(response.request().postDataJSON(), (await response.json()).result ?? {}); } catch { /* a broken answer, and the page asks again */ }
  });
}

/**
 * A person makes a wallet on the sample wallet website. Returns its address, its transactions and the passkey.
 * onSuccess hears about each transaction at the moment the website itself learns that it worked.
 */
export async function makeWallet(context, site, { rpcUrl, onSuccess = () => {}, patience = 90_000 } = {}) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (rpcUrl) {
    const sent = new Set();
    watchStellar(page, rpcUrl, ({ method, params }, result) => {
      if (method === 'sendTransaction') sent.add(result.hash);
      if (method === 'getTransaction' && result.status === 'SUCCESS' && sent.delete(params.hash)) onSuccess(params.hash);
    });
  }
  const reader = await addReader(context, page);
  await page.goto(site.url);
  await page.click('#make');
  const status = () => page.textContent('#status');
  try {
    await page.waitForFunction(() => document.getElementById('wallet').dataset.fundTx || /did not work/.test(document.getElementById('status').textContent), null, { timeout: patience });
  } catch { throw new Error(`The wallet site is too slow. It says: ${await status()} ${errors.join(' ')}`); }
  const { createTx, fundTx } = await page.evaluate(() => ({ ...document.getElementById('wallet').dataset }));
  must(createTx && fundTx, `The wallet site failed: ${await status()} ${errors.join(' ')}`);
  await page.locator('#wallet').waitFor();
  return { page, address: (await page.textContent('#address')).trim(), createTx, fundTx, passkey: await reader.credentials() };
}

/**
 * A connection that is some seconds behind: after a transaction has worked, it still shows the old balances for a
 * while. `slowest` is a wallet whose balance stays old for twice as long, because each answer can come from another
 * computer of the same connection. Returns how often it did so.
 */
export async function answerLate(page, rpcUrl, networkPassphrase, seconds, slowest) {
  const known = new Map();
  let worked = 0, late = 0;
  await page.route(`${rpcUrl}/**`, async (route) => {
    const { method, params, id } = route.request().postDataJSON() ?? {};
    const [operation] = method === 'simulateTransaction' ? TransactionBuilder.fromXDR(params.transaction, networkPassphrase).operations : [];
    const asks = operation?.func && !operation.auth?.length ? operation.func.toXdr('base64') : undefined;
    const wait = asks && operation.func.toXdr('hex').includes(Buffer.from(StrKey.decodeEd25519PublicKey(slowest)).toString('hex')) ? 2 * seconds : seconds;
    if (asks && known.has(asks) && worked && Date.now() < worked + wait * 1000) { late++; await route.fulfill({ json: { ...known.get(asks), id } }); return; }
    const response = await route.fetch(), json = await response.json();
    if (asks) known.set(asks, json);
    if (method === 'getTransaction' && json.result?.status === 'SUCCESS') worked ||= Date.now();
    await route.fulfill({ response, json });
  });
  return { times: () => late, stop: () => page.unroute(`${rpcUrl}/**`) };
}

/**
 * The approval of the old wallet, as it leaves our page for the trial run. Anyone who watches the connection could
 * copy it. That is why the attacks use exactly this one.
 */
export function copyApproval(page, rpcUrl, networkPassphrase) {
  return new Promise((found) => {
    page.on('request', (request) => {
      if (!request.url().startsWith(rpcUrl) || request.method() !== 'POST') return;
      const { method, params } = request.postDataJSON();
      if (method !== 'simulateTransaction') return;
      const [operation] = TransactionBuilder.fromXDR(params.transaction, networkPassphrase).operations;
      const signed = (operation.auth ?? []).find(({ credentials: c }) => c.type === 'sorobanCredentialsAddress' && c.address.signature.type !== 'scvVoid');
      if (signed) found(signed.toXdr('base64'));
    });
  });
}
