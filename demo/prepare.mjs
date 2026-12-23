// Gets a fresh clone ready for the demo: builds the parts it uses and fetches the test browser.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { Plain, ROOT, again } from './start.mjs';

function start(command, args, { onSay = () => {}, ...options } = {}) {
  return new Promise((ok) => {
    let said = '';
    const child = spawn(command, args, { cwd: ROOT, ...options });
    for (const out of [child.stdout, child.stderr]) out.on('data', (d) => { said += d; onSay(String(d)); });
    child.once('error', (e) => ok({ worked: false, said: e.message }));
    child.once('close', (code) => ok({ worked: code === 0, said }));
  });
}

async function build(script, part, what) {
  // One text for the shell, because npm is a different kind of file on Windows.
  const { worked, said } = await start(`npm run ${script} -w ${part}`, [], { shell: true });
  if (!worked) throw new Plain(`We could not build ${what}. Run "npm ci", then try again. The computer said:\n\n${said.trim().split('\n').slice(-15).join('\n')}`);
}

/** Always builds, so that the demo runs the code that is in this folder now. */
export async function buildAll() {
  await build('build', '@outlive/core', 'the core');
  await Promise.all([
    // Our page offers the extension as a download, so the extension comes first.
    build('zip', '@outlive/extension', 'the extension').then(() => build('build', '@outlive/web', 'our page')),
    build('build:site', '@outlive/demo', 'the sample wallet website'),
  ]);
}

/** Downloads the test browser when it is not there yet. */
export async function getBrowser({ note, progress }) {
  const { chromium } = await import('playwright');
  const there = () => existsSync(chromium.executablePath());
  if (there()) return;
  note('Downloading the test browser. This happens only the first time and can take some minutes.');
  const tool = join(dirname(createRequire(import.meta.url).resolve('playwright/package.json')), 'cli.js');
  await again(async () => {
    const { worked } = await start(process.execPath, [tool, 'install', '--no-shell', 'chromium'], {
      onSay: (text) => { const done = text.match(/\d+%/g)?.at(-1); if (done) progress(`The test browser: ${done}`); },
    });
    if (!worked || !there()) throw new Plain('We could not download the test browser. Check your internet and the free space on your disk, then run this again.');
  }, { tries: 2 });
}

/** Turns "the browser did not open" into something a person can do. */
export function browserProblem(error) {
  const text = String(error?.message);
  if (/missing dependencies|error while loading shared libraries/i.test(text)) {
    return new Plain('This computer misses some parts that the test browser needs. Run this once, then try again: npx playwright install-deps chromium');
  }
  if (/XServer|\$DISPLAY|ozone_platform/i.test(text)) return new Plain('This computer has no screen for a visible window. Run it without --show: npm run demo');
  return new Plain(`The test browser did not open. Try again. If it stays like this, run: npx playwright install --force chromium\nThe computer said: ${text.split('\n')[0]}`);
}
