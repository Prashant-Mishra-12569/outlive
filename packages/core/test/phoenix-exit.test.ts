import { Address, Keypair, Networks, StrKey, nativeToScVal, scValToNative, xdr, type Transaction } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { KNOWN_TOKENS, phoenixParts, planPhoenixExit, type Pool, type Reader } from '../src/index.js';

const place = (n: number) => StrKey.encodeContract(new Uint8Array(32).fill(n));
const [xlm, usdc] = KNOWN_TOKENS[Networks.PUBLIC]!.map((t) => t.contract) as [string, string];
const pool: Pool = { address: place(1), holds: [{ token: xlm, amount: 1000n }, { token: usdc, amount: 100n }], shareToken: place(2), shares: 400n, staking: place(3) };
const owner = Keypair.random().publicKey();
const whole = (n: bigint) => nativeToScVal(n, { type: 'i128' });
const pays = (...n: bigint[]) => xdr.ScVal.scvVec(n.map(whole));

interface Call { contract: string; name: string; args: xdr.ScVal[] }
const node = (c: Call, sub: xdr.SorobanAuthorizedInvocation[] = []) => new xdr.SorobanAuthorizedInvocation({
  function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({
    contractAddress: Address.fromString(c.contract).toScAddress(), functionName: c.name, args: c.args,
  })), subInvocations: sub,
});
const source = (root: xdr.SorobanAuthorizedInvocation) => new xdr.SorobanAuthorizationEntry({ credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation: root });
const unbond = { contract: pool.staking, name: 'unbond', args: [Address.fromString(owner).toScVal(), whole(30n), nativeToScVal(5n, { type: 'u64' })] };
const give = (to: string, n: bigint) => ({ contract: pool.shareToken, name: 'transfer', args: [Address.fromString(owner).toScVal(), Address.fromString(to).toScVal(), whole(n)] });

/** A pool that asks the person to approve these calls. */
function phoenix({ paid = pays(800n, 80n) as xdr.ScVal | string, inside = [unbond, give(pool.address, 30n)], extra = false, usdcBalance = whole(0n) as xdr.ScVal | string } = {}) {
  const asked: { name: string; args: unknown[] }[] = [];
  const server = {
    simulateTransaction: async (tx: Transaction) => {
      const [op] = tx.operations;
      if (op?.type !== 'invokeHostFunction' || op.func.type !== 'hostFunctionTypeInvokeContract') throw new Error('not a call');
      const { contractAddress, functionName, args } = op.func.invokeContract, name = functionName.toString();
      asked.push({ name, args: args.map((a) => scValToNative(a) as unknown) });
      const answer = name === 'balance' ? usdcBalance : paid;
      if (typeof answer === 'string') return { error: answer };
      const root = node({ contract: Address.fromScAddress(contractAddress).toString(), name, args: [...args] }, inside.map((c) => node(c)));
      const auth = name === 'balance' ? [] : [source(root), ...(extra ? [source(node(give(owner, 1n)))] : [])];
      return { transactionData: '', minResourceFee: '900', result: { retval: answer, auth } };
    },
  } as unknown as Reader;
  return { server, asked };
}
const [staked, free] = phoenixParts({ pool, shares: 7n, stakes: [{ shares: 30n, since: 5n }], worth: [0n, 0n] }, owner);
const plan = (options: Parameters<typeof phoenix>[0], part = staked!) => planPhoenixExit(phoenix(options).server, Networks.PUBLIC, part);

test('a stake leaves in one step, and the least is the trial minus half a percent', async () => {
  const { server, asked } = phoenix();
  expect(await planPhoenixExit(server, Networks.PUBLIC, staked!)).toMatchObject({ owner, shares: 30n, receives: [800n, 80n], atLeast: [796n, 79n], cost: 1000n });
  const [who, shares, a, b, until, stake] = asked.at(-1)!.args;
  expect([who, shares, a, b]).toEqual([owner, 30n, 1n, 1n]);
  expect(Number(until) - Date.now() / 1000).toBeGreaterThan(290);
  expect(stake).toEqual({ stake_amount: 30n, stake_timestamp: 5n });
});

test('shares that are not staked leave without a stake', async () => {
  const { server, asked } = phoenix({ inside: [give(pool.address, 7n)] });
  expect(await planPhoenixExit(server, Networks.PUBLIC, free!)).toMatchObject({ shares: 7n, receives: [800n, 80n] });
  expect(asked.at(-1)!.args[5]).toBeNull();
});

test('if the pool asks for anything more than this exit, we stop', async () => {
  for (const options of [
    { inside: [unbond, give(owner, 30n)] }, { inside: [unbond, give(pool.address, 31n)] }, { inside: [unbond] },
    { inside: [unbond, give(pool.address, 30n), give(pool.address, 30n)] }, { extra: true },
  ]) await expect(plan(options)).rejects.toMatchObject({ code: 'TRIAL_DIFFERS' });
});

test('a pool that refuses or pays nothing is never shown as an exit', async () => {
  await expect(plan({ paid: 'Error(Contract, #303)' })).rejects.toMatchObject({ code: 'TRIAL_FAILED', detail: 'Error(Contract, #303)' });
  for (const paid of [pays(0n, 80n), pays(800n)]) await expect(plan({ paid })).rejects.toMatchObject({ code: 'TRIAL_FAILED' });
});

test('a wallet that cannot hold USDC hears it before the trial', async () => {
  await expect(plan({ usdcBalance: 'Error(Contract, #13)' })).rejects.toMatchObject({ code: 'NEW_WALLET_CANNOT_HOLD', detail: usdc });
});
