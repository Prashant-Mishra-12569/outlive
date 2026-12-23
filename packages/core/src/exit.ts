import { Address, nativeToScVal, xdr, type Account, type rpc } from '@stellar/stellar-sdk';
import { Stop } from './errors.js';

export interface Move { token: string; amount: bigint }
export const symbol = (s: string) => xdr.ScVal.scvSymbol(s);
export const i128 = (n: bigint) => nativeToScVal(n, { type: 'i128' });
export const address = (a: string) => Address.fromString(a).toScVal();
/** Stellar reads a struct as a map with its field names in alphabetical order. */
export const struct = (fields: Record<string, xdr.ScVal>) =>
  xdr.ScVal.scvMap(Object.keys(fields).sort().map((k) => new xdr.ScMapEntry({ key: symbol(k), val: fields[k]! })));

/** For apps the payout can move a little, so accept half a percent less. */
export function minimumsFromTrial(received: readonly Move[]): Move[] {
  return received.map(({ token, amount }) => {
    if (amount < 1n) throw new Stop('BAD_PLAN', 'The trial paid out nothing.');
    const min = (amount * 995n) / 1000n;
    return { token, amount: min < 1n ? 1n : min };
  });
}

export function call(contract: string, name: string, args: xdr.ScVal[]): xdr.InvokeContractArgs {
  return new xdr.InvokeContractArgs({
    contractAddress: Address.fromString(contract).toScAddress(), functionName: name, args,
  });
}

export function invocation(args: xdr.InvokeContractArgs, subInvocations: xdr.SorobanAuthorizedInvocation[] = []) {
  return new xdr.SorobanAuthorizedInvocation({
    function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(args), subInvocations,
  });
}

interface Step { contract: string; name: string; args: xdr.ScVal[] }
/**
 * The arguments of our older exit contract, for the sample app on testnet only. Every step is required, and every token
 * has a least amount.
 */
export function exitArgs(from: string, to: string, steps: readonly Step[], least: readonly Move[], deadline: bigint): xdr.ScVal[] {
  return [
    address(from),
    address(to),
    xdr.ScVal.scvVec(steps.map((s) => struct({
      contract: address(s.contract),
      function: symbol(s.name),
      args: xdr.ScVal.scvVec(s.args),
      required: xdr.ScVal.scvBool(true),
    }))),
    xdr.ScVal.scvVec(least.map((m) => struct({ token: address(m.token), min: i128(m.amount) }))),
    nativeToScVal(deadline, { type: 'u64' }),
  ];
}

export async function newWalletAccount(server: Pick<rpc.Server, 'getAccount'>, to: string): Promise<Account> {
  try {
    return await server.getAccount(to);
  } catch (e) {
    if (e instanceof Error && /not found/i.test(e.message)) {
      throw new Stop('NEW_WALLET_MISSING', 'The new wallet needs a few XLM before it can receive money.');
    }
    throw e;
  }
}

