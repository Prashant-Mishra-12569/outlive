import { Account, Asset, Operation, SorobanDataBuilder, TransactionBuilder, rpc, xdr } from '@stellar/stellar-sdk';
import { Stop } from './errors.js';
import { codeOf, instanceKey } from './find.js';
import { balanceOf } from './tokens.js';

// Stellar puts everything to sleep that nobody uses for some months, also the code of a wallet. A rescue
// wakes it up. Whoever sends the rescue then pays for the next months, and on mainnet that can cost far
// more than the rescue itself. So we look for it before the passkey, and say the price.

/** The most we saw on mainnet is 91 XLM, in December 2026. Far more than that is not honest. */
const MOST = 150_0000000n;
/** The new wallet also needs the network cost, and what Stellar keeps in every account. */
const SPARE = 5_0000000n;
const SMALL = 1_0000000n;

type Server = Pick<rpc.Server, 'getLedgerEntries' | 'simulateTransaction'>;

/** What sleeps of these contracts, as text: the contract itself, its code, or `more` entries that belong to it. */
export async function sleeping(server: Pick<Server, 'getLedgerEntries'>, contracts: readonly string[], more: readonly xdr.LedgerKey[] = []): Promise<string[]> {
  const { entries: found, latestLedger } = await server.getLedgerEntries(...contracts.map(instanceKey), ...more);
  const codes = new Map<string, xdr.LedgerKey>();
  for (const entry of found) {
    const hash = codeOf(entry);
    if (!hash) continue;
    const key = xdr.LedgerKey.contractCode(new xdr.LedgerKeyContractCode({ hash }));
    codes.set(key.toXdr('base64'), key);
  }
  const { entries: code } = codes.size ? await server.getLedgerEntries(...codes.values()) : { entries: [] };
  // For something that already lies in the archive, Stellar says ledger 0.
  return [...found, ...code].filter((e) => e.liveUntilLedgerSeq !== undefined && e.liveUntilLedgerSeq < latestLedger).map((e) => e.key.toXdr('base64'));
}

/** What a transaction would wake up, by its own list. */
export function wakes(data: xdr.SorobanTransactionData): string[] {
  if (data.ext.type !== 'resourceExt') return [];
  return data.ext.resourceExt.archivedSorobanEntries.map((i) => data.resources.footprint.readWrite[i]!.toXdr('base64'));
}

/** What it costs to wake these up. Nothing is sent. */
export async function wakingCost(server: Pick<Server, 'simulateTransaction'>, networkPassphrase: string, payer: string, asleep: readonly string[]): Promise<bigint> {
  if (!asleep.length) return 0n;
  const sim = await server.simulateTransaction(new TransactionBuilder(new Account(payer, '0'), { fee: '100', networkPassphrase })
    .addOperation(Operation.restoreFootprint({}))
    .setSorobanData(new SorobanDataBuilder().setReadWrite(asleep.map((key) => xdr.LedgerKey.fromXdr(key, 'base64'))).build())
    .setTimeout(30).build());
  if (rpc.Api.isSimulationError(sim)) throw new Stop('TRIAL_FAILED', 'The old wallet sleeps, and we could not wake it up. Nothing moved.', sim.error);
  const price = BigInt(sim.minResourceFee);
  if (price > MOST) throw new Stop('COST_TOO_HIGH', 'The network cost is far too high, so we stopped. Nothing moved.', `${price} stroops to wake it up`);
  return price;
}

/** The new wallet pays before it receives anything, so it must hold the price already. A small price needs no look. */
export async function canPay(server: Pick<Server, 'simulateTransaction'>, networkPassphrase: string, payer: string, price: bigint): Promise<void> {
  if (price < SMALL) return;
  const has = await balanceOf(server, networkPassphrase, Asset.native().contractId(networkPassphrase), payer) ?? 0n;
  if (has < price + SPARE) throw new Stop('NEW_WALLET_TOO_POOR', 'The new wallet cannot pay for waking up the old one.', String(price + SPARE));
}
