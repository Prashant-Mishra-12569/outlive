import { Networks, TransactionBuilder, nativeToScVal, scValToNative, type Transaction } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { PHOENIX_POOLS } from '../src/phoenix-pools.js';
import { KNOWN_TOKENS, PHOENIX, phoenixAllPools, phoenixDeposits, phoenixPools, phoenixTotal, phoenixWorth, readThrough, tryLeavingPhoenix, type Reader } from '../src/index.js';

const token = (code: string) => KNOWN_TOKENS[Networks.PUBLIC]!.find((t) => t.code === code)!.contract;
const POOL = 'CBHCRSVX3ZZ7EGTSYMKPEFGZNWRVCSESQR3UABET4MIW52N4EVU6BIZX';
const STAKING = 'CAF3UJ45ZQJP6USFUIMVMGOUETUTXEC35R2247VJYIVQBGKTKBZKNBJ3';
/** The answer of Phoenix's factory about one of its real pools. */
const pool = (address: string, a: [string, bigint], b: [string, bigint], shares: bigint, share = PHOENIX_POOLS.find((p) => p[0] === address)![1]) => ({
  pool_address: address,
  pool_response: {
    asset_a: { address: token(a[0]), amount: a[1] }, asset_b: { address: token(b[0]), amount: b[1] },
    asset_lp_share: { address: share, amount: shares }, stake_address: PHOENIX_POOLS.find((p) => p[0] === address)![2],
  },
});
const [EMPTIED, EURC_POOL] = ['CD5XNK', 'CBISUL'].map((start) => PHOENIX_POOLS.find(([p]) => p.startsWith(start))![0]) as [string, string];
const POOLS = [
  pool(EMPTIED, ['PHO', 0n], ['USDC', 0n], 890n),
  pool(POOL, ['XLM', 1000n], ['USDC', 100n], 400n),
  pool(EURC_POOL, ['XLM', 5000n], ['EURC', 7n], 100n),
];

/** A connection that gives these answers. A text means that the contract refuses. */
function answering(answers: Record<string, unknown>) {
  const asked: { contract: string; method: string; args: unknown[] }[] = [];
  const server = {
    simulateTransaction: async (tx: Transaction) => {
      const [op] = (TransactionBuilder.fromXDR(tx.toXDR(), Networks.PUBLIC) as Transaction).operations;
      if (op?.type !== 'invokeHostFunction' || op.func.type !== 'hostFunctionTypeInvokeContract') throw new Error('not a call');
      const [contract, method, ...args] = [op.func.invokeContract.contractAddress, op.func.invokeContract.functionName, ...op.func.invokeContract.args];
      const { Address } = await import('@stellar/stellar-sdk');
      const name = method.toString();
      asked.push({ contract: Address.fromScAddress(contract).toString(), method: name, args: args.map((a) => scValToNative(a as never)) });
      const answer = answers[name];
      if (typeof answer === 'string') return { error: answer };
      return { transactionData: '', minResourceFee: '5640569', result: { retval: answer } };
    },
  } as unknown as Reader;
  return { server, asked };
}
const whole = (n: bigint) => nativeToScVal(n, { type: 'i128' });

test('the known tokens have the addresses that Phoenix’s pools use', () => {
  expect(Object.fromEntries(['XLM', 'USDC', 'PHO', 'EURC', 'VEUR', 'VCHF', 'USDx', 'EURx', 'GBPx'].map((c) => [c, token(c)]))).toEqual({
    XLM: 'CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA', USDC: 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75',
    PHO: 'CBZ7M5B3Y4WWBZ5XK5UZCAFOEZ23KSSZXYECYX3IXM6E2JOLQC52DK32', EURC: 'CDTKPWPLOURQA2SGTKTUQOWRCBZEORB4BWBOMJ3D3ZTQQSGE5F6JBQLV',
    VEUR: 'CDHNIO6IJ7EBFUDVALSE347YYNV3RKFB3Y5NZ3W4RH4QP4IS56MGSI5E', VCHF: 'CDOZE45WZ67M6DNO577SKX3AG6N3I3Y6HZNA63APVYEAF2X6Q6P6V5G6',
    USDx: 'CDIKURWHYS4FFTR5KOQK6MBFZA2K3E26WGBQI6PXBYWZ4XIOPJHDFJKP', EURx: 'CBN3NCJSMOQTC6SPEYK3A44NU4VS3IPKTARJLI3Y77OH27EWBY36TP7U',
    GBPx: 'CBCO65UOWXY2GR66GOCMCN6IU3Y45TXCPBY3FLUNL4AOUMOCKVIVV6JC',
  });
});

test('pools: the empty one is left out, the biggest is first, the total uses the pools’ own price', async () => {
  const pools = await phoenixPools(answering({ query_all_pools_details: nativeToScVal(POOLS) }).server);
  expect(pools.map((p) => p.address)).toEqual([EURC_POOL, POOL]);
  // The emptied one can still owe rewards, so it is kept apart and not forgotten.
  const { emptied, missing } = await phoenixAllPools(answering({ query_all_pools_details: nativeToScVal(POOLS) }).server);
  expect(emptied.map((p) => p.address)).toEqual([EMPTIED]);
  // Ten of the thirteen real pools are not in this answer. That must not look like "we asked every pool".
  expect(missing).toBe(10);
  // XLM costs 0.1 here: 2 x 100 USDC, and 2 x 5000 XLM = 1000 USDC.
  expect(phoenixTotal(pools)).toBe(1200n);
  const worth = phoenixWorth(pools);
  expect([worth(token('USDC'), 7n), worth(token('XLM'), 1000n), worth(token('EURC'), 7n), worth(token('PHO'), 7n)]).toEqual([7n, 100n, 500n, undefined]);
});

