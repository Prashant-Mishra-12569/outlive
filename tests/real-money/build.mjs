// Our page and our extension as people get them, and once more our page with real rescues paused, in a folder of its own.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const run = (command, pause) => new Promise((ok, fail) => {
  spawn(command, { cwd: root, env: { ...process.env, VITE_REAL_RESCUES: pause ? 'off' : '' }, shell: true, stdio: ['ignore', 'ignore', 'inherit'] }).on('close', (code) => (code ? fail(new Error(`${command} failed`)) : ok()));
});
await run('npm run build -w @outlive/core');
await Promise.all([run('npm run zip -w @outlive/extension'), run('npm run build:for-tests -w @outlive/extension'), run('npm run build:site -w @outlive/demo'), run('npx playwright install chromium')]);
await Promise.all([run('npm run build -w @outlive/web'), run('npm run build:paused -w @outlive/web', true)]);
