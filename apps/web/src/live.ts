import type { AppTrial, Holding, PhoenixPart, PhoenixPlan, StopCode, Trial, WalletCheck, WalletType } from '@outlive/core';

export type { AppTrial, Holding, Trial };
export interface Part { code: string; amount: bigint }
export interface Inside { type: WalletType; tokens: Holding[] }
/** A network that is missing here did not answer. That is not the same as "nothing there". */
export interface Looked { real?: Inside & { deposits: Part[][]; rewards: Part[]; unread: number }; test?: Inside }
export interface FoundToken { net: 'real' | 'test'; token: Holding }

/** One exit out of Phoenix: the plan from its trial, or the reason why the trial stopped. */
/** Something that Phoenix owes for a stake. `accepted` says if the wallet can receive this token already. */
export interface Owed { code: string; token: string; amount: bigint; decimals: number; accepted: boolean }
/** What waits in one pool, and what it costs to take it. The cost is only known when the wallet accepts every token. `loses` means that it costs more than it brings. */
export interface Claim { owed: Owed[]; cost: bigint; waking: bigint; refused?: string; loses: boolean }
/** With a claim and no plan, the pool itself is empty and only rewards are left. */
export interface Exit { part: PhoenixPart; names: [string, string]; claim?: Claim; plan?: PhoenixPlan; loses?: boolean; stopped?: { code: StopCode; detail: string } }
/** `unread` counts the pools that gave no answer. */
export interface Leaving { deposits: Part[][]; exits: Exit[]; xlm: bigint; unread: number }

export type Ask = { what: 'phoenix' } | { what: 'inside'; address: string } | { what: 'token'; address: string; token: string } | { what: 'sample' }
  | { what: 'leaving'; address: string; sample: boolean } | { what: 'check'; address: string };
export type News = { pools: Part[][]; dollars: bigint } | { pool: number; trial: Trial } | { inside: bigint } | { deposits: Part[][] };
export type Reply = ({ is: 'news' } & News) | { is: 'done'; value: unknown } | { is: 'failed'; message: string; detail?: string };

export class ReadFailed extends Error { constructor(message: string, readonly detail?: string) { super(message); } }

let reader: Worker | undefined, last = 0;
/** Asks the thread that reads from Stellar. It starts with the first question. */
function ask<T>(question: Ask, onNews?: (news: News) => void): Promise<T> {
  reader ??= new Worker(new URL('./read.worker.ts', import.meta.url), { type: 'module' });
  const worker = reader, id = ++last;
  return new Promise<T>((ok, fail) => {
    const stop = () => { worker.removeEventListener('message', hear); worker.removeEventListener('error', broken); };
    const broken = () => { stop(); reader = undefined; fail(new ReadFailed('The part of the page that reads from Stellar did not start.')); };
    const hear = ({ data }: MessageEvent<{ id: number; reply: Reply }>) => {
      if (data.id !== id) return;
      const { reply } = data;
      if (reply.is === 'news') { onNews?.(reply); return; }
      stop();
      if (reply.is === 'done') ok(reply.value as T); else fail(new ReadFailed(reply.message, reply.detail));
    };
    worker.addEventListener('message', hear);
    worker.addEventListener('error', broken);
    worker.postMessage({ id, ask: question });
  });
}

export const askPhoenix = (onNews: (news: News) => void) => ask<void>({ what: 'phoenix' }, onNews);
export const lookInside = (address: string) => ask<Looked | 'mistake'>({ what: 'inside', address });
export const lookForToken = (address: string, token: string) => ask<FoundToken[]>({ what: 'token', address, token });
export const trySample = (onNews: (news: News) => void) => ask<AppTrial>({ what: 'sample' }, onNews);
export const askLeaving = (address: string, sample: boolean, onNews: (news: News) => void) => ask<Leaving | 'mistake'>({ what: 'leaving', address, sample }, onNews);
export const checkOne = (address: string) => ask<WalletCheck>({ what: 'check', address });
