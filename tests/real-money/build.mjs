// Our page and our extension with real rescues switched on, each in its own folder. Nothing of it goes online.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const run = (command, real) => new Promise((ok, fail) => {
  spawn(command, { cwd: root, env: { ...process.env, VITE_REAL_RESCUES: real ? 'on' : '' }, shell: true, stdio: ['ignore', 'ignore', 'inherit'] }).on('close', (code) => (code ? fail(new Error(`${command} failed`)) : ok()));
});
await run('npm run build -w @outlive/core');
await Promise.all([run('npm run zip -w @outlive/extension'), run('npm run build:for-tests-real -w @outlive/extension', true), run('npm run build:site -w @outlive/demo'), run('npx playwright install chromium')]);
await run('npm run build:real -w @outlive/web', true);
