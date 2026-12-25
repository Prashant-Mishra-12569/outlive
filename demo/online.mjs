// The way of a person who has only a browser: our page online, the extension that it offers as a download, and a
// wallet from a sample website online. Run: npm run test:online        Needs: internet.
// Only the passkey reader is virtual, and Chrome's permission is given on its own extensions page.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Networks } from '@stellar/stellar-sdk';
import { KNOWN_TOKENS, balanceOf } from '@outlive/core';
import { addReader, allowSite, openBrowser } from './browser.mjs';
import { makeWallet, press, see, seeOrProblem } from './screens.mjs';
import { must } from './start.mjs';
import { RPC, testnet, txLink } from './stellar.mjs';

const OURS = process.env.SITE ?? 'https://outlive-stellar.vercel.app', OLD = 'tea-caddy-wallet.vercel.app';
const token = KNOWN_TOKENS[Networks.TESTNET].find((t) => t.code === 'XLM').contract;
const balance = (who) => balanceOf(testnet(), Networks.TESTNET, token, who);
const folder = mkdtempSync(join(tmpdir(), 'outlive-download-'));
let browser;
try {
  const zip = await fetch(`${OURS}/outlive-extension.zip`);
  must(zip.ok, `The download answers ${zip.status}`);
  writeFileSync(join(folder, 'extension.zip'), Buffer.from(await zip.arrayBuffer()));
  const [tool, ...how] = process.platform === 'win32'
    ? ['powershell', '-NoProfile', '-Command', 'Expand-Archive extension.zip extension'] : ['unzip', '-q', 'extension.zip', '-d', 'extension'];
  execFileSync(tool, how, { cwd: folder });
  browser = await openBrowser(join(folder, 'extension'));
  const { context } = browser;
  console.log('  the extension was downloaded from our page and added');

  const old = await makeWallet(context, { url: `https://${OLD}` }, { rpcUrl: RPC });
  console.log(`  a wallet was made on ${OLD}: ${old.address}`);
  await old.page.close();

  const web = await context.newPage();
  await web.goto(`${OURS}/rescue?money=test`);
  await press(web, 'Make a test wallet for me');
  await seeOrProblem(web, 'This test wallet lives in this browser tab only');
  const to = (await web.locator('.address code').first().textContent()).trim();
  await press(web, 'Use this wallet');
  await allowSite(browser, `https://${OLD}/*`);
  await web.bringToFront();
  const opening = context.waitForEvent('page', { timeout: 20_000 });
  await press(web, 'Start the rescue');
  const ext = await opening;
  await addReader(context, ext, old.passkey);
  await ext.fill('[name=site]', OLD);
  await press(ext, 'Check this site');
  await see(ext, 'This site still answers');
  await ext.fill('[name=confirm]', OLD);
  await press(ext, 'Use your passkey');
  await seeOrProblem(ext, 'We found your wallet');
  must((await ext.textContent('main')).includes(old.address), 'Outlive found another wallet');
  await seeOrProblem(ext, 'We tried it, and nothing moved');
  await ext.fill('[name=new-address]', to);
  await press(ext, 'Move these tokens');
  await seeOrProblem(ext, 'Your passkey approved it');
  await see(ext, `We gave back the permission for ${OLD}`);
  const before = await balance(to);
  must(await balance(old.address) === 100_0000000n, 'Something moved too early');
  await web.bringToFront();
  await seeOrProblem(web, 'Your new wallet signs last');
  await press(web, 'Move these tokens');
  await seeOrProblem(web, 'Your tokens are out');
  const hash = (await web.getByRole('link', { name: 'See the transaction' }).getAttribute('href')).split('/').pop();
  const sent = await testnet().getTransaction(hash), cost = BigInt(sent.resultXdr.feeCharged.toString());
  must(sent.status === 'SUCCESS' && await balance(old.address) === 0n && await balance(to) === before + 100_0000000n - cost, 'The balances on Stellar are not what the screen says');
  console.log(`  rescued: ${txLink(hash)}\n  WITH ONLY A BROWSER: PASS`);
} finally {
  await browser?.close();
  rmSync(folder, { recursive: true, force: true });
}
