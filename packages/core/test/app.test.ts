import { Address, Keypair, Networks, StrKey, TransactionBuilder, nativeToScVal, scValToNative, type Transaction, type xdr } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { tryLeavingApp, type Reader } from '../src/index.js';

const place = (n: number) => StrKey.encodeContract(new Uint8Array(32).fill(n));
const app = { networkPassphrase: Networks.TESTNET, exitContract: place(1), app: place(2), token: place(3) };
const owner = Keypair.random().publicKey();
const whole = (n: bigint) => nativeToScVal(n, { type: 'i128' });
const paid = (token: string, amount: bigint) => nativeToScVal([{ token: Address.fromString(token), amount }], { type: undefined as never });

/** An app that answers like this. A text means that it refuses. */
function answering(answers: Record<string, xdr.ScVal | string>) {
  const asked: { contract: string; name: string; args: unknown[] }[] = [];
  const server = {
    simulateTransaction: async (tx: Transaction) => {
      const [op] = tx.operations;
      if (op?.type !== 'invokeHostFunction' || op.func.type !== 'hostFunctionTypeInvokeContract') throw new Error('not a call');
      const { contractAddress, functionName, args } = op.func.invokeContract;
      const name = functionName.toString(), answer = answers[name];
      asked.push({ contract: Address.fromScAddress(contractAddress).toString(), name, args: args.map((a) => scValToNative(a) as unknown) });
      return typeof answer === 'string' ? { error: answer } : { transactionData: '', minResourceFee: '900', result: { retval: answer } };
    },
  } as unknown as Reader;
  return { server, asked };
}

test('leaving an app: the least amount is what the app paid in a trial, minus half a percent', async () => {
  const { server, asked } = answering({ saved: whole(1000n), withdraw: whole(800n), exit: paid(app.token, 800n) });
  const seen: bigint[] = [];
  expect(await tryLeavingApp(server, app, owner, (n) => seen.push(n))).toMatchObject({ inside: 1000n, receives: 800n, atLeast: 796n, cost: 1000n });
  expect(seen).toEqual([1000n]);
  expect(asked.map((a) => [a.contract, a.name])).toEqual([[app.app, 'saved'], [app.app, 'withdraw'], [app.exitContract, 'exit']]);
  const [from, to, calls, floors] = asked[2]!.args;
  expect([from, to]).toEqual([owner, owner]);
  expect(calls).toEqual([{ contract: app.app, function: 'withdraw', args: [owner, 1000n], required: true }]);
  expect(floors).toEqual([{ token: app.token, min: 796n }]);
});

test('leaving an app: every kind of failure stops, and none looks like a success', async () => {
  const good = { saved: whole(1000n), withdraw: whole(1000n), exit: paid(app.token, 1000n) };
  for (const [change, detail] of [
    [{ saved: 'gone' }, 'does not say what is inside'], [{ saved: whole(0n) }, 'holds nothing'],
    [{ withdraw: 'Error(Contract, #2)' }, 'Error(Contract, #2)'], [{ exit: 'Error(Contract, #6)' }, 'Error(Contract, #6)'],
    [{ exit: paid(app.token, 994n) }, 'something else'], [{ exit: paid(app.exitContract, 1000n) }, 'something else'],
  ] as const) {
    await expect(tryLeavingApp(answering({ ...good, ...change }).server, app, owner)).rejects.toMatchObject({ code: 'TRIAL_FAILED', detail: expect.stringContaining(detail) });
  }
  await expect(tryLeavingApp(answering({ ...good, withdraw: whole(0n) }).server, app, owner)).rejects.toMatchObject({ code: 'BAD_PLAN' });
});
