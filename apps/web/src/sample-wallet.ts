import {
  Address, Contract, Keypair, Operation, TransactionBuilder, nativeToScVal, xdr,
} from '@stellar/stellar-sdk';
import { KNOWN_TOKENS, balanceOf, connect, send } from '@outlive/core';
import { NETWORK } from '@outlive/ui';
import { MemoryStorage, SmartAccountKit } from 'smart-account-kit';

/** The wallet code and the passkey checker that the wallet kit's own testnet demo uses. */
const WALLET_CODE = 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1';
const PASSKEY_CHECKER = 'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F';
const START = 100_0000000n;
const XLM = KNOWN_TOKENS[NETWORK.passphrase]!.find((t) => t.code === 'XLM')!;

export interface SampleWallet { address: string; holds: bigint }

/**
 * Makes a real passkey wallet on testnet, the way a wallet website does it: with
 * the public Smart Account Kit. Nothing about it is kept, not even in this browser.
 */
export async function makeSampleWallet(onPasskey: () => void): Promise<SampleWallet> {
  const kit = new SmartAccountKit({
    rpcUrl: NETWORK.rpc[0]!, networkPassphrase: NETWORK.passphrase, indexerUrl: false,
    accountWasmHash: WALLET_CODE, webauthnVerifierAddress: PASSKEY_CHECKER,
    rpName: 'Outlive test wallet', storage: new MemoryStorage(),
  });
  // Two throwaway accounts pay, so that both steps can run at the same time. They fill up while the person uses the passkey.
  const payers = Promise.all([payer(), payer()]);
  payers.catch(() => undefined);
  // The time is in the name. A person who tries twice can then tell the passkeys apart.
  const time = new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const made = await kit.createWallet('Outlive test wallet', `Test wallet, ${time}`, {
    autoSubmit: false, authenticatorSelection: { residentKey: 'required' },
  });
  onPasskey();
  const [first, second] = await payers;
  await Promise.all([
    pay(first, Operation.invokeHostFunction({
      func: xdr.HostFunction.fromXdr(made.relayerPayload!.func, 'base64'),
      auth: made.relayerPayload!.auth.map((a) => xdr.SorobanAuthorizationEntry.fromXdr(a, 'base64')),
    })),
    pay(second, new Contract(XLM.contract).call('transfer',
      Address.fromString(second.publicKey()).toScVal(), Address.fromString(made.contractId).toScVal(), nativeToScVal(START, { type: 'i128' }))),
  ]);
  const holds = await balanceOf(await connect(NETWORK.rpc), NETWORK.passphrase, XLM.contract, made.contractId);
  return { address: made.contractId, holds: holds ?? 0n };
}

async function payer(): Promise<Keypair> {
  const key = Keypair.random();
  await (await connect(NETWORK.rpc)).fundAddress(key.publicKey());
  return key;
}

async function pay(key: Keypair, operation: xdr.Operation): Promise<void> {
  const server = await connect(NETWORK.rpc);
  const transaction = await server.prepareTransaction(
    new TransactionBuilder(await server.getAccount(key.publicKey()), { fee: '10000', networkPassphrase: NETWORK.passphrase })
      .addOperation(operation).setTimeout(120).build(),
  );
  transaction.sign(key);
  await send(server, transaction);
}
