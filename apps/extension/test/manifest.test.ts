import { createHash } from 'node:crypto';
import { EXTENSION_ID, EXTENSION_KEY } from '@outlive/ui/extension-id';
import { expect, test } from 'vitest';
import config from '../wxt.config';

const manifest = (mode: string) => (config.manifest as (env: { mode: string }) => Record<string, unknown>)({ mode });

test('the real extension starts with no permission for any site', () => {
  expect(manifest('production')).toMatchObject({ name: 'Outlive', permissions: ['storage'], externally_connectable: { matches: ['https://outlive-stellar.vercel.app/*', 'http://localhost/*'] } });
  expect(manifest('production')).not.toHaveProperty('host_permissions');
  expect(manifest('production')).not.toHaveProperty('content_scripts');
});

test('the build for automatic tests differs only in its name and in localhost', () => {
  const { host_permissions, name, ...rest } = manifest('for-tests');
  const { name: _, ...real } = manifest('production');
  expect(rest).toEqual(real);
  expect([name, host_permissions]).toEqual(['Outlive (automatic tests)', ['http://localhost/*']]);
});

test('our page looks for the ID that Chrome makes from this key', () => {
  const start = createHash('sha256').update(Buffer.from(EXTENSION_KEY, 'base64')).digest('hex').slice(0, 32);
  expect([...start].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('')).toBe(EXTENSION_ID);
});
