import { Address, Keypair, Networks, StrKey, nativeToScVal, scValToNative, xdr, type Transaction } from '@stellar/stellar-sdk';
import { expect, test } from 'vitest';
import { KNOWN_TOKENS, candidateWallets, checkWallet, type CheckNetwork, type WalletCheck } from '../src/index.js';
import { memoryPasskey } from './fake-passkey.js';

const place = (n: number) => StrKey.encodeContract(new Uint8Array(32).fill(n));
const [verifier, rescueContract, policy, stranger] = [place(1), place(2), place(3), place(4)];
const KNOWN = 'c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1';
const passkey = memoryPasskey(), second = memoryPasskey();
const wallet = candidateWallets(passkey.credentialId, Networks.TESTNET)[0]!.address;
const [xlm, usdc] = KNOWN_TOKENS[Networks.TESTNET]!.map((t) => t.contract) as [string, string];
const ledger = 1000;

const key = (p: typeof passkey) => ['External', verifier, new Uint8Array([...p.publicKey, ...p.credentialId])] as const;
type Signer = ReturnType<typeof key> | readonly ['Delegated', string];
interface Rule { type?: string[]; signers: readonly Signer[]; policies?: string[]; until?: number | null }
const text = (s: string) => xdr.ScVal.scvSymbol(s), at = (a: string) => Address.fromString(a).toScVal();
const map = (o: Record<string, xdr.ScVal>) => xdr.ScVal.scvMap(Object.keys(o).sort().map((k) => new xdr.ScMapEntry({ key: text(k), val: o[k]! })));
const ruleOf = ({ type = ['Default'], signers, policies = [], until = null }: Rule) => map({
  context_type: xdr.ScVal.scvVec(type.map((t, i) => (i ? at(t) : text(t)))),
  policies: xdr.ScVal.scvVec(policies.map(at)),
  signers: xdr.ScVal.scvVec(signers.map(([kind, who, data]) => xdr.ScVal.scvVec([text(kind), at(who), ...(data ? [xdr.ScVal.scvBytes(data)] : [])]))),
  valid_until: until === null ? xdr.ScVal.scvVoid() : xdr.ScVal.scvU32(until),
});

