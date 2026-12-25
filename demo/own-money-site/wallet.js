// One passkey wallet for our own test, made with the real Smart Account Kit. The person's own wallet app signs and
// pays for everything. This page has no key and asks for none.
import { getAddress, getNetwork, isConnected, requestAccess, signTransaction } from '@stellar/freighter-api';
import { Address, Asset, Contract, Networks, Operation, TransactionBuilder, nativeToScVal, xdr } from '@stellar/stellar-sdk';
import { balanceOf, checkOwner, connect, findWallet, highestCost, passkeyOf, readSigned, readWallet, send } from '@outlive/core';
import { IndexedDBStorage, SmartAccountKit } from 'smart-account-kit';

/** Chosen when the site is built. Nothing on the page can change it. */
export const REAL = __REAL__;
const RPC = __RPC__, networkPassphrase = REAL ? Networks.PUBLIC : Networks.TESTNET, XLM = Asset.native().contractId(networkPassphrase);
/** All the money that this wallet ever gets. */
export const START = 5_0000000n;
/** Making it costs about 0.2 XLM. A connection that asks for more than this is broken, or not honest. */
const MOST_COST = 1_0000000n;
const APP = 'Varial (formerly Freighter)', NETWORK_NAME = REAL ? 'Main Net' : 'Test Net';

const storage = new IndexedDBStorage('tea-caddy-own-money');
let kit;
let found;
/** One connection to Stellar. When none answers, the next press looks for one again. */
const server = () => (found ??= connect(RPC).catch((e) => { found = undefined; throw e; }));

async function rightNetwork() {
  const now = await getNetwork();
  if (now.error || !now.networkPassphrase) throw new Error(`${APP} did not say which network it uses. Open it, unlock it, and try again.`);
  if (now.networkPassphrase !== networkPassphrase) throw new Error(`${APP} is on another network. Change it to “${NETWORK_NAME}”, then try again.`);
}
let payer;
export async function connectPayer() {
  if (!(await isConnected()).isConnected) throw new Error(`We cannot find ${APP} in this browser.`);
  const { address, error } = await requestAccess();
  if (error || !address) throw new Error(`${APP} did not share an address.`);
  await rightNetwork();
  payer = address;
  return address;
}

/**
 * Shows what it costs, asks the person, lets the wallet app sign exactly this, and waits until it is final. `remember`
 * gets the link before we send, so that it is not lost when the line breaks.
 */
async function pay(operation, what, to, ask, remember, account) {
  const line = await server();
  const ready = await line.prepareTransaction(new TransactionBuilder(account ?? await line.getAccount(payer), { fee: '10000', networkPassphrase }).addOperation(operation).setTimeout(300).build());
  const cost = highestCost(ready);
  if (cost > MOST_COST) throw new Error('The network cost is far too high, so we stopped. Nothing moved.');
  if (!await ask({ what, to, cost })) throw new Error('You stopped it. Nothing moved.');
  await rightNetwork();
  const { address: shown } = await getAddress();
  if (!shown) throw new Error(`${APP} did not say which account is open. Open it, unlock it, and try again.`);
  if (shown !== payer) throw new Error(`${APP} shows another account now. Load this page again.`);
  const signed = await signTransaction(ready.toXDR(), { networkPassphrase, address: payer });
  if (signed.error || !signed.signedTxXdr) throw new Error(`${APP} did not sign. Nothing moved.`);
  const mine = readSigned(ready, signed.signedTxXdr, networkPassphrase);
  remember(Array.from(mine.hash(), (b) => b.toString(16).padStart(2, '0')).join(''));
  return (await send(line, mine)).hash;
}

