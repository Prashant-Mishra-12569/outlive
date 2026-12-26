import { Account, Address, Asset, Keypair, Networks, SorobanDataBuilder, StrKey, hash, nativeToScVal, scValToNative, xdr, type Transaction, type rpc } from '@stellar/stellar-sdk';
import { computeEntryAuthDigest } from 'smart-account-kit';
import { describe, expect, test } from 'vitest';
import {
  Stop, allSay, approvalUsed, connectTo, nextAmount, patient, planRescue, planTransfer, prepareTransfer, prepareTransferOnAll, readSignedRescue, readSignedTransfer, signRescue, signTransfer,
  transferTokens, tryTransfer, tryTransferOnAll,
  type KitWallet, type SmartAccount, type StopCode, type TransferPlan, type Wallet,
} from '../src/index.js';
import { approvalMessage } from '../src/passkey-kit.js';
import { approvedTransfer } from '../src/transfer.js';
import { memoryPasskey } from './fake-passkey.js';

const [real, test_] = [Networks.PUBLIC, Networks.TESTNET];
const contract = (name: string) => StrKey.encodeContract(hash(new TextEncoder().encode(name)));
const [from, verifier, rescueContract] = ['old wallet', 'verifier', 'rescue'].map(contract) as [string, string, string];
const to = Keypair.random().publicKey(), passkey = memoryPasskey();
const token = (code: string, network: string = real) => transferTokens(network).find((t) => t.code === code)!.contract;
const plan = (change: Partial<TransferPlan> = {}): TransferPlan => ({ networkPassphrase: real, from, to, token: token('XLM'), amount: 5_0000000n, ...change });
const stops = (code: StopCode) => expect.objectContaining({ name: 'Stop', code });
const base = { address: from, codeHash: 'x', publicKey: passkey.publicKey, credentialId: passkey.credentialId };
const smart: SmartAccount = { ...base, kind: 'smart-account-kit', scheme: 'preimage-v1', ruleId: 3, verifier };
const kit: KitWallet = { ...base, kind: 'passkey-kit', open: true };

/** Says what Stellar would say. The new wallet accepts every token here, or none. */
const chain = (rootInvocation: xdr.SorobanAuthorizedInvocation, { error, accepts = true, extra = [] as unknown[], fee = '200000', data = new SorobanDataBuilder() }: { error?: string; accepts?: boolean; extra?: unknown[]; fee?: string; data?: SorobanDataBuilder } = {}) => ({
  getAccount: async (id: string) => new Account(id, '1'),
  getLedgerEntries: async () => ({ entries: [], latestLedger: 1000 }),
  simulateTransaction: async (tx: Transaction) => {
    const [op] = tx.operations;
    if (op!.type === 'invokeHostFunction' && op.func.type === 'hostFunctionTypeInvokeContract' && op.func.invokeContract.functionName.toString() === 'balance') {
      return accepts ? { result: { retval: nativeToScVal(0n, { type: 'i128' }) } } : { error: 'trustline entry is missing' };
    }
    if (error) return { error };
    return {
      _parsed: true, transactionData: data, minResourceFee: fee, latestLedger: 1000,
      result: { retval: xdr.ScVal.scvVoid(), auth: [{ credentials: { type: 'sorobanCredentialsAddress' }, rootInvocation }, ...extra] },
    };
  },
}) as unknown as Parameters<typeof tryTransfer>[0];

