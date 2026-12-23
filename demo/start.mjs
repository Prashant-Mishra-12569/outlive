// The first things a command does. Only Node itself is needed here, so that even
// an old Node or a missing "npm ci" gives a clear message.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** A problem that we can explain to a person. Anything else is a mistake of ours. */
export class Plain extends Error {}
export const must = (ok, text) => { if (!ok) throw new Error(text); };
export const wait = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

/** Says what to do when this Node is older than package.json asks for. */
export function tooOld(version, wanted) {
  const numbers = (v) => v.replace(/^[^\d]*/, '').split('.').map(Number);
  const [major, minor = 0] = numbers(version), [needMajor, needMinor = 0] = numbers(wanted);
  if (major > needMajor || (major === needMajor && minor >= needMinor)) return undefined;
  return `This needs Node ${needMajor}.${needMinor} or newer. You have ${version.replace(/^v/, '')}. Get a new one from https://nodejs.org and run this again.`;
}

export function checkComputer() {
  const old = tooOld(process.versions.node, JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8')).engines.node);
  if (old) throw new Plain(old);
  if (!existsSync(`${ROOT}node_modules/@stellar/stellar-sdk`)) throw new Plain('Some parts are not installed yet. Run this first: npm ci');
}

/** Tries a few times, with a longer pause each time. The last problem is thrown. */
export async function again(work, { tries = 3, pause = 1000, giveUp = () => false, note = () => {} } = {}) {
  for (let i = 1; ; i += 1) {
    try { return await work(i); } catch (e) {
      if (i >= tries || giveUp(e)) throw e;
      note(i + 1, tries, e);
      await wait(pause * i);
    }
  }
}
