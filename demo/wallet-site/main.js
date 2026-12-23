// A sample wallet made with the real Smart Account Kit. Nothing in here knows about Outlive.
import {
  Address, Asset, BASE_FEE, Keypair, Networks, Operation, TransactionBuilder, nativeToScVal, rpc, xdr, Contract,
} from '@stellar/stellar-sdk';
import { SmartAccountKit } from 'smart-account-kit';

const RPC = 'https://soroban-testnet.stellar.org';
const START_XLM = 100n;
const server = new rpc.Server(RPC);
const $ = (id) => document.getElementById(id);
const say = (text) => { $('status').textContent = text; };

const kit = new SmartAccountKit({
  rpcUrl: RPC,
  networkPassphrase: Networks.TESTNET,
  accountWasmHash: 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1',
  webauthnVerifierAddress: 'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F',
  rpName: 'Sample wallet',
  indexerUrl: false,
});

/** Sends one operation from a throwaway testnet account that pays the cost. */
async function send(payer, operation) {
  const account = await server.getAccount(payer.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(operation).setTimeout(60).build();
  const ready = await server.prepareTransaction(tx);
  ready.sign(payer);
  const sent = await server.sendTransaction(ready);
  if (sent.status !== 'PENDING') throw new Error(`Stellar said ${sent.status}`);
  const done = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (done.status !== 'SUCCESS') throw new Error(`The transaction did not succeed: ${done.status}`);
  return sent.hash;
}

$('make').onclick = async () => {
  $('make').disabled = true;
  try {
    say('Use your passkey. Your browser asks for it now.');
    const made = await kit.createWallet('Sample wallet', 'sample', {
      autoSubmit: false, authenticatorSelection: { residentKey: 'required' },
    });
    say('Making your wallet on Stellar testnet…');
    const payer = Keypair.random();
    await server.fundAddress(payer.publicKey());
    const createTx = await send(payer, Operation.invokeHostFunction({
      func: xdr.HostFunction.fromXdr(made.relayerPayload.func, 'base64'),
      auth: made.relayerPayload.auth.map((a) => xdr.SorobanAuthorizationEntry.fromXdr(a, 'base64')),
    }));
    say('Putting 100 XLM of test money in it…');
    const token = Asset.native().contractId(Networks.TESTNET);
    const fundTx = await send(payer, new Contract(token).call('transfer',
      Address.fromString(payer.publicKey()).toScVal(),
      Address.fromString(made.contractId).toScVal(),
      nativeToScVal(START_XLM * 10_000_000n, { type: 'i128' })));
    $('balance').textContent = `${START_XLM} XLM`;
    $('address').textContent = made.contractId;
    Object.assign($('wallet').dataset, { createTx, fundTx });
    $('wallet').hidden = false;
    say('Your wallet is ready.');
  } catch (e) {
    say(`That did not work: ${e.message}`);
    $('make').disabled = false;
  }
};