test('a trial exit uses the shares of Phoenix’s staking contract, and says what it costs', async () => {
  const [, main] = await phoenixPools(answering({ query_all_pools_details: nativeToScVal(POOLS) }).server);
  const yes = answering({ withdraw_liquidity: nativeToScVal([5n, 7n], { type: 'i128' }) });
  expect(await tryLeavingPhoenix(yes.server, main!, 1_800_000_000)).toMatchObject({ worked: true, cost: 5640669n });
  expect(yes.asked).toHaveLength(1);
  expect(yes.asked[0]).toMatchObject({ contract: POOL, method: 'withdraw_liquidity' });
  expect(yes.asked[0]!.args.slice(0, 4)).toEqual([STAKING, 1000n, 1n, 1n]);
  expect(await tryLeavingPhoenix(answering({ withdraw_liquidity: 'Error(Contract, #303)' }).server, main!, 1_800_000_000)).toMatchObject({ worked: false, why: 'Error(Contract, #303)' });
  expect(await tryLeavingPhoenix(answering({ withdraw_liquidity: nativeToScVal([0n, 7n], { type: 'i128' }) }).server, main!, 1_800_000_000)).toMatchObject({ worked: false });
});

test('a deposit counts free and staked shares together', async () => {
  const [, main] = await phoenixPools(answering({ query_all_pools_details: nativeToScVal(POOLS) }).server);
  const { server } = answering({ balance: whole(10n), query_staked: nativeToScVal({ last_reward_time: 0n, stakes: [{ stake: 10n, stake_timestamp: 5n }, { stake: 20n, stake_timestamp: 6n }], total_stake: 30n }) });
  expect(await phoenixDeposits(server, [main!], STAKING)).toEqual([{ pool: main, shares: 10n, stakes: [{ shares: 10n, since: 5n }, { shares: 20n, since: 6n }], worth: [100n, 10n] }]);
  const nobody = answering({ balance: whole(0n), query_staked: nativeToScVal({ stakes: [] }) });
  const unread: string[] = [], look = (server: Reader, one = main!) => phoenixDeposits(server, [one], STAKING, undefined, (p) => unread.push(p.address));
  expect(await look(nobody.server)).toEqual([]);
  // A pool without a staking contract names itself. Nobody asks it for a stake.
  expect(await look(answering({ balance: whole(0n), query_staked: 'refused' }).server, { ...main!, staking: main!.address })).toEqual([]);
  expect(unread).toEqual([]);
  // No answer is not "nothing there".
  expect(await look(answering({ balance: whole(0n), query_staked: 'refused' }).server)).toEqual([]);
  expect(await look(answering({ balance: 'refused', query_staked: nativeToScVal({ stakes: [] }) }).server)).toEqual([]);
  expect(unread).toEqual([POOL, POOL]);
});

test('many questions: never more than the limit at once, and a broken connection is left alone', async () => {
  let now = 0, most = 0, failed = 0, spare = 0;
  const good = { simulateTransaction: async () => { most = Math.max(most, ++now); await new Promise((ok) => setTimeout(ok, 2)); now--; return 'yes'; } };
  const full = { simulateTransaction: async () => { failed++; throw { code: -32004, message: 'preflight queue full' }; } };
  const third = { simulateTransaction: async () => { spare++; return 'yes'; } };
  const server = readThrough([full, good, third] as never, 3);
  const answers = await Promise.all(Array.from({ length: 30 }, () => server.simulateTransaction({} as never)));
  expect(answers.every((a) => (a as unknown) === 'yes')).toBe(true);
  expect(most).toBe(3);
  expect(failed).toBeLessThanOrEqual(3);
  expect(spare).toBe(0);
});

test('when no connection answers, it says so and does not invent an answer', async () => {
  const full = { simulateTransaction: async () => { throw { code: -32004, message: 'preflight queue full' }; } };
  await expect(readThrough([full, full] as never).simulateTransaction({} as never)).rejects.toMatchObject({ code: 'NO_CONNECTION', detail: expect.stringContaining('queue full') });
});

test('a pool that only a connection knows is not shown, and neither is a real one with another share token', async () => {
  const usdc = token('USDC'), lies = [pool(POOL, ['XLM', 50_000n], ['USDC', 6000n], 6000n, usdc), { ...pool(POOL, ['XLM', 50_000n], ['USDC', 6000n], 6000n, usdc), pool_address: PHOENIX.factory }];
  const { pools, emptied } = await phoenixAllPools(answering({ query_all_pools_details: nativeToScVal([...lies, ...POOLS]) }).server);
  expect([...pools, ...emptied].map((p) => p.address)).toEqual([EURC_POOL, POOL, EMPTIED]);
  expect(pools.some((p) => p.shareToken === usdc)).toBe(false);
  // The list in our code: thirteen pools, no address twice, and no share token that is real money.
  expect(PHOENIX_POOLS).toHaveLength(13);
  for (const column of [0, 1]) expect(new Set(PHOENIX_POOLS.map((p) => p[column])).size).toBe(13);
  expect(PHOENIX_POOLS.some(([, share]) => KNOWN_TOKENS[Networks.PUBLIC]!.some((t) => t.contract === share))).toBe(false);
});
