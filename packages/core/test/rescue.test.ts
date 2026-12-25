import { Address, Asset, Keypair, Networks, SorobanDataBuilder, StrKey, hash, nativeToScVal, scValToNative, xdr, type Transaction } from '@stellar/stellar-sdk';
import { computeEntryAuthDigest } from 'smart-account-kit';
import { describe, expect, test } from 'vitest';
import {
  KNOWN_TOKENS, Stop, approvedCalls, minimumsFromTrial, planRescue, readSignedRescue, signRescue, stellarTime, tryRescue,
  type SmartAccount, type StopCode,
} from '../src/index.js';
import { instanceKey } from '../src/find.js';
import { usableSigner } from '../src/wallet.js';
import { memoryPasskey } from './fake-passkey.js';

const networkPassphrase = Networks.TESTNET;
const contract = (name: string) => StrKey.encodeContract(hash(new TextEncoder().encode(name)));
const [rescueContract, from, verifier, usdc] = ['rescue', 'old wallet', 'verifier', 'usdc'].map(contract) as [string, string, string, string];
const xlm = Asset.native().contractId(networkPassphrase);
const to = Keypair.random().publicKey();
const now = 1_800_000_000;
const old: SmartAccount = { kind: 'smart-account-kit', address: from, codeHash: 'x', scheme: 'preimage-v1', ruleId: 0, verifier, publicKey: new Uint8Array(65), credentialId: new Uint8Array(16) };
const plan = (moves = [{ token: xlm, amount: 100n }, { token: usdc, amount: 7n }]) =>
  planRescue({ networkPassphrase, rescueContract, from, to, moves }, now);
const server = { getLatestLedger: async () => ({ sequence: 1000 }) } as unknown as Parameters<typeof signRescue>[0];
const stops = (code: StopCode) => expect.objectContaining({ name: 'Stop', code });
const args = (p = plan()) => {
  const fn = approvedCalls(p).function;
  if (fn.type !== 'sorobanAuthorizedFunctionTypeContractFn') throw new Error('not a call');
  return fn.contractFn.args.map((a) => scValToNative(a) as unknown);
};

describe('the plan', () => {
  test('a plain move holds the wallets, the tokens in full and a deadline, and nothing else', () => {
    expect(args()).toEqual([
      from, to, [{ token: xlm, amount: 100n }, { token: usdc, amount: 7n }], 1_800_000_300n,
    ]);
    const { function: fn, subInvocations } = approvedCalls(plan());
    if (fn.type !== 'sorobanAuthorizedFunctionTypeContractFn') throw new Error('not a call');
    expect(String(fn.contractFn.functionName)).toBe('rescue');
    expect(subInvocations).toHaveLength(2);
  });

  test('for apps the minimum is the trial result minus 0.5 percent, rounded down', () => {
    expect(minimumsFromTrial([{ token: usdc, amount: 1_002_000_000n }, { token: xlm, amount: 199n }]))
      .toEqual([{ token: usdc, amount: 996_990_000n }, { token: xlm, amount: 198n }]);
  });

  test('the minimum is never zero, and a trial that pays nothing stops', () => {
    expect(minimumsFromTrial([{ token: xlm, amount: 1n }])[0]!.amount).toBe(1n);
    expect(() => minimumsFromTrial([{ token: xlm, amount: 0n }])).toThrow(stops('BAD_PLAN'));
  });

  test('bad plans are refused', () => {
    const one = { token: xlm, amount: 1n };
    for (const moves of [
      [], [one, one], [{ token: xlm, amount: 0n }], [{ token: xlm, amount: -1n }], [{ token: 'nonsense', amount: 1n }],
      Array.from({ length: 9 }, (_, i) => ({ token: contract(`t${i}`), amount: 1n })),
    ]) expect(() => plan(moves)).toThrow(stops('BAD_PLAN'));
    for (const change of [{ to: from }, { to: 'nonsense' }, { from: to }, { rescueContract: to }, { from: rescueContract }]) {
      expect(() => planRescue({ networkPassphrase, rescueContract, from, to, moves: [one], ...change }, now)).toThrow(stops('BAD_PLAN'));
    }
  });

  test('known token addresses are the official ones', () => {
    const at = (network: string, code: string) => KNOWN_TOKENS[network]!.find((t) => t.code === code)!.contract;
    expect(at(Networks.TESTNET, 'XLM')).toBe('CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC');
    expect(at(Networks.TESTNET, 'USDC')).toBe('CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA');
    expect(at(Networks.PUBLIC, 'USDC')).toBe('CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75');
  });
});

