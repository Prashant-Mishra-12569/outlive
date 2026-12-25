import { EXTENSION_ID } from '@outlive/ui/extension-id';
import extension from '../../extension/package.json' with { type: 'json' };

/** What our extension answers. It only ever gets one thing from us: the new address. */
export type Reply =
  | { state: 'missing' | 'waiting' | 'closed' | 'finished' | 'refused' }
  | { state: 'needs-token'; token: string }
  | { state: 'approved'; approval: string };

interface Runtime {
  lastError?: unknown;
  sendMessage(id: string, message: { to?: string }, done: (reply?: Reply & { version?: string }) => void): void;
}

export type Extension = 'missing' | 'old' | 'ready';
/** The first two numbers must be the same. An installed extension never changes by itself, but this page does. */
const pair = (version = '') => version.split('.').slice(0, 2).join('.');
export const fits = (version?: string, ours = extension.version) => pair(version) === pair(ours);
/** Is it there, and does it fit this page? It refuses an empty message and opens nothing. Without the extension, nobody answers. */
export const hasExtension = (): Promise<Extension> => ask({}).then((reply) => (reply.state === 'missing' ? 'missing' : fits(reply.version) ? 'ready' : 'old'));

/** The first call opens the rescue screen. Later calls ask how it is going. */
export const askExtension = (to: string) => ask({ to });

function ask(message: { to?: string }): Promise<Reply & { version?: string }> {
  const runtime = (globalThis as { chrome?: { runtime?: Runtime } }).chrome?.runtime;
  if (!runtime?.sendMessage) return Promise.resolve({ state: 'missing' });
  return new Promise((done) => {
    runtime.sendMessage(EXTENSION_ID, message, (reply) => done(runtime.lastError || !reply ? { state: 'missing' } : reply));
  });
}
