import { Address, Networks, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { tryCall, view, type Reader } from './connection.js';
import { Stop } from './errors.js';
import { PHOENIX_POOLS } from './phoenix-pools.js';
import { KNOWN_TOKENS } from './tokens.js';

/** Phoenix is a trading app on Stellar mainnet. We only read from it here. */
export const PHOENIX = { factory: 'CB4SVAWJA6TSRNOJZ7W2AWFW46D5VR4ZMFZKDIKXEINZCZEGZCJZCKMI', site: 'app.phoenix-hub.io' };

export interface Pool {
  address: string;
  /** The two tokens in the pool and how much of each is inside now. */
  holds: readonly [{ token: string; amount: bigint }, { token: string; amount: bigint }];
  shareToken: string;
  shares: bigint;
  staking: string;
}

const NETWORK: string = Networks.PUBLIC;
const contractOf = (code: string) => KNOWN_TOKENS[NETWORK]!.find((t) => t.code === code)!.contract;
const asset = (value: unknown) => {
  const { address, amount } = value as { address: string; amount: bigint };
  return { token: address, amount };
};

function readPool(entry: unknown): Pool {
  const { pool_address: address, pool_response: r } = entry as { pool_address: string; pool_response: Record<string, unknown> };
  const share = asset(r.asset_lp_share);
  return { address, holds: [asset(r.asset_a), asset(r.asset_b)], shareToken: share.token, shares: share.amount, staking: r.stake_address as string };
}

/** Is this one of Phoenix's real pools, with its real share token, staking contract and tokens? */
export const isPhoenixPool = ({ address, shareToken, staking, holds }: Pool): boolean => PHOENIX_POOLS.some(([pool, share, stake, a, b]) =>
  pool === address && share === shareToken && stake === staking && contractOf(a) === holds[0].token && contractOf(b) === holds[1].token);

/** Nobody signs for a contract that only a connection told us about. On testnet there is only our own sample pool. */
export function onlyPhoenix(networkPassphrase: string, pool: Pool): void {
  const money = [...KNOWN_TOKENS[networkPassphrase] ?? []].map((t) => t.contract).concat(pool.holds.map((h) => h.token));
  if ((networkPassphrase === NETWORK && !isPhoenixPool(pool)) || money.includes(pool.shareToken)) {
    throw new Stop('TRIAL_DIFFERS', 'This is not one of Phoenix’s pools, so we stopped. Nothing moved.', pool.address);
  }
}

/** One pool by its address, also on testnet, where our sample pool runs the same code. */
export async function phoenixPool(server: Reader, networkPassphrase: string, address: string): Promise<Pool> {
  const answer = await view(server, networkPassphrase, address, 'query_pool_info_for_factory');
  if (!answer) throw new Stop('NO_CONNECTION', 'The pool did not answer. Try again in a minute.');
  return readPool(answer);
}

/** Every pool that still holds money, the biggest first. */
export const phoenixPools = async (server: Reader): Promise<Pool[]> => (await phoenixAllPools(server)).pools;

/**
 * Also the pools that Phoenix has emptied. Their shares are worth nothing, but they can still owe rewards.
 * `missing` counts the real pools that are not in the answer, or not as we know them.
 */
export async function phoenixAllPools(server: Reader): Promise<{ pools: Pool[]; emptied: Pool[]; missing: number }> {
  const answer = await view(server, NETWORK, PHOENIX.factory, 'query_all_pools_details');
  if (!Array.isArray(answer)) throw new Stop('NO_CONNECTION', 'Phoenix’s contract did not give its list of pools. Try again in a minute.');
  const all = answer.map(readPool).filter(isPhoenixPool), full = (p: Pool) => p.shares > 0n && p.holds.every((h) => h.amount > 0n);
  const pools = all.filter(full), value = pricer(pools);
  return {
    pools: pools.map((p) => [p, value(p)] as const).sort((x, y) => (y[1] > x[1] ? 1 : -1)).map(([p]) => p),
    emptied: all.filter((p) => !full(p) && p.staking !== p.address),
    missing: PHOENIX_POOLS.length - new Set(all.map((p) => p.address)).size,
  };
}

/**
 * What a pool holds, in USDC with 7 decimals. Both sides of such a pool are
 * worth the same at the pool's own price, so we count the USDC or XLM side
 * twice. The price of XLM comes from the XLM and USDC pool with the most in it.
 */
function pricer(pools: readonly Pool[]): (pool: Pool) => bigint {
  const usdc = contractOf('USDC'), xlm = contractOf('XLM');
  const side = (p: Pool, token: string) => p.holds.find((h) => h.token === token)?.amount ?? 0n;
  const [main] = pools.filter((p) => side(p, usdc) && side(p, xlm)).sort((x, y) => (side(y, usdc) > side(x, usdc) ? 1 : -1));
  return (p) => {
    if (side(p, usdc)) return 2n * side(p, usdc);
    return main ? 2n * side(p, xlm) * side(main, usdc) / side(main, xlm) : 0n;
  };
}

/** What an amount of a token is worth in USDC with 7 decimals, at the prices inside these pools. Undefined when no pool says it. */
export function phoenixWorth(pools: readonly Pool[]): (token: string, amount: bigint) => bigint | undefined {
  const value = pricer(pools), usdc = contractOf('USDC'), side = (p: Pool, token: string) => p.holds.find((h) => h.token === token)?.amount ?? 0n;
  return (token, amount) => {
    if (token === usdc) return amount;
    // Both sides of a pool are worth the same. The biggest pool has the best price.
    const [best] = pools.filter((p) => side(p, token) > 0n && value(p) > 0n).sort((x, y) => (value(y) > value(x) ? 1 : -1));
    return best && amount * (value(best) / 2n) / side(best, token);
  };
}

export function phoenixTotal(pools: readonly Pool[]): bigint {
  const value = pricer(pools);
  return pools.reduce((sum, p) => sum + value(p), 0n);
}

export interface Trial { worked: boolean; cost?: bigint; seconds: number; why?: string }

/** A very small part of a pool. Enough to see if the contract still pays out. */
const SMALL_SHARE = 1000n;

/**
 * Asks a pool to pay out, without sending anything. The shares in this trial
 * are the ones that Phoenix's own staking contract keeps, so no person's
 * address is used. `now` is the time on Stellar.
 */
export async function tryLeavingPhoenix(server: Reader, pool: Pool, now: number): Promise<Trial> {
  const start = performance.now();
  const whole = (n: bigint) => nativeToScVal(n, { type: 'i128' });
  const answer = await tryCall(
    server, NETWORK, pool.address, 'withdraw_liquidity',
    Address.fromString(pool.staking).toScVal(), whole(SMALL_SHARE), whole(1n), whole(1n),
    nativeToScVal(BigInt(now + 300), { type: 'u64' }), xdr.ScVal.scvVoid(),
  );
  const seconds = (performance.now() - start) / 1000;
  if ('refused' in answer) return { worked: false, seconds, why: answer.refused };
  const paid = Array.isArray(answer.gives) && answer.gives.length === 2 && answer.gives.every((n) => typeof n === 'bigint' && n > 0n);
  return paid ? { worked: true, cost: answer.cost, seconds } : { worked: false, seconds, why: 'The pool paid nothing.' };
}

export interface Stake { shares: bigint; since: bigint }
export interface Deposit { pool: Pool; shares: bigint; stakes: Stake[]; worth: readonly [bigint, bigint] }

/**
 * What one address has inside Phoenix, and how much of each token that is right now. `unread` hears about each pool
 * that gave no answer, because no answer does not mean that nothing is there.
 */
export async function phoenixDeposits(
  server: Reader, pools: readonly Pool[], owner: string, networkPassphrase = NETWORK, unread: (pool: Pool) => void = () => {},
): Promise<Deposit[]> {
  const who = Address.fromString(owner).toScVal();
  const found = await Promise.all(pools.map(async (pool): Promise<Deposit> => {
    const [free, stake] = await Promise.all([
      view(server, networkPassphrase, pool.shareToken, 'balance', who),
      // One small pool has no staking contract and names itself instead.
      pool.staking === pool.address ? { stakes: [] } : view(server, networkPassphrase, pool.staking, 'query_staked', who),
    ]);
    if (typeof free !== 'bigint' || !Array.isArray((stake as { stakes?: unknown } | undefined)?.stakes)) unread(pool);
    const shares = typeof free === 'bigint' ? free : 0n;
    const { stakes: list = [] } = (stake ?? {}) as { stakes?: { stake: bigint; stake_timestamp: bigint }[] };
    const stakes = list.map((s): Stake => ({ shares: s.stake, since: s.stake_timestamp })).filter((s) => s.shares > 0n);
    const all = stakes.reduce((sum, s) => sum + s.shares, shares);
    const part = (amount: bigint) => amount * all / pool.shares;
    return { pool, shares, stakes, worth: [part(pool.holds[0].amount), part(pool.holds[1].amount)] };
  }));
  return found.filter((d) => d.shares > 0n || d.stakes.length > 0);
}

export interface Reward { token: string; amount: bigint }
/**
 * What Phoenix still owes one address for its stakes in a pool. When a stake ends before the rewards are taken,
 * Phoenix forgets them. So no answer is not the same as no rewards.
 */
export async function phoenixRewards(server: Reader, networkPassphrase: string, pool: Pool, owner: string): Promise<Reward[]> {
  const answer = await view(server, networkPassphrase, pool.staking, 'query_withdrawable_rewards', Address.fromString(owner).toScVal());
  const { rewards } = (answer ?? {}) as { rewards?: { reward_address: string; reward_amount: bigint }[] };
  if (!Array.isArray(rewards)) throw new Stop('NO_CONNECTION', 'Phoenix did not say if rewards are waiting for you, so we stopped. Nothing moved. Try again in a minute.');
  // On mainnet Phoenix pays rewards only in PHO. Another token there could be a stranger's own "USDC".
  if (networkPassphrase === NETWORK && rewards.some((r) => r.reward_address !== contractOf('PHO'))) {
    throw new Stop('TRIAL_DIFFERS', 'A connection named rewards that Phoenix does not pay, so we stopped. Nothing moved.');
  }
  return rewards.map((r) => ({ token: r.reward_address, amount: BigInt(r.reward_amount) }));
}