describe('the passkey approval', () => {
  const walletOf = (p: ReturnType<typeof memoryPasskey>, scheme: SmartAccount['scheme'] = 'preimage-v1'): SmartAccount => ({
    kind: 'smart-account-kit',
    address: from, codeHash: '', scheme, ruleId: 0, verifier, publicKey: p.publicKey, credentialId: p.credentialId,
  });

  test.each(['preimage-v1', 'legacy-concat'] as const)('the question is the digest of this exact rescue: %s', async (scheme) => {
    const passkey = memoryPasskey();
    const signed = await signRescue(server, plan(), walletOf(passkey, scheme), passkey.ask);
    const { authDigest } = computeEntryAuthDigest(networkPassphrase, signed, 1060, [0, 0, 0], scheme);
    expect(passkey.asked).toHaveLength(1);
    expect(Buffer.from(passkey.asked[0]!)).toEqual(Buffer.from(authDigest));
    const { entry } = readSignedRescue(signed, { networkPassphrase, rescueContract, to });
    if (entry.credentials.type !== 'sorobanCredentialsAddress') throw new Error('wrong type');
    expect(entry.credentials.address.signatureExpirationLedger).toBe(1060);
    const payload = scValToNative(entry.credentials.address.signature) as { context_rule_ids: number[] };
    expect(payload.context_rule_ids).toEqual([0, 0, 0]);
  });

  test('another passkey is refused before anything is sent', async () => {
    const [mine, other] = [memoryPasskey(), memoryPasskey()];
    await expect(signRescue(server, plan(), walletOf(mine), other.ask)).rejects.toEqual(stops('WRONG_PASSKEY'));
    // Even when it claims to be the right one.
    const liar = async (c: Uint8Array, id: Uint8Array) => ({ ...await other.ask(c, id), id: mine.credentialId });
    await expect(signRescue(server, plan(), walletOf(mine), liar)).rejects.toEqual(stops('WRONG_PASSKEY'));
  });

  test('an answer to another question is refused', async () => {
    const passkey = memoryPasskey();
    const replay = (_: Uint8Array, id: Uint8Array) => passkey.ask(new Uint8Array(32), id);
    await expect(signRescue(server, plan(), walletOf(passkey), replay)).rejects.toEqual(stops('WRONG_PASSKEY'));
  });

  test('the website refuses an approval that was changed or is for someone else', async () => {
    const passkey = memoryPasskey();
    const signed = await signRescue(server, plan(), walletOf(passkey), passkey.ask);
    const expected = { networkPassphrase, rescueContract, to };
    expect(readSignedRescue(signed, expected).plan).toEqual(plan());
    for (const wrong of [{ to: Keypair.random().publicKey() }, { rescueContract: contract('fake contract') }]) {
      expect(() => readSignedRescue(signed, { ...expected, ...wrong })).toThrow(stops('BAD_APPROVAL'));
    }
    expect(() => readSignedRescue('garbage', expected)).toThrow(stops('BAD_APPROVAL'));

    // The same calls, but approved in the name of another wallet.
    const { credentials, rootInvocation } = xdr.SorobanAuthorizationEntry.fromXdr(signed, 'base64');
    if (credentials.type !== 'sorobanCredentialsAddress') throw new Error('wrong type');
    const { nonce, signatureExpirationLedger, signature } = credentials.address;
    const byAnother = new xdr.SorobanAuthorizationEntry({
      rootInvocation, credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({
        address: Address.fromString(contract('another wallet')).toScAddress(), nonce, signatureExpirationLedger, signature,
      })),
    });
    expect(() => readSignedRescue(byAnother.toXdr('base64'), expected)).toThrow(stops('BAD_APPROVAL'));

    // One more hidden call next to the promised ones.
    const entry = xdr.SorobanAuthorizationEntry.fromXdr(signed, 'base64');
    const extra = approvedCalls(plan([{ token: contract('hidden'), amount: 5n }])).subInvocations[0]!;
    const sneaky = new xdr.SorobanAuthorizationEntry({
      credentials: entry.credentials,
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: entry.rootInvocation.function, subInvocations: [...entry.rootInvocation.subInvocations, extra],
      }),
    });
    expect(() => readSignedRescue(sneaky.toXdr('base64'), expected)).toThrow(stops('BAD_APPROVAL'));
  });
});

