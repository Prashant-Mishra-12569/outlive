// The wallet itself: the real Smart Account Kit on Stellar testnet.
import {
  Address, Asset, Contract, Keypair, Networks, Operation, StrKey, TransactionBuilder, nativeToScVal, rpc, xdr,
} from '@stellar/stellar-sdk';
import { IndexedDBStorage, MemoryStorage, SmartAccountKit } from 'smart-account-kit';

const RPC = 'https://soroban-testnet.stellar.org';
const XLM = Asset.native().contractId(Networks.TESTNET);
const START = 100_0000000n;
const server = new rpc.Server(RPC);

// The kit keeps the public half of each wallet in this browser, so a person can log in again later.
let storage = new IndexedDBStorage('tea-caddy');
const known = await storage.getAll().catch(() => { storage = new MemoryStorage(); return []; });
// The kit notes this number when Stellar confirmed the wallet. Its other mark, "deployed", is lost after one login without internet.
const finished = known.filter((c) => c.creationLedger);
export const canLogIn = finished.length > 0;

const kit = new SmartAccountKit({
  rpcUrl: RPC,
  networkPassphrase: Networks.TESTNET,
  accountWasmHash: 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1',
  webauthnVerifierAddress: 'CC7EKIHQP3TN4CARQDND6CEOY2UXLWWC2X5GHTD5NLAT7BG5GPZIOM3F',
  rpName: 'Tea Caddy',
  storage,
  indexerUrl: false,
  horizonUrl: false,
});

/** A throwaway testnet account that pays the network cost. The free money service can be busy, so it gets two tries. */
async function newPayer() {
  const key = Keypair.random();
  await server.fundAddress(key.publicKey()).catch(() => server.fundAddress(key.publicKey()));
  return key;
}
/** Starts now, and is reported only where somebody waits for it. */
const early = (work) => { work.catch(() => {}); return work; };

/** Sends one operation and waits until Stellar says that it is final. */
async function pay(payer, operation) {
  const account = await server.getAccount(payer.publicKey());
  const ready = await server.prepareTransaction(
    new TransactionBuilder(account, { fee: '10000', networkPassphrase: Networks.TESTNET }).addOperation(operation).setTimeout(60).build(),
  );
  ready.sign(payer);
  const sent = await server.sendTransaction(ready);
  if (sent.status !== 'PENDING') throw new Error(`Stellar said ${sent.status}`);
  const done = await server.pollTransaction(sent.hash, { attempts: 30 });
  if (done.status !== 'SUCCESS') throw new Error(`The transaction did not succeed: ${done.status}`);
  return sent.hash;
}

// The kit leaves the network cost to a service of the wallet's owner. Here a throwaway account of this visit does that job.
let payer;
function needPayer() {
  payer ??= newPayer();
  payer.catch(() => { payer = undefined; });
}
let onSending = () => {};
kit.relayer = {
  async send(func, auth) {
    onSending();
    try {
      const hash = await pay(await payer, Operation.invokeHostFunction({
        func: xdr.HostFunction.fromXdr(func, 'base64'),
        auth: auth.map((a) => xdr.SorobanAuthorizationEntry.fromXdr(a, 'base64')),
      }));
      return { success: true, hash };
    } catch (e) { return { success: false, error: e.message }; }
  },
};
const must = (result) => { if (!result.success) throw result.error; return result.hash; };

/** A passkey that has no finished wallet yet. The next try goes on with it and does not make a second one. */
let unfinished;

/**
 * Makes the wallet and puts 100 XLM in it. Two throwaway accounts get their
 * money while the person uses the passkey. Then both steps run at the same time.
 */
export async function makeWallet({ onPasskey, onCreated, onFilled }) {
  needPayer();
  const second = early(newPayer());
  const fill = (address) => early(second.then((from) => pay(from, new Contract(XLM).call('transfer',
    Address.fromString(from.publicKey()).toScVal(), Address.fromString(address).toScVal(), nativeToScVal(START, { type: 'i128' })))));
  const haveKey = () => {
    onPasskey();
    unfinished.filled ??= fill(unfinished.address);
    unfinished.filled.then(onFilled, () => { unfinished.filled = undefined; });
  };

  if (!unfinished) {
    const stop = kit.events.once('credentialCreated', ({ credential }) => {
      unfinished = { id: credential.credentialId, address: credential.contractId };
      haveKey();
    });
    try {
      const made = await kit.createWallet('Tea Caddy', 'Tea Caddy wallet', {
        autoSubmit: true, authenticatorSelection: { residentKey: 'required' },
      });
      unfinished.createTx = must(made.submitResult);
    } finally { stop(); }
  } else {
    haveKey();
    unfinished.createTx ??= must((await kit.credentials.deploy(unfinished.id, { autoSubmit: true })).submitResult);
  }
  onCreated();
  const { address, createTx } = unfinished;
  const fundTx = await unfinished.filled;
  unfinished = undefined;
  return { address, createTx, fundTx };
}

/**
 * Asks for the passkey every time, and the kit checks on Stellar that it opens
 * the wallet. With one wallet in this browser we ask for exactly its passkey.
 */
export async function logIn() {
  const { contractId, credential } = await kit.connectWallet({
    fresh: true, ...(finished.length === 1 && { credentialId: finished[0].credentialId }),
  });
  return { address: contractId, createTx: credential.creationTransactionHash };
}
export const logOut = () => kit.disconnect();

/** Read from Stellar, never guessed. */
export async function balance(address) {
  const { balanceEntry } = await server.getAssetBalance(address, Asset.native(), Networks.TESTNET);
  return BigInt(balanceEntry?.amount ?? 0);
}

export const isAddress = (text) => StrKey.isValidEd25519PublicKey(text) || StrKey.isValidContract(text);
/** An account must exist on testnet before it can receive XLM. */
export const canReceive = (to) => (StrKey.isValidContract(to) ? Promise.resolve(true)
  : server.getAccount(to).then(() => true, (e) => { if (/not found/i.test(e.message)) return false; throw e; }));

/** Sends XLM out of the wallet. The passkey signs this one payment. */
export async function sendXlm(to, amount, sending) {
  needPayer();
  onSending = sending;
  // Every wallet from here has one rule, number 0. Then the kit does not have to look for others.
  try { return must(await kit.transfer(XLM, to, Number(amount), { resolveContextRuleIds: async () => [0] })); } finally { onSending = () => {}; }
}