describe('what may move with real money', () => {
  test('only XLM, USDC and EURC, by their exact addresses', () => {
    expect(transferTokens(real).map((t) => [t.code, t.contract, t.most, t.first])).toEqual([
      ['XLM', 'CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA', 500_0000000n, 1_0000000n],
      ['USDC', 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75', 100_0000000n, 1_0000000n],
      ['EURC', 'CDTKPWPLOURQA2SGTKTUQOWRCBZEORB4BWBOMJ3D3ZTQQSGE5F6JBQLV', 100_0000000n, 1_0000000n],
    ]);
    expect(transferTokens('another network')).toEqual([]);
    const other = new Asset('USDC', Keypair.random().publicKey()).contractId(real);
    // A token of the other network, an unknown one with a famous name, and one that we know but do not allow.
    for (const no of [token('XLM', test_), other, new Asset('AQUA', 'GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA').contractId(real)]) {
      expect(() => planTransfer(plan({ token: no }))).toThrow(stops('BAD_PLAN'));
    }
  });

  test('up to our limit and not one unit more', () => {
    for (const [code, most] of [['XLM', 500_0000000n], ['USDC', 100_0000000n], ['EURC', 100_0000000n]] as const) {
      expect(planTransfer(plan({ token: token(code), amount: most })).amount).toBe(most);
      expect(() => planTransfer(plan({ token: token(code), amount: most + 1n }))).toThrow(stops('BAD_PLAN'));
    }
    for (const change of [{ amount: 0n }, { amount: -1n }, { to: from }, { to: 'nonsense' }, { from: to }]) expect(() => planTransfer(plan(change))).toThrow(stops('BAD_PLAN'));
  });

  test('first a small part, then the rest up to the limit', () => {
    const xlm = transferTokens(real)[0]!;
    expect([nextAmount(xlm, 5_0000000n, false), nextAmount(xlm, 4_0000000n, true)]).toEqual([1_0000000n, 4_0000000n]);
    expect([nextAmount(xlm, 40n, false), nextAmount(xlm, 900_0000000n, true)]).toEqual([40n, 500_0000000n]);
  });

  test('our contract never gets real money', () => {
    const rescue = (networkPassphrase: string) => planRescue({ networkPassphrase, rescueContract, from, to, moves: [{ token: token('XLM'), amount: 1n }] }, 1);
    expect(rescue(test_).moves).toHaveLength(1);
    expect(() => rescue(real)).toThrow(stops('BAD_PLAN'));
  });
});

describe('the approval of one transfer', () => {
  test('the passkey sees exactly this transfer, with one rule number, for 60 ledgers', async () => {
    const signed = await signTransfer(1000, plan(), smart, passkey.ask);
    const { authDigest } = computeEntryAuthDigest(real, signed, 1060, [3], 'preimage-v1');
    expect(Buffer.from(passkey.asked.at(-1)!)).toEqual(Buffer.from(authDigest));
    const { entry, plan: read } = readSignedTransfer(signed, { networkPassphrase: real, to });
    expect(read).toEqual(plan());
    if (entry.credentials.type !== 'sorobanCredentialsAddress') throw new Error('wrong type');
    expect(entry.credentials.address.signatureExpirationLedger).toBe(1060);
    expect((scValToNative(entry.credentials.address.signature) as { context_rule_ids: number[] }).context_rule_ids).toEqual([3]);
    expect(entry.rootInvocation.subInvocations).toEqual([]);

    const old = await signTransfer(1000, plan(), kit, passkey.ask);
    expect(passkey.asked.at(-1)).toEqual(approvalMessage(xdr.SorobanAuthorizationEntry.fromXdr(old, 'base64'), real));
    expect(readSignedTransfer(old, { networkPassphrase: real, to }).plan).toEqual(plan());
  });

  test('another passkey, another wallet or too much is refused before anything is sent', async () => {
    await expect(signTransfer(1, plan(), smart, memoryPasskey().ask)).rejects.toEqual(stops('WRONG_PASSKEY'));
    await expect(signTransfer(1, plan({ from: contract('another') }), smart, passkey.ask)).rejects.toEqual(stops('BAD_PLAN'));
    const asked = passkey.asked.length;
    await expect(signTransfer(1, plan({ amount: 500_0000001n }), smart, passkey.ask)).rejects.toEqual(stops('BAD_PLAN'));
    expect(passkey.asked).toHaveLength(asked);
  });

  test('the page refuses everything that is not our transfer to this wallet on this network', async () => {
    const signed = await signTransfer(1000, plan(), smart, passkey.ask), expected = { networkPassphrase: real, to };
    expect(() => readSignedTransfer(signed, { ...expected, to: Keypair.random().publicKey() })).toThrow(stops('BAD_APPROVAL'));
    // On the other network this token is another one, so nothing of it fits.
    expect(() => readSignedTransfer(signed, { ...expected, networkPassphrase: test_ })).toThrow(stops('BAD_PLAN'));
    expect(() => readSignedTransfer('garbage', expected)).toThrow(stops('BAD_APPROVAL'));

    const changed = (inv: xdr.SorobanAuthorizedInvocation, by?: string) => {
      const { credentials } = xdr.SorobanAuthorizationEntry.fromXdr(signed, 'base64');
      if (credentials.type !== 'sorobanCredentialsAddress') throw new Error('wrong type');
      const { address, ...rest } = credentials.address;
      return new xdr.SorobanAuthorizationEntry({
        rootInvocation: inv, credentials: xdr.SorobanCredentials.sorobanCredentialsAddress(new xdr.SorobanAddressCredentials({ nonce: rest.nonce, signatureExpirationLedger: rest.signatureExpirationLedger, signature: rest.signature, address: by ? Address.fromString(by).toScAddress() : address })),
      }).toXdr('base64');
    };
    const mine = approvedTransfer(plan());
    const sneaky = new xdr.SorobanAuthorizedInvocation({ function: mine.function, subInvocations: [approvedTransfer(plan({ amount: 1n }))] });
    const other = (name: string) => {
      if (mine.function.type !== 'sorobanAuthorizedFunctionTypeContractFn') throw new Error('not a call');
      const { contractAddress, args } = mine.function.contractFn;
      return new xdr.SorobanAuthorizedInvocation({ subInvocations: [], function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(new xdr.InvokeContractArgs({ contractAddress, functionName: name, args })) });
    };
    expect(readSignedTransfer(changed(mine), expected).plan).toEqual(plan());
    for (const bad of [changed(sneaky), changed(other('approve')), changed(mine, contract('another'))]) {
      expect(() => readSignedTransfer(bad, expected)).toThrow(stops('BAD_APPROVAL'));
    }
    expect(() => readSignedTransfer(changed(approvedTransfer(plan({ amount: 500_0000001n }))), expected)).toThrow(stops('BAD_PLAN'));
  });

  test('an approval of one way is not accepted on the other', async () => {
    const server = { getLatestLedger: async () => ({ sequence: 1000 }) } as never, onTest = plan({ networkPassphrase: test_, token: token('XLM', test_) });
    const whole = await signRescue(server, planRescue({ networkPassphrase: test_, rescueContract, from, to, moves: [{ token: onTest.token, amount: 5n }] }, 1), smart, passkey.ask);
    const single = await signTransfer(1000, onTest, smart, passkey.ask);
    expect(() => readSignedTransfer(whole, { networkPassphrase: test_, to })).toThrow(stops('BAD_PLAN'));
    expect(() => readSignedRescue(single, { networkPassphrase: test_, rescueContract, to })).toThrow(stops('BAD_APPROVAL'));
  });
});

describe('the trial of one transfer', () => {
  const run = (server: ReturnType<typeof chain>, p = plan(), wallet: Wallet = smart) => tryTransfer(server, p, wallet);

  test('passes when Stellar needs exactly our transfer, and says what it costs at most', async () => {
    for (const wallet of [smart, kit]) await expect(run(chain(approvedTransfer(plan())), plan(), wallet)).resolves.toEqual({ cost: 510_000n, waking: 0n, asleep: [] });
  });

  test('stops when it wants anything else, more approvals, or does not work', async () => {
    const mine = approvedTransfer(plan());
    await expect(run(chain(approvedTransfer(plan({ amount: 6_0000000n }))))).rejects.toEqual(stops('TRIAL_DIFFERS'));
    await expect(run(chain(mine, { extra: [{ credentials: { type: 'sorobanCredentialsAddress' }, rootInvocation: mine }] }))).rejects.toEqual(stops('TRIAL_DIFFERS'));
    await expect(run(chain(mine, { error: 'balance is not sufficient' }))).rejects.toEqual(stops('TRIAL_FAILED'));
    const usdc = plan({ token: token('USDC') });
    await expect(run(chain(approvedTransfer(usdc), { accepts: false }), usdc)).rejects.toEqual(expect.objectContaining({ code: 'NEW_WALLET_CANNOT_HOLD', detail: usdc.token }));
  });

  test('a changed approval stops at the trial with the real approval', async () => {
    const signed = await signTransfer(1000, plan(), smart, passkey.ask);
    await expect(prepareTransfer(chain(approvedTransfer(plan()), { error: 'Error(Auth, InvalidAction)' }), signed, { networkPassphrase: real, to }, 1)).rejects.toEqual(stops('TRIAL_FAILED'));
  });
});

describe('two connections must agree', () => {
  const mine = approvedTransfer(plan()), strangers = () => {
    const key = xdr.LedgerKey.contractData(new xdr.LedgerKeyContractData({ contract: Address.fromString(contract('a stranger')).toScAddress(), key: xdr.ScVal.scvVoid(), durability: xdr.ContractDataDurability.persistent }));
    return new SorobanDataBuilder().setReadWrite([key]);
  };
  test('one connection alone cannot raise the price, or make you pay for something of a stranger', async () => {
    await expect(tryTransferOnAll([chain(mine), chain(mine, { fee: '210000' })], plan(), smart, 1)).resolves.toMatchObject({ cost: 520_000n });
    for (const servers of [[chain(mine, { fee: '900000' }), chain(mine)], [chain(mine), chain(mine, { fee: '900000' })]]) {
      await expect(tryTransferOnAll(servers, plan(), smart, 1)).rejects.toEqual(stops('NOT_AGREED'));
    }
    const signed = await signTransfer(1000, plan(), smart, passkey.ask), expected = { networkPassphrase: real, to };
    await expect(prepareTransferOnAll([chain(mine), chain(mine)], signed, expected, 1, 1)).resolves.toMatchObject({ plan: plan() });
    await expect(prepareTransferOnAll([chain(mine, { data: strangers() }), chain(mine)], signed, expected, 1, 1)).rejects.toEqual(stops('NOT_AGREED'));
  });
  test('we can see on Stellar if an approval was used, whoever sent it', async () => {
    const signed = await signTransfer(1000, plan(), smart, passkey.ask);
    const { credentials } = xdr.SorobanAuthorizationEntry.fromXdr(signed, 'base64'), asked: xdr.LedgerKey[] = [];
    const server = (entries: unknown[]) => ({ getLedgerEntries: async (...keys: xdr.LedgerKey[]) => { asked.push(...keys); return { entries, latestLedger: 1 }; } }) as never;
    await expect(approvalUsed(server([{}]), signed)).resolves.toBe(true);
    await expect(approvalUsed(server([]), signed)).resolves.toBe(false);
    const [key] = asked;
    if (key?.type !== 'contractData' || key.contractData.key.type !== 'scvLedgerKeyNonce' || credentials.type !== 'sorobanCredentialsAddress') throw new Error('wrong question');
    expect([Address.fromScAddress(key.contractData.contract).toString(), key.contractData.key.nonceKey.nonce]).toEqual([from, credentials.address.nonce]);
  });
  test('a "no" counts only when all of them say it', async () => {
    const no = () => { throw new Stop('PASSKEY_REMOVED', 'gone'); }, yes = () => 5n;
    const askAll = (...all: (() => bigint)[]) => allSay(all as never, async (s) => (s as unknown as () => bigint)(), 1);
    await expect(askAll(no, no)).rejects.toEqual(stops('PASSKEY_REMOVED'));
    await expect(askAll(no, yes)).rejects.toEqual(stops('NOT_AGREED'));
    await expect(askAll(yes, no)).rejects.toEqual(stops('NOT_AGREED'));
  });

  const says = (...answers: unknown[]) => ({ get: () => (answers.length > 1 ? answers.shift() : answers[0]) }) as unknown as rpc.Server;
  const ask = (s: rpc.Server) => Promise.resolve((s as unknown as { get(): unknown }).get());

  test('the same answer passes, also when one of them is a moment behind', async () => {
    await expect(allSay([says([1n, new Uint8Array([1])]), says([1n, new Uint8Array([1])])], ask, 1)).resolves.toEqual([1n, new Uint8Array([1])]);
    await expect(allSay([says(5n), says(4n, 5n)], ask, 1)).resolves.toBe(5n);
  });
  test('different answers stop, and so does one that does not answer', async () => {
    for (const [a, b] of [[5n, 6n], [5n, 5], [undefined, 0n], [{ codeHash: 'a' }, { codeHash: 'b' }]]) await expect(allSay([says(a), says(b)], ask, 1)).rejects.toEqual(stops('NOT_AGREED'));
    await expect(allSay([says(1n), {} as rpc.Server], ask, 1)).rejects.toThrow();
    await expect(allSay([], ask, 1)).rejects.toThrow();
  });
  test('a connection that is too busy for a moment is asked again, and never shows an error that nobody can read', async () => {
    const busy = { code: -32000, message: 'too busy' }, times = (n: number) => { let i = 0; return async () => { if (i++ < n) throw busy; return 'fine'; }; };
    await expect(patient(times(3), 1)).resolves.toBe('fine');
    await expect(patient(times(9), 1)).rejects.toEqual(expect.objectContaining({ code: 'NO_CONNECTION', detail: JSON.stringify(busy) }));
    await expect(allSay([{} as rpc.Server], async () => { throw busy; }, 1)).rejects.toEqual(stops('NO_CONNECTION'));
    // A clear answer counts at once.
    let asked = 0;
    await expect(patient(async () => { asked++; throw new Stop('BAD_PLAN', 'no'); }, 1)).rejects.toEqual(stops('BAD_PLAN'));
    expect(asked).toBe(1);
  });
  test('two names of the same connection are not two connections', async () => {
    await expect(connectTo(['https://one.example/a', 'https://one.example/b'], 2)).rejects.toThrow('Not enough different connections');
  });
});
