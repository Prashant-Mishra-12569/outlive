import { Asset, Keypair, Networks, StrKey, hash, scValToNative, xdr } from '@stellar/stellar-sdk';
import { computeEntryAuthDigest } from 'smart-account-kit';
import { describe, expect, test } from 'vitest';
import {
  KNOWN_TOKENS, Stop, approvedCalls, minimumsFromTrial, planExit, readSignedExit, signExit, tryExit,
  type StopCode, type Wallet,
} from '../src/index.js';
import { usableSigner } from '../src/wallet.js';
import { memoryPasskey } from './fake-passkey.js';

const networkPassphrase = Networks.TESTNET;
const contract = (name: string) => StrKey.encodeContract(hash(new TextEncoder().encode(name)));
const [exitContract, from, verifier, usdc] = ['exit', 'old wallet', 'verifier', 'usdc'].map(contract) as [string, string, string, string];
const xlm = Asset.native().contractId(networkPassphrase);
const to = Keypair.random().publicKey();
const now = 1_800_000_000_000;
const plan = (moves = [{ token: xlm, amount: 100n }, { token: usdc, amount: 7n }]) =>
  planExit({ networkPassphrase, exitContract, from, to, moves }, now);
const server = { getLatestLedger: async () => ({ sequence: 1000 }) } as unknown as Parameters<typeof signExit>[0];
const stops = (code: StopCode) => expect.objectContaining({ name: 'Stop', code });
const args = (p = plan()) => {
  const fn = approvedCalls(p).function;
  if (fn.type !== 'sorobanAuthorizedFunctionTypeContractFn') throw new Error('not a call');
  return fn.contractFn.args.map((a) => scValToNative(a) as unknown);
};

describe('the plan', () => {
  test('a plain move promises the exact amount and requires every step', () => {
    const [owner, dest, calls, floors, deadline] = args();
    expect([owner, dest, deadline]).toEqual([from, to, 1_800_000_300n]);
    expect(calls).toEqual([
      { contract: xlm, function: 'transfer', args: [from, to, 100n], required: true },
      { contract: usdc, function: 'transfer', args: [from, to, 7n], required: true },
    ]);
    expect(floors).toEqual([{ token: xlm, min: 100n }, { token: usdc, min: 7n }]);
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
    for (const change of [{ to: from }, { to: 'nonsense' }, { from: to }, { exitContract: to }]) {
      expect(() => planExit({ networkPassphrase, exitContract, from, to, moves: [one], ...change })).toThrow(stops('BAD_PLAN'));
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
  const walletOf = (p: ReturnType<typeof memoryPasskey>, scheme: Wallet['scheme'] = 'preimage-v1'): Wallet => ({
    address: from, codeHash: '', scheme, ruleId: 0, verifier, publicKey: p.publicKey, credentialId: p.credentialId,
  });

  test.each(['preimage-v1', 'legacy-concat'] as const)('the question is the digest of this exact exit: %s', async (scheme) => {
    const passkey = memoryPasskey();
    const signed = await signExit(server, plan(), walletOf(passkey, scheme), passkey.ask);
    const { authDigest } = computeEntryAuthDigest(networkPassphrase, signed, 1060, [0, 0, 0], scheme);
    expect(passkey.asked).toHaveLength(1);
    expect(Buffer.from(passkey.asked[0]!)).toEqual(Buffer.from(authDigest));
    const { entry } = readSignedExit(signed, { networkPassphrase, exitContract, to });
    if (entry.credentials.type !== 'sorobanCredentialsAddress') throw new Error('wrong type');
    expect(entry.credentials.address.signatureExpirationLedger).toBe(1060);
    const payload = scValToNative(entry.credentials.address.signature) as { context_rule_ids: number[] };
    expect(payload.context_rule_ids).toEqual([0, 0, 0]);
  });

  test('another passkey is refused before anything is sent', async () => {
    const [mine, other] = [memoryPasskey(), memoryPasskey()];
    await expect(signExit(server, plan(), walletOf(mine), other.ask)).rejects.toEqual(stops('WRONG_PASSKEY'));
    // Even when it claims to be the right one.
    const liar = async (c: Uint8Array, id: Uint8Array) => ({ ...await other.ask(c, id), id: mine.credentialId });
    await expect(signExit(server, plan(), walletOf(mine), liar)).rejects.toEqual(stops('WRONG_PASSKEY'));
  });

  test('an answer to another question is refused', async () => {
    const passkey = memoryPasskey();
    const replay = (_: Uint8Array, id: Uint8Array) => passkey.ask(new Uint8Array(32), id);
    await expect(signExit(server, plan(), walletOf(passkey), replay)).rejects.toEqual(stops('WRONG_PASSKEY'));
  });

  test('the website refuses an approval that was changed or is for someone else', async () => {
    const passkey = memoryPasskey();
    const signed = await signExit(server, plan(), walletOf(passkey), passkey.ask);
    const expected = { networkPassphrase, exitContract, to };
    expect(readSignedExit(signed, expected).plan).toEqual(plan());
    for (const wrong of [{ to: Keypair.random().publicKey() }, { exitContract: contract('fake exit') }]) {
      expect(() => readSignedExit(signed, { ...expected, ...wrong })).toThrow(stops('BAD_SIGNED_EXIT'));
    }
    expect(() => readSignedExit('garbage', expected)).toThrow(stops('BAD_SIGNED_EXIT'));

    // One more hidden call next to the promised ones.
    const entry = xdr.SorobanAuthorizationEntry.fromXdr(signed, 'base64');
    const extra = approvedCalls(plan([{ token: contract('hidden'), amount: 5n }])).subInvocations[0]!;
    const sneaky = new xdr.SorobanAuthorizationEntry({
      credentials: entry.credentials,
      rootInvocation: new xdr.SorobanAuthorizedInvocation({
        function: entry.rootInvocation.function, subInvocations: [...entry.rootInvocation.subInvocations, extra],
      }),
    });
    expect(() => readSignedExit(sneaky.toXdr('base64'), expected)).toThrow(stops('BAD_SIGNED_EXIT'));
  });
});

describe('the trial', () => {
  const trialServer = (rootInvocation: xdr.SorobanAuthorizedInvocation) => ({
    getAccount: async (id: string) => new (await import('@stellar/stellar-sdk')).Account(id, '1'),
    simulateTransaction: async () => ({
      transactionData: {}, latestLedger: 1000,
      result: {
        retval: xdr.ScVal.scvVec([]),
        auth: [{ credentials: { type: 'sorobanCredentialsAddress' }, rootInvocation }],
      },
    }),
  }) as unknown as Parameters<typeof tryExit>[0];
  const small = plan([{ token: xlm, amount: 100n }]);

  test('passes when Stellar needs exactly the calls we planned', async () => {
    await expect(tryExit(trialServer(approvedCalls(small)), small)).resolves.toEqual({ received: [] });
  });

  test('stops when a connection asks us to approve anything else', async () => {
    const other = approvedCalls(plan([{ token: xlm, amount: 101n }]));
    await expect(tryExit(trialServer(other), small)).rejects.toEqual(stops('TRIAL_DIFFERS'));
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
