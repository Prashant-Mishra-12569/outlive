import { EXTENSION_ID } from '@outlive/ui/extension-id';

/** What our extension answers. It only ever gets one thing from us: the new address. */
export type Reply =
  | { state: 'missing' | 'waiting' | 'closed' | 'refused' }
  | { state: 'needs-token'; token: string }
  | { state: 'approved'; approval: string };

interface Runtime {
  lastError?: unknown;
  sendMessage(id: string, message: { to?: string }, done: (reply?: Reply) => void): void;
}

/** Is it there? It refuses an empty message and opens nothing. Without the extension, nobody answers. */
export const hasExtension = () => ask({}).then((reply) => reply.state !== 'missing');

/** The first call opens the rescue screen. Later calls ask how it is going. */
export const askExtension = (to: string) => ask({ to });

function ask(message: { to?: string }): Promise<Reply> {
  const runtime = (globalThis as { chrome?: { runtime?: Runtime } }).chrome?.runtime;
  if (!runtime?.sendMessage) return Promise.resolve({ state: 'missing' });
  return new Promise((done) => {
    runtime.sendMessage(EXTENSION_ID, message, (reply) => done(runtime.lastError || !reply ? { state: 'missing' } : reply));
  });
}