interface Chain {
  code?: string; address?: string; rules?: (Rule | undefined)[]; holds?: Record<string, bigint>; noVerifier?: boolean;
  /** Who must approve a move. */ approvals?: string[]; refuses?: string; silent?: string[];
}
/** A small Stellar that answers like this. The names in `silent` get no answer. */
function chain({ code = KNOWN, address = wallet, rules = [{ signers: [key(passkey)] }], holds = { [xlm]: 5n }, noVerifier, approvals, refuses, silent = [] }: Chain = {}) {
  const asked: { contract: string; name: string; args: unknown[] }[] = [];
  const answer = (name: string) => { if (silent.includes(name) || silent.includes('all')) throw new Error('queue full'); };
  const server = {
    getLedgerEntries: async (ledgerKey: xdr.LedgerKey) => {
      answer('entries');
      if (ledgerKey.type !== 'contractData') throw new Error('not a contract');
      const who = Address.fromScAddress(ledgerKey.contractData.contract).toString();
      const hash = who === address ? code : who === verifier && !noVerifier ? 'ab'.repeat(32) : undefined;
      const executable = hash && { type: 'contractExecutableWasm', wasmHash: { toBytes: () => new Uint8Array(Buffer.from(hash, 'hex')) } };
      return { latestLedger: ledger, entries: executable ? [{ val: { type: 'contractData', contractData: { val: { type: 'scvContractInstance', instance: { executable } } } } }] : [] };
    },
    getLatestLedger: async () => ({ sequence: ledger, closeTime: String(Math.floor(Date.now() / 1000)) }),
    simulateTransaction: async (tx: Transaction) => {
      const [op] = tx.operations;
      if (op?.type !== 'invokeHostFunction' || op.func.type !== 'hostFunctionTypeInvokeContract') throw new Error('not a call');
      const { contractAddress, functionName, args } = op.func.invokeContract;
      const name = functionName.toString(), contract = Address.fromScAddress(contractAddress).toString(), values = args.map((a) => scValToNative(a) as unknown);
      answer(name);
      asked.push({ contract, name, args: values });
      const gives = (retval: xdr.ScVal, auth: unknown[] = []) => ({ transactionData: '', minResourceFee: '900', result: { retval, auth } });
      if (name === 'get_context_rules_count') return gives(xdr.ScVal.scvU32(rules.filter(Boolean).length));
      if (name === 'get_context_rule') { const rule = rules[values[0] as number]; return rule ? gives(ruleOf(rule)) : { error: 'Error(Contract, #3000)' }; }
      if (name === 'balance') return gives(nativeToScVal(holds[contract] ?? 0n, { type: 'i128' }));
      if (name !== 'transfer' && name !== 'rescue') throw new Error(`nobody should ask for ${name}`);
      if (refuses) return { error: refuses };
      const to = values[1] as string, auth = (approvals ?? (name === 'rescue' ? [address, to] : [address])).map((who) => (
        { credentials: { type: 'sorobanCredentialsAddressV2', addressV2: { address: Address.fromString(who).toScAddress() } } }));
      return gives(xdr.ScVal.scvVoid(), auth);
    },
  };
  return { server: server as unknown as CheckNetwork['server'], asked };
}
const testnet = (c: Chain = {}): CheckNetwork => ({ name: 'testnet', passphrase: Networks.TESTNET, rescueContract, server: chain(c).server });
const mainnet = (c: Chain = {}): CheckNetwork => ({ name: 'mainnet', passphrase: Networks.PUBLIC, server: chain(c).server });
const states = (r: WalletCheck) => Object.fromEntries(r.lines.map((l) => [l.id, l.is]));
const line = (r: WalletCheck, id: string) => r.lines.find((l) => l.id === id)!;
const backup = { signers: [key(second)] };

test('a wallet of passkey-kit is never a yes, and the old codes get a warning', async () => {
  const [open, newer] = await Promise.all(['b62f62217ff256d557513793e9e44317b25b14401a8a6b6149a04d38d72d6c7c', '97ce047884106b1c6c3bb40b8973cc48db1c4dad95c9e20462bf2c701daa764e']
    .map((code) => checkWallet(wallet, [testnet({ code })])));
  expect([open!.is, newer!.is]).toEqual(['unknown', 'unknown']);
  expect(states(open!)).toEqual({ found: 'unknown', code: 'fix', money: 'unknown', cost: 'unknown', backup: 'unknown' });
  expect(line(open!, 'code').says).toBe('Anybody can take over a wallet with this code');
  expect(line(newer!, 'code').is).toBe('pass');
});

test('one passkey and some XLM: users can leave, and a second way in is missing', async () => {
  const { server, asked } = chain();
  const result = await checkWallet(wallet, [{ ...testnet(), server }]);
  expect(result).toMatchObject({ is: 'yes', network: 'testnet', says: 'Users can leave. 1 thing to fix.' });
  expect(states(result)).toEqual({ found: 'pass', code: 'pass', money: 'pass', cost: 'pass', backup: 'fix' });
  expect(line(result, 'money').why).toMatch(/XLM.*does not test the passkey/s);
  const trial = asked.find((a) => a.name === 'rescue')!;
  expect(trial.contract).toBe(rescueContract);
  expect(trial.args[2]).toEqual([{ token: xlm, amount: 5n }]);
});

test('a second passkey with a rule of its own is a second way in', async () => {
  const result = await checkWallet(wallet, [testnet({ rules: [{ signers: [key(passkey)] }, undefined, backup] })]);
  expect(result).toMatchObject({ is: 'yes', says: 'Users can leave.' });
  expect(states(result).backup).toBe('pass');
});

