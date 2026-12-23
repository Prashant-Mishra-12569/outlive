// Attacks on a rescue. Each one is really sent to testnet, and counts only when
// the network's own log gives the right reason for the refusal.
import {
  Address, Operation, SorobanDataBuilder, TransactionBuilder, authorizeEntry, rpc, scValToNative, xdr,
} from '@stellar/stellar-sdk';
import { approvedCalls } from '@outlive/core';
import { addReader, passkeyFrom } from './browser.mjs';
import { must } from './start.mjs';

// The first means: the wallet ran its own check and refused the passkey. The
// second: this is not the call that was approved.
export const WRONG_KEY = { asked: true, says: /failed account authentication/i, plain: 'the wallet checked the passkey and said no' };
export const OTHER_CALL = { asked: false, says: /Unauthorized function call for address/, plain: 'this is not the rescue that was approved' };

/** A different person with a different passkey for the same site name. */
export async function strangersPasskey(context, page) {
  await addReader(context, page);
  const made = await page.evaluate(async () => {
    const c = await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { id: 'localhost', name: 'Sample' },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'stranger', displayName: 'stranger' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      },
    });
    const key = await crypto.subtle.importKey('spki', c.response.getPublicKey(), { name: 'ECDSA', namedCurve: 'P-256' }, true, []);
    return { credentialId: [...new Uint8Array(c.rawId)], publicKey: [...new Uint8Array(await crypto.subtle.exportKey('raw', key))] };
  });
  return {
    key: { credentialId: new Uint8Array(made.credentialId), publicKey: new Uint8Array(made.publicKey) },
    ask: passkeyFrom(page, 'localhost'),
  };
}

/** What a good rescue may read and write. An attack gets the same, so that this can never be what stops it. */
export const roomOf = (transaction) => new SorobanDataBuilder(transaction.toEnvelope().v1.tx.ext.sorobanData.toXdr('base64'));

const nonceKey = (address, nonce) => xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({
  contract: Address.fromString(address).toScAddress(),
  key: xdr.ScVal.scvLedgerKeyNonce(new xdr.ScNonceKey({ nonce })),
  durability: xdr.ContractDataDurability.temporary,
}));

/**
 * Stellar's trial run would already stop these. To be sure that the network
 * itself refuses too, we skip that advice and send the transaction anyway.
 *
 * The new wallet must approve every rescue as well. When it is not the sender,
 * give its key as `newWallet`, so that only the old wallet's approval is wrong.
 */
export async function attack(server, { name, approval, plan, sender, newWallet, expected, room }) {
  const { networkPassphrase } = plan;
  const entry = xdr.SorobanAuthorizationEntry.fromXdr(approval, 'base64');
  const root = xdr.SorobanAuthorizedInvocation.fromXdr(approvedCalls(plan).toXdr('base64'), 'base64').function;
  const func = xdr.HostFunction.hostFunctionTypeInvokeContract(root.contractFn);
  const rootInvocation = new xdr.SorobanAuthorizedInvocation({ function: root, subInvocations: [] });
  const extraNonces = [nonceKey(plan.from, entry.credentials.address.nonce)];
  let byNewWallet = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(), rootInvocation,
  });
  if (newWallet) {
    const nonce = new DataView(crypto.getRandomValues(new Uint8Array(8)).buffer).getBigInt64(0);
    const until = (await server.getLatestLedger()).sequence + 60;
    byNewWallet = await authorizeEntry(new xdr.SorobanAuthorizationEntry({
      credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({
        address: Address.fromString(plan.to).toScAddress(), nonce, signatureExpirationLedger: until, signature: xdr.ScVal.scvVoid(),
      })),
      rootInvocation,
    }), newWallet, until, networkPassphrase);
    extraNonces.push(nonceKey(plan.to, nonce));
  }
  const build = async (auth) => new TransactionBuilder(await server.getAccount(sender.publicKey()), { fee: '100', networkPassphrase })
    .addOperation(Operation.invokeHostFunction({ func, auth })).setTimeout(60);

  const advice = await server.simulateTransaction((await build([entry, byNewWallet])).build());
  must(rpc.Api.isSimulationError(advice), `${name}: the trial run did not refuse it`);

  // Give it everything a good rescue may read and write, and plenty of fee, so
  // that only the approval can stop it.
  const guess = await server.simulateTransaction((await build([])).build());
  must(!rpc.Api.isSimulationError(guess), `${name}: could not prepare the attack: ${guess.error}`);
  const data = guess.transactionData;
  const reads = [...data.getReadOnly(), ...room.getReadOnly()];
  const writes = [...data.getReadWrite(), ...room.getReadWrite(), ...extraNonces];
  const unique = (keys) => [...new Map(keys.map((k) => [k.toXdr('base64'), k])).values()];
  const writeSet = new Set(writes.map((k) => k.toXdr('base64')));
  const soroban = new SorobanDataBuilder(data.build())
    .setReadOnly(unique(reads).filter((k) => !writeSet.has(k.toXdr('base64')))).setReadWrite(unique(writes))
    .setResources(60_000_000, 100_000, 20_000).setResourceFee(20_000_000n).build();
  const tx = (await build([entry, byNewWallet])).setSorobanData(soroban).build();
  tx.sign(sender);
  const sent = await server.sendTransaction(tx);
  must(['PENDING', 'DUPLICATE'].includes(sent.status), `${name}: not accepted for sending: ${sent.status} ${sent.errorResult?.toXdr('base64') ?? ''}`);
  const result = await server.pollTransaction(sent.hash, { attempts: 30 });
  must(result.status === 'FAILED', `${name}: expected a failure, got ${result.status}`);
  const log = readLog(result);
  const asked = log.some((l) => l.includes('fn_call') && l.includes('__check_auth'));
  const reason = log.find((l) => expected.says.test(l));
  must(reason && asked === expected.asked, `${name}: refused for another reason:\n${log.join('\n')}`);
  return { name, tx: sent.hash, result: 'refused by the network', reason, inPlainWords: expected.plain };
}

/** The network's own log of a transaction, one line per event. */
function readLog(result) {
  const plain = (v) => JSON.stringify(scValToNative(v), (_, x) => (typeof x === 'bigint' ? String(x) : x instanceof Uint8Array ? 'bytes' : x));
  return (result.diagnosticEventsXdr ?? []).map((e) => {
    const { topics, data } = e.event.body.v0;
    return `${topics.map(plain).join(' ')} ${plain(data)}`;
  }).filter((l) => !l.includes('core_metrics'));
}
