import {
  Account, Contract, TransactionBuilder, rpc, scValToNative, type xdr,
} from '@stellar/stellar-sdk';
import { Stop } from './errors.js';

/** Any valid address will do for reading: nothing is signed, sent or paid. */
const READER = 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF';

/** The first connection that answers. Public connections do fail sometimes. */
export async function connect(urls: readonly string[]): Promise<rpc.Server> {
  for (const url of urls) {
    const server = new rpc.Server(url);
    try {
      if ((await server.getHealth()).status === 'healthy') return server;
    } catch { /* try the next one */ }
  }
  throw new Stop('NO_CONNECTION', 'No Stellar connection answered. Check your internet and try again.');
}

/**
 * Reads from a contract. Returns undefined when the contract itself says no.
 * A broken connection still throws, so it is never mistaken for an answer.
 */
export async function view(
  server: Pick<rpc.Server, 'simulateTransaction'>,
  networkPassphrase: string,
  contract: string,
  method: string,
  ...args: xdr.ScVal[]
): Promise<unknown> {
  const tx = new TransactionBuilder(new Account(READER, '0'), { fee: '100', networkPassphrase })
    .addOperation(new Contract(contract).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim) || !sim.result) return undefined;
  return scValToNative(sim.result.retval) as unknown;
}