/** The kit leaves the cost of making a wallet to the wallet's owner. Here the person's own wallet app pays it. */
async function theKit(ask) {
  kit ??= new SmartAccountKit({
    rpcUrl: (await server()).serverURL.toString(), networkPassphrase, storage, rpName: 'Tea Caddy, our own test',
    accountWasmHash: 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1', webauthnVerifierAddress: __CHECKER__,
    indexerUrl: false, horizonUrl: false,
  });
  kit.relayer = {
    async send(func, auth) {
      try {
        const hash = await pay(Operation.invokeHostFunction({ func: xdr.HostFunction.fromXdr(func, 'base64'), auth: auth.map((a) => xdr.SorobanAuthorizationEntry.fromXdr(a, 'base64')) }), 'Make the passkey wallet', made?.address, ask, (createTry) => keep({ createTry }));
        return { success: true, hash };
      } catch (e) { return { success: false, error: e.message }; }
    },
  };
  return kit;
}
const must = (result) => { if (!result.success) throw result.error; return result.hash; };

/** The one wallet of this page. It is public, and a reload must not make a second one. */
const KEPT = 'own-money-wallet';
export let made;
/** Another tab of this page may have made the wallet in the meantime. */
const look = () => { made = JSON.parse(localStorage.getItem(KEPT) ?? 'null') ?? undefined; };
look();
const keep = (more) => { made = { ...made, ...more }; localStorage.setItem(KEPT, JSON.stringify(made)); };

export async function makeWallet({ ask, onPasskey }) {
  look();
  const k = await theKit(ask);
  if (made?.createTx) return;
  if (made) {
    // The passkey is there, and the wallet did not get finished. Go on with the same one.
    onPasskey();
    const there = await (await server()).getContractWasmByContractId(made.address).then(() => true, () => false);
    keep({ createTx: there ? made.createTry ?? 'unknown' : must((await k.credentials.deploy(made.id, { autoSubmit: true })).submitResult) });
    return;
  }
  const stop = k.events.once('credentialCreated', ({ credential }) => { keep({ id: credential.credentialId, address: credential.contractId }); onPasskey(); });
  try {
    const { submitResult } = await k.createWallet('Tea Caddy, our own test', 'Our own test wallet', { autoSubmit: true, authenticatorSelection: { residentKey: 'required' } });
    keep({ createTx: must(submitResult) });
  } finally { stop(); }
}

/** What it holds, read from Stellar. */
export async function balance() {
  const holds = await balanceOf(await server(), networkPassphrase, XLM, made.address);
  if (holds === undefined) throw new Error('We could not read how much is in the passkey wallet.');
  return holds;
}

/**
 * Before any money goes in: can Outlive open this wallet with this passkey? These are the same steps as in a rescue. The
 * passkey alone must lead to this address, and the wallet must know its key.
 */
async function prove() {
  if (made.proved) return;
  const line = await server(), challenge = crypto.getRandomValues(new Uint8Array(32));
  const passkey = await passkeyOf(location.hostname)(challenge);
  if ((await findWallet(line, passkey.id, networkPassphrase)).address !== made.address) throw new Error('That passkey opens another wallet. Try again, and choose the newest one with the name “Our own test wallet”.');
  await checkOwner(await readWallet(line, networkPassphrase, made.address, passkey.id), passkey, challenge);
  keep({ proved: true });
}
/** Only what is missing up to the limit. So pressing twice does not put more in it. */
export async function fillWallet({ ask, onProved }) {
  look();
  await prove();
  onProved();
  // First the number of the paying account, then the balance. If an older payment arrives in between, Stellar refuses this one.
  const account = await (await server()).getAccount(payer), missing = START - await balance();
  if (missing <= 0n) return;
  keep({ fundTx: await pay(new Contract(XLM).call('transfer', Address.fromString(payer).toScVal(), Address.fromString(made.address).toScVal(), nativeToScVal(missing, { type: 'i128' })),
    `Put ${Number(missing) / 1e7} XLM in the passkey wallet`, made.address, ask, (fundTry) => keep({ fundTry }), account) });
  // A connection can be some seconds behind and still say 0. Then the page would offer to pay once more.
  for (let i = 0; i < 15 && await balance() < START; i++) await new Promise((ok) => { setTimeout(ok, 1500); });
}
