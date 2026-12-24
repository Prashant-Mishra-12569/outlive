import { Address, Asset, Networks, SorobanDataBuilder, StrKey, hash, nativeToScVal, xdr, type Transaction } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { instanceKey } from '../src/find.js';
import { canPay, sleeping, wakes, wakingCost } from '../src/waking.js';

const at = (name: string) => StrKey.encodeContract(hash(new TextEncoder().encode(name)));
const [wallet, verifier, rescue] = ['wallet', 'verifier', 'rescue'].map(at) as [string, string, string];
const payer = StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(7));
const codeOf = (contract: string) => hash(Address.fromString(contract).toBuffer());
const codeKey = (contract: string) => xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash: codeOf(contract) as never }));
const text = (k: xdr.LedgerKey) => k.toXdr('base64');
const sorted = (names: string[]) => [...names].sort();
const NOW = 5000;

/** A small Stellar on which `lives` says how long a contract and its code stay awake. */
function stellar(lives: Record<string, [contract: number, code: number]>, { fee = '400000000', holds = 1000_0000000n } = {}) {
  const woken: string[][] = [];
  const server = {
    getLedgerEntries: async (...keys: xdr.LedgerKey[]) => ({
      latestLedger: NOW,
      entries: Object.entries(lives).flatMap(([contract, [own, code]]) => keys.flatMap((key) => {
        if (text(key) === text(instanceKey(contract))) {
          return [{ key, liveUntilLedgerSeq: own, val: { type: 'contractData', contractData: { val: { type: 'scvContractInstance', instance: { executable: { type: 'contractExecutableWasm', wasmHash: { toBytes: () => codeOf(contract) } } } } } } }];
        }
        return text(key) === text(codeKey(contract)) ? [{ key, liveUntilLedgerSeq: code, val: { type: 'contractCode' } }] : [];
      })),
    }),
    simulateTransaction: async (tx: Transaction) => {
      if (tx.operations[0]!.type === 'invokeHostFunction') return { result: { retval: nativeToScVal(holds, { type: 'i128' }) } };
      expect(tx.operations[0]!.type).toBe('restoreFootprint');
      const { v1 } = xdr.TransactionEnvelope.fromXdr(tx.toXDR(), 'base64') as unknown as { v1: { tx: { ext: { sorobanData: xdr.SorobanTransactionData } } } };
      const { ext } = v1.tx;
      woken.push(ext.sorobanData.resources.footprint.readWrite.map(text));
      return { minResourceFee: fee, transactionData: {} };
    },
  };
  return { server: server as never, woken };
}

test('nothing sleeps: nothing to pay, and nobody is asked for a price', async () => {
  const { server, woken } = stellar({ [wallet]: [NOW, 9000], [verifier]: [9000, 9000], [rescue]: [9000, 9000] });
  expect(await sleeping(server, [wallet, verifier, rescue])).toEqual([]);
  expect(await wakingCost(server, Networks.PUBLIC, payer, [])).toBe(0n);
  expect(woken).toEqual([]);
});

test('a sleeping wallet, its code and the passkey checker are found, and the price is for exactly these', async () => {
  const { server, woken } = stellar({ [wallet]: [0, 0], [verifier]: [9000, NOW - 1], [rescue]: [9000, 9000] });
  const asleep = await sleeping(server, [wallet, verifier, rescue]);
  const names = sorted([instanceKey(wallet), codeKey(wallet), codeKey(verifier)].map(text));
  expect(sorted(asleep)).toEqual(names);
  expect(await wakingCost(server, Networks.PUBLIC, payer, asleep)).toBe(40_0000000n);
  expect(woken.map(sorted)).toEqual([names]);
});

test('a price that nobody should pay stops, and so does a new wallet that cannot pay', async () => {
  const { server } = stellar({ [wallet]: [0, 0] }, { fee: '1500000001', holds: 44_9999999n });
  await expect(wakingCost(server, Networks.PUBLIC, payer, [text(instanceKey(wallet))])).rejects.toMatchObject({ code: 'COST_TOO_HIGH' });
  await expect(canPay(server, Networks.PUBLIC, payer, 40_0000000n)).rejects.toMatchObject({ code: 'NEW_WALLET_TOO_POOR', detail: '450000000' });
  await expect(canPay(server, Networks.PUBLIC, payer, 39_9999999n)).resolves.toBeUndefined();
  // Waking up something small costs less than a cent. A wallet with 2 XLM can do that.
  const { server: small } = stellar({}, { holds: 2_0000000n });
  await expect(canPay(small, Networks.PUBLIC, payer, 900_000n)).resolves.toBeUndefined();
  await expect(canPay(small, Networks.PUBLIC, payer, 1_0000000n)).rejects.toMatchObject({ code: 'NEW_WALLET_TOO_POOR' });
});

test('a transaction says itself what it wakes up', () => {
  const token = Asset.native().contractId(Networks.PUBLIC);
  const data = new SorobanDataBuilder().setReadWrite([instanceKey(token), instanceKey(wallet), codeKey(wallet)]).build();
  expect(wakes(data)).toEqual([]);
  const ext = xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: [1, 2] }));
  expect(wakes(new xdr.SorobanTransactionData({ ext, resources: data.resources, resourceFee: 1n }))).toEqual([instanceKey(wallet), codeKey(wallet)].map(text));
});
