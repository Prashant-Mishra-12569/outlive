// What we do on our private copy of Tea Caddy, done by a script: make the wallet, let Varial pay, put 5 XLM in it.
import { addReader, addVarial } from './browser.mjs';
import { press, see } from './screens.mjs';
import { must } from './start.mjs';

const APP = 'Varial (formerly Freighter)';
export async function makeOwnWallet(context, site, payer, network, { look = async () => {}, wrongNetwork = 'Another network' } = {}) {
  const page = await context.newPage(), errors = [], reader = await addReader(context, page), varial = await addVarial(page, payer, wrongNetwork);
  page.on('pageerror', (e) => errors.push(e.message));
  const off = (name) => page.getByRole('button', { name, exact: true }).isDisabled();
  // Somebody without the ending of our link sees nothing to press.
  await page.goto(site.url);
  await see(page, 'This is a private test');
  must(await page.getByRole('button').filter({ visible: true }).count() === 0, 'A stranger can press something');
  must(/noindex/.test(await page.getAttribute('meta[name=robots]', 'content')), 'Search engines may show the page');
  await page.goto(`${site.url}/#our-own-test`);
  await press(page, `Connect ${APP}`);
  await see(page, 'is on another network');
  await varial.shows(network);
  await press(page, `Connect ${APP}`);
  await see(page, 'Compare the whole address');
  must((await page.textContent('main')).includes(payer.publicKey()), 'The whole address of the payer is not shown');
  must(await off('Make the wallet with my passkey'), 'It goes on without "I understand"');
  await page.getByRole('checkbox').check();
  const sign = async (what) => {
    await see(page, 'Network cost, at most');
    const said = await page.textContent('#ask');
    must(said.includes(what) && /at most\s*0\.\d+ XLM/.test(said) && /C[A-Z2-7]{55}/.test(said), `The question is not complete: ${said}`);
    await look(page, what.split(' ')[0].toLowerCase());
    must(varial.signedFor.length === signed, 'It signed before the person pressed the button');
    signed += 1;
    await press(page, 'Sign it in Varial');
  };
  let signed = 0;
  // Stop once before it is sent. The next try goes on with the same passkey.
  await press(page, 'Make the wallet with my passkey');
  await see(page, 'Network cost, at most');
  await press(page, 'Stop');
  await see(page, 'You stopped it');
  await press(page, 'Make the wallet with my passkey');
  await sign('Make the passkey wallet');
  await see(page, 'The passkey wallet is on Stellar now');
  await press(page, 'Put 5 XLM in it');
  await sign('Put 5 XLM in the passkey wallet');
  await see(page, 'That is all it gets');
  await look(page, 'done');
  // Loading it again does not offer a second wallet or more money.
  await page.reload();
  await see(page, 'In this caddy');
  must(await page.getByRole('button', { name: /Put 5 XLM|Make the wallet/ }).filter({ visible: true }).count() === 0, 'It offers a second wallet or more money');
  const [createLink, fundLink] = await Promise.all(['#create-link', '#fund-link'].map((id) => page.getAttribute(id, 'href')));
  must((await page.textContent('#host')).trim() === 'localhost', 'It does not say to which website the passkey belongs');
  const made = { address: (await page.textContent('#address')).trim(), createLink, fundLink, passkey: await reader.credentials() };
  must(made.passkey.length === 1, 'It made more than one passkey');
  must(errors.length === 0, `Errors in the page:\n${errors.join('\n')}`);
  await page.close();
  return made;
}
