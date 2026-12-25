import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { highestCost, outcome, readSigned, send } from '../src/index.js';

const key = Keypair.random(), other = Keypair.random().publicKey();
const pay = (amount = '1', fee = '100') => new TransactionBuilder(new Account(key.publicKey(), '1'), { fee, networkPassphrase: Networks.TESTNET, timebounds: { minTime: 0, maxTime: 0 } })
  .addOperation(Operation.payment({ destination: other, asset: Asset.native(), amount })).build();

test('a wallet that signs exactly what we showed is fine', () => {
  const shown = pay(), signed = pay();
  signed.sign(key);
  expect(readSigned(shown, signed.toXDR(), Networks.TESTNET).signatures).toHaveLength(1);
});

test('a wallet that changes anything is refused', () => {
  for (const changed of [pay('2'), pay('1', '200')]) {
    changed.sign(key);
    expect(() => readSigned(pay(), changed.toXDR(), Networks.TESTNET)).toThrow(/changed the transaction/);
  }
  expect(() => readSigned(pay(), 'nonsense', Networks.TESTNET)).toThrow(/changed the transaction/);
});

test('a connection cannot make you pay far too much', () => {
  expect(highestCost(pay('1', '50000000'))).toBe(5_0000000n);
  expect(() => highestCost(pay('1', '50000001'))).toThrow(expect.objectContaining({ code: 'COST_TOO_HIGH' }));
  // Waking up an old wallet may cost much more, but then only that much more.
  expect(highestCost(pay('1', '490000000'), 40_0000000n)).toBe(49_0000000n);
  expect(() => highestCost(pay('1', '530000001'), 40_0000000n)).toThrow(expect.objectContaining({ code: 'COST_TOO_HIGH' }));
  // And never more than 150 XLM, whatever a connection says about waking it up.
  expect(highestCost(pay('1', '1500000000'), 150_0000000n)).toBe(150_0000000n);
  expect(() => highestCost(pay('1', '1500000001'), 150_0000000n)).toThrow(expect.objectContaining({ code: 'COST_TOO_HIGH' }));
});

const ok = { status: 'SUCCESS', ledger: 7, resultXdr: { feeCharged: 123n }, latestLedgerCloseTime: 1000 };
const nothing = (time = 1000, knowsSince = -5000) => ({ status: 'NOT_FOUND', latestLedgerCloseTime: time, oldestLedgerCloseTime: knowsSince });
const limited = () => new TransactionBuilder(new Account(key.publicKey(), '1'), { fee: '100', networkPassphrase: Networks.TESTNET, timebounds: { minTime: 0, maxTime: 1300 } })
  .addOperation(Operation.payment({ destination: other, asset: Asset.native(), amount: '1' })).build();
/** Answers in this order, and the last one for ever. An Error is a line that breaks. */
const line = (sends: unknown[], looks: unknown[]) => {
  const next = (list: unknown[]) => async () => { const a = list.length > 1 ? list.shift() : list[0]; if (a instanceof Error) throw a; return a; };
  return { sendTransaction: vi.fn(next(sends)), getTransaction: vi.fn(next(looks)) };
};
const lost = new Error('the line broke');
async function ends(work: Promise<unknown>) {
  const end = work.then((value) => ({ value }), (error: unknown) => ({ error }));
  await vi.runAllTimersAsync();
  return end;
}

describe('sending', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  test('it waits until Stellar says how it ended', async () => {
    const hash = Buffer.from(limited().hash()).toString('hex');
    expect(await ends(send(line([{ status: 'PENDING' }], [nothing(), lost, ok]) as never, limited()))).toEqual({ value: { hash, ledger: 7, cost: 123n } });
    expect(await ends(send(line([{ status: 'PENDING' }], [{ status: 'FAILED' }]) as never, limited()))).toMatchObject({ error: { code: 'SEND_FAILED' } });
  });

  test('when the line breaks while sending, we look, and never say that nothing moved without knowing it', async () => {
    // It had arrived, so Stellar refuses the second copy. The first one worked.
    expect(await ends(send(line([lost, { status: 'ERROR' }], [ok]) as never, limited()))).toMatchObject({ value: { ledger: 7 } });
    const { error } = await ends(send(line([lost], [lost]) as never, limited())) as { error: Error };
    expect(error).toMatchObject({ code: 'NOT_CONFIRMED' });
    expect(error.message).not.toMatch(/nothing moved/i);
    // Looking again later gives the real end.
    expect(await ends(outcome(line([], [ok]) as never, limited()))).toMatchObject({ value: { ledger: 7 } });
  });

  test('when its time is over and it did not run, it can never run, and only then nothing moved', async () => {
    expect(await ends(outcome(line([], [nothing(1300)]) as never, limited()))).toMatchObject({ error: { code: 'NOT_CONFIRMED' } });
    expect(await ends(outcome(line([], [nothing(1301)]) as never, limited()))).toMatchObject({ error: { code: 'SEND_FAILED', message: expect.stringContaining('Nothing moved') } });
    // Looked at again after a week: the connection has forgotten everything from that day, so its "not found" says nothing.
    expect(await ends(outcome(line([], [nothing(800_000, 200_000)]) as never, limited()))).toMatchObject({ error: { code: 'NOT_CONFIRMED' } });
  });

  test('with two connections, one alone cannot say that it worked or that it failed', async () => {
    const two = (a: unknown, b: unknown) => ends(send([line([{ status: 'PENDING' }], [a]), line([{ status: 'PENDING' }], [b])] as never, limited()));
    expect(await two(ok, ok)).toMatchObject({ value: { ledger: 7 } });
    expect(await two({ status: 'FAILED' }, { status: 'FAILED' })).toMatchObject({ error: { code: 'SEND_FAILED' } });
    for (const [a, b] of [[ok, nothing()], [ok, { status: 'FAILED' }], [{ status: 'FAILED' }, ok], [{ status: 'FAILED' }, lost], [ok, { ...ok, ledger: 8 }]]) {
      expect(await two(a, b)).toMatchObject({ error: { code: 'NOT_CONFIRMED' } });
    }
  });

  test('when one of two connections does not take it, the other one gets it', async () => {
    for (const first of [{ status: 'ERROR' }, { status: 'TRY_AGAIN_LATER' }, lost]) {
      const other = line([{ status: 'PENDING' }], [ok]);
      expect(await ends(send([line([first], [ok]), other] as never, limited()))).toMatchObject({ value: { ledger: 7 } });
      expect(other.sendTransaction).toHaveBeenCalledTimes(1);
    }
  });

  test('a clear no stops at once, and a busy Stellar is asked again', async () => {
    expect(await ends(send(line([{ status: 'ERROR' }], [nothing()]) as never, limited()))).toMatchObject({ error: { code: 'SEND_FAILED' } });
    // Pressed twice: Stellar refuses the second one, because the first one has worked.
    expect(await ends(send(line([{ status: 'ERROR' }], [ok]) as never, limited()))).toMatchObject({ value: { ledger: 7 } });
    expect(await ends(send(line([{ status: 'TRY_AGAIN_LATER' }, { status: 'PENDING' }], [ok]) as never, limited()))).toMatchObject({ value: { ledger: 7 } });
    expect(await ends(send(line([{ status: 'TRY_AGAIN_LATER' }], [ok]) as never, limited()))).toMatchObject({ error: { code: 'SEND_FAILED' } });
  });
});
