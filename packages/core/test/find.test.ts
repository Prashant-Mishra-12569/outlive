import { KNOWN_AUTH_DIGEST_SCHEMES } from 'smart-account-kit';
import { Networks } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { candidateWallets, findWallet } from '../src/index.js';
import { instanceKey } from '../src/find.js';

const id = new Uint8Array(16).fill(5), [first, second] = candidateWallets(id, Networks.TESTNET);
const known = Buffer.from(Object.keys(KNOWN_AUTH_DIGEST_SCHEMES)[0]!, 'hex'), strange = Buffer.alloc(32, 9);
/** A Stellar on which these addresses run this code. */
const stellar = (runs: [address: string, code: Uint8Array][]) => ({
  getLedgerEntries: async () => ({
    latestLedger: 1,
    entries: runs.map(([address, code]) => ({
      key: instanceKey(address),
      val: { type: 'contractData', contractData: { val: { type: 'scvContractInstance', instance: { executable: { type: 'contractExecutableWasm', wasmHash: { toBytes: () => new Uint8Array(code) } } } } } },
    })),
  }),
}) as never;

test('a strange contract at the first address does not hide a real wallet at the second one', async () => {
  expect(await findWallet(stellar([[first!.address, strange], [second!.address, known]]), id, Networks.TESTNET)).toEqual(second);
  expect(await findWallet(stellar([[first!.address, known], [second!.address, known]]), id, Networks.TESTNET)).toEqual(first);
  // With nothing better, it is the first one. The next step then says that we do not know its type.
  expect(await findWallet(stellar([[second!.address, strange]]), id, Networks.TESTNET)).toEqual(second);
  await expect(findWallet(stellar([]), id, Networks.TESTNET)).rejects.toMatchObject({ code: 'NO_WALLET' });
});
