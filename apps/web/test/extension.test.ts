import { afterEach, expect, test, vi } from 'vitest';
import extension from '../../extension/package.json' with { type: 'json' };
import { hasExtension } from '../src/extension';

afterEach(() => { vi.unstubAllGlobals(); });
const answering = (reply?: object) => vi.stubGlobal('chrome', { runtime: { sendMessage: (_id: string, _message: object, done: (r?: object) => void) => done(reply) } });

test('an extension that is too old is noticed', async () => {
  expect(await hasExtension()).toBe('missing');
  answering(undefined);
  expect(await hasExtension()).toBe('missing');
  answering({ state: 'refused', version: extension.version });
  expect(await hasExtension()).toBe('ready');
  // The first ones did not say their version. They still use our older contract.
  for (const version of [undefined, '0.1.0', '0.1.9', '9.0.0']) {
    answering({ state: 'refused', version });
    expect(await hasExtension(), String(version)).toBe('old');
  }
});