test('the same passkey twice, or a rule that ran out, is no second way in', async () => {
  for (const extra of [{ signers: [key(passkey)] }, { ...backup, until: ledger }, { ...backup, type: ['CallContract', xlm] }, { ...backup, policies: [policy] }]) {
    expect(states(await checkWallet(wallet, [testnet({ rules: [{ signers: [key(passkey)] }, extra] })])).backup).toBe('fix');
  }
});

test('a wallet made under a private name cannot be found from the passkey, but users can leave', async () => {
  const result = await checkWallet(stranger, [testnet({ address: stranger })]);
  expect(result).toMatchObject({ is: 'yes', says: 'Users can leave. 2 things to fix.' });
  expect(states(result)).toMatchObject({ found: 'fix', money: 'pass' });
});

test('only a second passkey can move the money, but only the first one leads to the wallet: that is something to fix', async () => {
  const result = await checkWallet(wallet, [testnet({ rules: [{ signers: [key(passkey)], policies: [policy] }, backup] })]);
  expect(states(result)).toMatchObject({ found: 'fix', money: 'pass' });
});

test('a passkey that needs somebody else cannot leave', async () => {
  for (const rule of [
    { signers: [key(passkey), key(second)] }, { signers: [key(passkey)], policies: [policy] }, { signers: [['Delegated', stranger] as const] },
    { signers: [key(passkey)], type: ['CallContract', xlm] }, { signers: [key(passkey)], until: ledger },
  ]) {
    const result = await checkWallet(wallet, [testnet({ rules: [rule] })]);
    expect(result.is).toBe('no');
    expect(states(result).money).toBe('fail');
  }
});

test('extra rules may ask somebody for approval, so we do not promise that anyone can pay', async () => {
  expect(states(await checkWallet(wallet, [testnet({ rules: [{ signers: [key(passkey)], policies: [policy] }] })])).cost).toBe('unknown');
  expect(states(await checkWallet(wallet, [testnet({ rules: [{ signers: [key(passkey), key(second)] }] })])).cost).toBe('pass');
});

test('a rule that will run out later is something to fix', async () => {
  const result = await checkWallet(wallet, [testnet({ rules: [{ signers: [key(passkey)], until: 900_000 }] })]);
  expect(line(result, 'money')).toMatchObject({ is: 'fix', why: expect.stringContaining('900000') });
  expect(result.is).toBe('yes');
});

test('no passkey checker, a refused trial, a wrong payout and a third approval are all a no', async () => {
  for (const broken of [{ noVerifier: true }, { refuses: 'Error(Contract, #11)' }, { approvals: [wallet, stranger] }]) {
    const result = await checkWallet(wallet, [testnet(broken)]);
    expect(result).toMatchObject({ is: 'no', says: 'Users cannot leave with Outlive yet. 2 things to fix.' });
    expect(states(result).money).toBe('fail');
  }
});

test('every token is tried, and one refusal is enough for a no', async () => {
  const { server, asked } = chain({ holds: { [xlm]: 5n, [usdc]: 7n } });
  expect(line(await checkWallet(wallet, [{ ...testnet(), server }]), 'money').why).toContain('XLM and USDC');
  expect(asked.filter((a) => a.name === 'rescue')).toHaveLength(2);
});

test('nothing to try with is not a yes', async () => {
  const result = await checkWallet(wallet, [testnet({ holds: {} })]);
  expect(result).toMatchObject({ is: 'unknown' });
  expect(states(result)).toMatchObject({ found: 'pass', money: 'unknown', cost: 'pass' });
  expect(line(result, 'money').why).toMatch(/none of the tokens we know/i);
});