describe('the trial', () => {
  const trialServer = (rootInvocation: xdr.SorobanAuthorizedInvocation, needs = new SorobanDataBuilder()) => ({
    getAccount: async (id: string) => new (await import('@stellar/stellar-sdk')).Account(id, '1'),
    getLedgerEntries: async () => ({ entries: [], latestLedger: 1000 }),
    simulateTransaction: async () => ({
      transactionData: needs, minResourceFee: '30000000', latestLedger: 1000,
      result: {
        retval: xdr.ScVal.scvVec([]),
        auth: [{ credentials: { type: 'sorobanCredentialsAddress' }, rootInvocation }],
      },
    }),
  }) as unknown as Parameters<typeof tryRescue>[0];
  const small = plan([{ token: xlm, amount: 100n }]);

  test('a balance or a token that sleeps is part of the price, also when the wallet is awake', async () => {
    const [ledger] = [instanceKey(usdc)], { resources } = new SorobanDataBuilder().setReadWrite([ledger]).build();
    const ext = xdr.SorobanTransactionDataExt.resourceExt(new xdr.SorobanResourcesExtV0({ archivedSorobanEntries: [0] }));
    const needs = new SorobanDataBuilder(new xdr.SorobanTransactionData({ ext, resources, resourceFee: 1n }));
    const server = trialServer(approvedCalls(small), needs), trial = server.simulateTransaction;
    server.simulateTransaction = (async (tx: Transaction) => {
      const [op] = tx.operations;
      const reads = op!.type === 'invokeHostFunction' && op.func.type === 'hostFunctionTypeInvokeContract' && op.func.invokeContract.functionName.toString() === 'balance';
      return reads ? { result: { retval: nativeToScVal(100_0000000n, { type: 'i128' }) } } : trial(tx);
    }) as never;
    await expect(tryRescue(server, small, old)).resolves.toEqual({ waking: 3_0000000n });
  });

  test('passes when Stellar needs exactly the calls we planned', async () => {
    await expect(tryRescue(trialServer(approvedCalls(small)), small, old)).resolves.toEqual({ waking: 0n });
  });

  test('one token that does not move alone is named, so that the others can go', async () => {
    const answers = (blocked: string[]) => ({
      ...trialServer(approvedCalls(plan())),
      simulateTransaction: async (tx: Transaction) => {
        const [op] = tx.operations;
        const call = op!.type === 'invokeHostFunction' && op.func.type === 'hostFunctionTypeInvokeContract' && op.func.invokeContract;
        if (!call) throw new Error('not a call');
        if (call.functionName.toString() === 'balance') return { result: { retval: nativeToScVal(0n, { type: 'i128' }) } };
        const moves = scValToNative(call.args[2]!) as { token: string }[];
        return moves.some((m) => blocked.includes(m.token)) ? { error: 'frozen' } : { result: { auth: [] } };
      },
    }) as never;
    await expect(tryRescue(answers([usdc]), plan(), old)).rejects.toEqual(expect.objectContaining({ code: 'TOKEN_STUCK', detail: usdc }));
    await expect(tryRescue(answers([usdc, xlm]), plan(), old)).rejects.toEqual(stops('TRIAL_FAILED'));
    await expect(tryRescue(answers([xlm]), small, old)).rejects.toEqual(stops('TRIAL_FAILED'));
  });

  test('the deadline comes from the time on Stellar, not from this computer', async () => {
    const says = (closeTime: string | undefined) => ({ getLatestLedger: async () => ({ sequence: 1, closeTime }) as never });
    // The clock here is three hours wrong.
    const time = await stellarTime(says('1700000000'), 1_700_000_000 + 3 * 3600);
    expect(time).toBe(1_700_000_000);
    // A connection that says it is next month could get an approval that works next month.
    for (const strange of ['1702592000', '1697408000', undefined]) await expect(stellarTime(says(strange), 1_700_000_000)).rejects.toThrow(stops('WRONG_CLOCK'));
    expect(planRescue({ networkPassphrase, rescueContract, from, to, moves: [{ token: xlm, amount: 1n }] }, time).deadline).toBe(1_700_000_300n);
  });

  test('a new wallet that is missing or cannot hold a token stops before the trial', async () => {
    const never = async () => { throw new Error('The trial must not run'); };
    const missing = { ...trialServer(approvedCalls(small)), getAccount: async () => { throw new Error('Account not found'); }, simulateTransaction: never };
    await expect(tryRescue(missing as never, small, old)).rejects.toEqual(stops('NEW_WALLET_MISSING'));
    // Stellar refuses to give the balance of a token that the wallet has not accepted.
    let asked = 0;
    const noTrust = { ...trialServer(approvedCalls(plan())), simulateTransaction: async () => { asked += 1; return { error: 'trustline entry is missing' }; } };
    await expect(tryRescue(noTrust as never, plan(), old)).rejects.toEqual(expect.objectContaining({ code: 'NEW_WALLET_CANNOT_HOLD', detail: usdc }));
    expect(asked).toBe(1);
  });

  test('stops when a connection asks us to approve anything else', async () => {
    const other = approvedCalls(plan([{ token: xlm, amount: 101n }]));
    await expect(tryRescue(trialServer(other), small, old)).rejects.toEqual(stops('TRIAL_DIFFERS'));
  });
});

describe('which wallet rules we accept', () => {
  const id = new Uint8Array([1, 2, 3]);
  const keyData = new Uint8Array([...new Uint8Array(65).fill(4), ...id]);
  const rule = { context_type: ['Default'], signers: [['External', verifier, keyData]], policies: [], valid_until: null };

  test('one passkey that may approve everything', () => {
    expect(usableSigner(rule, id, 1000)).toEqual({ verifier, publicKey: new Uint8Array(65).fill(4) });
  });

  test.each([
    ['another passkey', { signers: [['External', verifier, new Uint8Array(68)]] }],
    ['a second signer', { signers: [rule.signers[0], ['Delegated', to]] }],
    ['a spending policy', { policies: [verifier] }],
    ['only for one contract', { context_type: ['CallContract', verifier] }],
    ['about to run out', { valid_until: 1050 }],
  ])('not: %s', (_, change) => {
    expect(usableSigner({ ...rule, ...change }, id, 1000)).toBeUndefined();
  });

  test('a missing rule is not a rule', () => expect(usableSigner(undefined, id, 1000)).toBeUndefined());
});

test('a stop carries its code', () => expect(new Stop('NO_WALLET', 'x')).toBeInstanceOf(Error));