test('code we do not know is a no, and we do not guess the rest', async () => {
  const code = 'cd'.repeat(32), result = await checkWallet(wallet, [testnet({ code })]);
  expect(result.is).toBe('no');
  expect(line(result, 'code')).toMatchObject({ is: 'fail', detail: expect.stringContaining(code) });
  expect(states(result)).toMatchObject({ found: 'unknown', money: 'unknown', cost: 'unknown', backup: 'unknown' });
});

test('on mainnet it tries the token itself, and says that Outlive does not move money there yet', async () => {
  const real = candidateWallets(passkey.credentialId, Networks.PUBLIC)[0]!.address;
  const [token] = KNOWN_TOKENS[Networks.PUBLIC]!;
  const { server, asked } = chain({ address: real, holds: { [token!.contract]: 5n } });
  const result = await checkWallet(real, [testnet({ address: wallet }), { ...mainnet(), server }]);
  expect(result).toMatchObject({ is: 'yes', network: 'mainnet', note: expect.stringContaining('only test money today') });
  expect(asked.filter((a) => ['rescue', 'transfer'].includes(a.name)).map((a) => [a.contract, a.name])).toEqual([[token!.contract, 'transfer']]);
});

test('a connection that does not answer never looks like a yes or a no', async () => {
  for (const [silent, unknown] of [
    ['get_context_rule', ['found', 'money', 'cost', 'backup']], ['get_context_rules_count', ['found', 'money', 'cost', 'backup']],
    ['balance', ['money']], ['rescue', ['money']],
  ] as const) {
    const result = await checkWallet(wallet, [testnet({ silent: [silent] })]);
    expect(result.is).toBe('unknown');
    expect(result.lines.filter((l) => l.is === 'unknown').map((l) => l.id)).toEqual(unknown);
    expect(result.lines.some((l) => l.is === 'fail')).toBe(false);
  }
  expect(await checkWallet(wallet, [testnet({ silent: ['all'] })])).toMatchObject({ is: 'unknown', lines: [] });
  expect(await checkWallet(wallet, [testnet({ address: stranger }), mainnet({ silent: ['all'] })])).toMatchObject({ is: 'unknown', says: expect.stringContaining('mainnet'), lines: [] });
});

test('a wallet whose rules we cannot read to the end gets no promise about them', async () => {
  const far = [...Array.from({ length: 20 }, () => undefined), backup];
  expect(states(await checkWallet(wallet, [testnet({ rules: [{ signers: [key(passkey)] }, ...far] })]))).toMatchObject({ money: 'pass', backup: 'unknown' });
  expect(states(await checkWallet(wallet, [testnet({ rules: far })]))).toMatchObject({ found: 'unknown', money: 'unknown', cost: 'unknown', backup: 'unknown' });
});

test('wrong input says what is wrong, and asks nobody', async () => {
  const { server, asked } = chain();
  const typo = wallet.slice(0, -1) + (wallet.endsWith('A') ? 'B' : 'A'), secret = Keypair.random().secret();
  for (const [address, says] of [
    ['', /starts with C/], [typo, /typing mistake/], [Keypair.random().publicKey(), /starts with G/], [secret, /secret key/],
  ] as const) {
    const result = await checkWallet(address, [{ ...testnet(), server }]);
    expect(result).toMatchObject({ is: 'wrong', says: expect.stringMatching(says), lines: [] });
    expect(JSON.stringify(result)).not.toContain(secret);
  }
  expect(asked).toEqual([]);
  expect(await checkWallet(stranger, [testnet(), mainnet()])).toMatchObject({ is: 'wrong', says: expect.stringContaining('testnet or mainnet') });
});

test('older wallet code still lets users leave, but its known security problem is something to fix', async () => {
  const result = await checkWallet(wallet, [testnet({ code: '1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a' })]);
  expect(result).toMatchObject({ is: 'yes', says: 'Users can leave. 2 things to fix.' });
  expect(line(result, 'code')).toMatchObject({ is: 'fix', detail: expect.stringContaining('GHSA-jpg9-m7w4-c7wc') });
});
