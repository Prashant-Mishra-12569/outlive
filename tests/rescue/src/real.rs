//! The strict rescue contract with nothing pretended: it runs as the finished file
//! that goes to Stellar, the wallet codes and the passkey checker are copies from Stellar, every approval is a real signature,
//! the tokens are Stellar's own token contract, and the new wallet is a normal
//! account with a normal key.
//!
//! One thing is not real: the passkey is a key in memory, not a finger.
extern crate std;

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use ed25519_dalek::Signer as _;
use outlive_rescue::{Move, OutliveRescueClient};
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use sha2::{Digest, Sha256};
use soroban_sdk::{
    testutils::{EnvTestConfig, Ledger as _, LedgerInfo},
    token::{StellarAssetClient, TokenClient},
    vec,
    xdr::{
        self, ScAddress, ScBytes, ScMap, ScVal, SorobanAuthorizationEntry,
        SorobanAuthorizedInvocation, ToXdr,
    },
    Address, Bytes, BytesN, Env, IntoVal, Map, String, Symbol, TryFromVal, TryIntoVal, Val, Vec,
};
use std::{rc::Rc, string::String as Text, vec::Vec as List};
use stellar_accounts::{
    smart_account::{AuthDigestPreimage, AuthPayload, ContextRuleType, Signer},
    verifiers::webauthn::WebAuthnSigData,
};

use super::{entry, node, payload, sc};

mod bad_token;
mod direct;
mod kit;

const NOW: u64 = 1_800_000_000;
const DEADLINE: u64 = NOW + 300;
const TESTNET: &str = "Test SDF Network ; September 2015";
const MAINNET: &str = "Public Global Stellar Network ; September 2015";
const SITE: &str = "wallet-that-died.com";

macro_rules! code {
    ($name:literal) => {
        (
            $name,
            include_bytes!(concat!("../wallet-codes/", $name, ".wasm")).as_slice(),
        )
    };
}
const OLDEST: &str = "1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a";
const NEWEST: &str = "c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1";
/// Every wallet code that Outlive accepts.
const WALLETS: [(&str, &[u8]); 3] = [
    code!("1b5f4534a76322da2ad7c745f6900857a6802b0ca79850c35a03561df997785a"),
    code!("203e2970d9fed24fb5fca2e0aeebb3c1e4648b76dd6601567178e6474c9fec6f"),
    code!("c514d35ea67eaea9bfc1fb3327854c0c06111bc1ddebd4fe217c504c1004b9e1"),
];
const CHECKER: (&str, &[u8]) =
    code!("verifier-e63a030d0f1a1481e36059a4837c433083b33e704c1f9625b7314795b6d72b76");

/// The file that goes to Stellar, not only its source. GitHub builds it again and compares.
const RESCUE: &[u8] = include_bytes!("../../../deployments/outlive_rescue.wasm");

#[test]
fn the_codes_are_the_ones_on_stellar() {
    for (name, bytes) in WALLETS.iter().chain([&CHECKER]) {
        let hash: Text = Sha256::digest(bytes)
            .iter()
            .map(|b| std::format!("{b:02x}"))
            .collect();
        assert_eq!(name.trim_start_matches("verifier-"), hash);
    }
}

// ---------- the world ----------

struct Passkey {
    key: SigningKey,
    /// 0x1d: present, verified, and kept in a cloud. 0x01 would be present only.
    flags: u8,
}
fn passkey(seed: u8) -> Passkey {
    Passkey {
        key: SigningKey::from_slice(&[seed; 32]).unwrap(),
        flags: 0x1d,
    }
}
impl Passkey {
    fn signer(&self, e: &Env, checker: &Address) -> Signer {
        let point = self.key.verifying_key().to_encoded_point(false);
        let mut key_data = Bytes::from_slice(e, point.as_bytes());
        key_data.append(&Bytes::from_slice(e, b"credential-id"));
        Signer::External(checker.clone(), key_data)
    }
    fn answer(&self, e: &Env, challenge: &[u8; 32]) -> Bytes {
        let client = std::format!(
            r#"{{"type":"webauthn.get","challenge":"{}","origin":"chrome-extension://dmkmcjmchmcemfenchphidjglnjcebme","crossOrigin":false}}"#,
            URL_SAFE_NO_PAD.encode(challenge)
        );
        let mut auth = Sha256::digest(SITE).to_vec();
        auth.extend([self.flags, 0, 0, 0, 0]);
        let mut signed = auth.clone();
        signed.extend(Sha256::digest(client.as_bytes()));
        let sig: Signature = self.key.sign_prehash(&Sha256::digest(&signed)).unwrap();
        let sig = sig.normalize_s().unwrap_or(sig);
        WebAuthnSigData {
            signature: BytesN::from_array(e, &sig.to_bytes().into()),
            authenticator_data: Bytes::from_slice(e, &auth),
            client_data: Bytes::from_slice(e, client.as_bytes()),
        }
        .to_xdr(e)
    }
}

/// A normal Stellar account with some XLM, and its key.
struct Account {
    key: ed25519_dalek::SigningKey,
    id: xdr::AccountId,
    address: Address,
}
fn account(e: &Env, seed: u8) -> Account {
    let key = ed25519_dalek::SigningKey::from_bytes(&[seed; 32]);
    let id = xdr::AccountId(xdr::PublicKey::PublicKeyTypeEd25519(xdr::Uint256(
        key.verifying_key().to_bytes(),
    )));
    put(
        e,
        xdr::LedgerEntryData::Account(xdr::AccountEntry {
            account_id: id.clone(),
            balance: 50_000_000_000,
            seq_num: xdr::SequenceNumber(1),
            num_sub_entries: 0,
            inflation_dest: None,
            flags: 0,
            home_domain: Default::default(),
            thresholds: xdr::Thresholds([1, 0, 0, 0]),
            signers: Default::default(),
            ext: xdr::AccountEntryExt::V0,
        }),
    );
    let address =
        Address::try_from_val(e, &ScVal::Address(ScAddress::Account(id.clone()))).unwrap();
    Account { key, id, address }
}
fn put(e: &Env, data: xdr::LedgerEntryData) {
    let entry = xdr::LedgerEntry {
        last_modified_ledger_seq: 0,
        data,
        ext: xdr::LedgerEntryExt::V0,
    };
    let key = Rc::new(entry.to_key());
    e.host()
        .add_ledger_entry(&key, &Rc::new(entry), None)
        .unwrap();
}
/// `who` says yes to a normal asset, so that they can receive it.
fn accept(e: &Env, code: &[u8; 4], issuer: &Account, who: &Account) -> xdr::AlphaNum4 {
    let asset = xdr::AlphaNum4 {
        asset_code: xdr::AssetCode4(*code),
        issuer: issuer.id.clone(),
    };
    put(
        e,
        xdr::LedgerEntryData::Trustline(xdr::TrustLineEntry {
            account_id: who.id.clone(),
            asset: xdr::TrustLineAsset::CreditAlphanum4(asset.clone()),
            balance: 0,
            limit: i64::MAX,
            flags: 1,
            ext: xdr::TrustLineEntryExt::V0,
        }),
    );
    asset
}
/// Stellar's own token contract for XLM or for a normal asset, and `who` accepts the asset.
fn token(e: &Env, code: &[u8; 4], issuer: Option<&Account>, who: &Account) -> Address {
    let asset = match issuer {
        None => xdr::Asset::Native,
        Some(issuer) => xdr::Asset::CreditAlphanum4(accept(e, code, issuer, who)),
    };
    let made = e
        .host()
        .invoke_function(xdr::HostFunction::CreateContract(xdr::CreateContractArgs {
            contract_id_preimage: xdr::ContractIdPreimage::Asset(asset),
            executable: xdr::ContractExecutable::StellarAsset,
        }))
        .unwrap();
    Address::try_from_val(e, &made).unwrap()
}

struct World {
    e: Env,
    /// Older codes put the rule numbers into the message in another way.
    code: &'static str,
    checker: Address,
    rescue: Address,
    old: Address,
    owner: Passkey,
    new: Account,
    guard: Account,
    issuer: Account,
    xlm: Address,
    usdc: Address,
}

fn world_on(
    network: &str,
    (code, wasm): (&'static str, &'static [u8]),
    signers: fn(&Env, &Address, &Address, &Passkey) -> Vec<Signer>,
) -> World {
    let e = Env::new_with_config(EnvTestConfig {
        capture_snapshot_at_drop: false,
    });
    e.ledger().set(LedgerInfo {
        timestamp: NOW,
        protocol_version: 30,
        sequence_number: 1_000,
        network_id: Sha256::digest(network).into(),
        base_reserve: 5_000_000,
        min_temp_entry_ttl: 17_280,
        min_persistent_entry_ttl: 120_960,
        max_entry_ttl: 3_110_400,
    });
    let (new, guard, issuer) = (account(&e, 21), account(&e, 22), account(&e, 23));
    let owner = passkey(7);
    let checker = e.register(CHECKER.1, ());
    let rescue = e.register(RESCUE, (&guard.address,));
    let who = signers(&e, &checker, &rescue, &owner);
    let none: Map<Address, Val> = Map::new(&e);
    let old = e.register(wasm, (who, none));
    let xlm = token(&e, b"XLM\0", None, &new);
    let usdc = token(&e, b"USDC", Some(&issuer), &new);
    e.mock_all_auths();
    TokenClient::new(&e, &xlm).transfer(&guard.address, &old, &100);
    StellarAssetClient::new(&e, &usdc).mint(&old, &50);
    e.set_auths(&[]);
    World {
        e,
        code,
        checker,
        rescue,
        old,
        owner,
        new,
        guard,
        issuer,
        xlm,
        usdc,
    }
}
fn only_the_passkey(e: &Env, checker: &Address, _: &Address, owner: &Passkey) -> Vec<Signer> {
    vec![e, owner.signer(e, checker)]
}
fn world(code: (&'static str, &'static [u8])) -> World {
    world_on(TESTNET, code, only_the_passkey)
}

/// What is asked for. The attacks change one thing after the signing.
#[derive(Clone)]
struct Ask {
    contract: Address,
    to: Address,
    moves: List<(Address, i128)>,
    deadline: u64,
}

impl World {
    fn ask(&self) -> Ask {
        Ask {
            contract: self.rescue.clone(),
            to: self.new.address.clone(),
            moves: std::vec![(self.xlm.clone(), 100), (self.usdc.clone(), 50)],
            deadline: DEADLINE,
        }
    }
    fn moves(&self, ask: &Ask) -> Vec<Move> {
        let mut all = vec![&self.e];
        for (token, amount) in &ask.moves {
            all.push_back(Move {
                token: token.clone(),
                amount: *amount,
            });
        }
        all
    }
    fn args(&self, ask: &Ask) -> List<ScVal> {
        let e = &self.e;
        std::vec![
            sc(e, self.old.clone()),
            sc(e, ask.to.clone()),
            sc(e, self.moves(ask)),
            sc(e, ask.deadline),
        ]
    }
    fn transfers(&self, ask: &Ask) -> List<SorobanAuthorizedInvocation> {
        let e = &self.e;
        ask.moves
            .iter()
            .map(|(token, amount)| {
                let args = std::vec![
                    sc(e, self.old.clone()),
                    sc(e, ask.to.clone()),
                    sc(e, *amount)
                ];
                node(token, "transfer", args, std::vec![])
            })
            .collect()
    }
    /// The message that a wallet code wants to have signed.
    fn message(&self, host: &[u8; 32], ids: &Vec<u32>) -> [u8; 32] {
        let e = &self.e;
        let text: List<u8> = if self.code == NEWEST {
            AuthDigestPreimage {
                account: self.old.clone(),
                signature_payload: BytesN::from_array(e, host),
                context_rule_ids: ids.clone(),
            }
            .to_xdr(e)
            .iter()
            .collect()
        } else {
            let mut both = host.to_vec();
            both.extend(ids.clone().to_xdr(e).iter());
            both
        };
        Sha256::digest(text).into()
    }
    fn old_approves_with(
        &self,
        ask: &Ask,
        finger: &Passkey,
        nonce: i64,
        rule: u32,
    ) -> SorobanAuthorizationEntry {
        let e = &self.e;
        let inv = node(&ask.contract, "rescue", self.args(ask), self.transfers(ask));
        let until = e.ledger().sequence() + 60;
        // One rule number for the rescue, and one for every transfer in it.
        let mut ids = vec![e];
        for _ in 0..=ask.moves.len() {
            ids.push_back(rule);
        }
        let message = self.message(&payload(e, nonce, until, &inv), &ids);
        let mut signers = Map::new(e);
        // The wallet knows the owner's key. The finger may be another one.
        signers.set(
            self.owner.signer(e, &self.checker),
            finger.answer(e, &message),
        );
        let auth = AuthPayload {
            signers,
            context_rule_ids: ids,
        };
        entry(&self.old, nonce, until, sc(e, auth), inv)
    }
    fn old_approves(&self, ask: &Ask) -> SorobanAuthorizationEntry {
        self.old_approves_with(ask, &self.owner, 1, 0)
    }
    /// A real signature of a normal account.
    fn account_approves(
        &self,
        who: &Account,
        inv: SorobanAuthorizedInvocation,
        nonce: i64,
    ) -> SorobanAuthorizationEntry {
        let until = self.e.ledger().sequence() + 60;
        let bytes = |b: &[u8]| ScVal::Bytes(ScBytes(b.to_vec().try_into().unwrap()));
        let signed = who
            .key
            .sign(&payload(&self.e, nonce, until, &inv))
            .to_bytes();
        let signature = ScVal::Map(Some(
            ScMap::sorted_from([
                (
                    sc_symbol("public_key"),
                    bytes(who.key.verifying_key().as_bytes()),
                ),
                (sc_symbol("signature"), bytes(&signed)),
            ])
            .unwrap(),
        ));
        let signature = ScVal::Vec(Some(std::vec![signature].try_into().unwrap()));
        entry(&who.address, nonce, until, signature, inv)
    }
    fn new_approves(&self, ask: &Ask) -> SorobanAuthorizationEntry {
        self.new_approves_again(ask, 2)
    }
    /// An approval that was never used before has its own number.
    fn new_approves_again(&self, ask: &Ask, nonce: i64) -> SorobanAuthorizationEntry {
        let inv = node(&ask.contract, "rescue", self.args(ask), std::vec![]);
        self.account_approves(&self.new, inv, nonce)
    }
    /// Sends it with these approvals. Says if it worked.
    fn send(&self, ask: &Ask, approvals: &[SorobanAuthorizationEntry]) -> bool {
        // Stellar refuses an approval that it cannot read before it runs anything.
        let given = self.e.host().set_authorization_entries(approvals.to_vec());
        if given.is_err() {
            return false;
        }
        OutliveRescueClient::new(&self.e, &ask.contract)
            .try_rescue(&self.old, &ask.to, &self.moves(ask), &ask.deadline)
            .is_ok()
    }
    fn has(&self, token: &Address, who: &Address) -> i128 {
        TokenClient::new(&self.e, token).balance(who)
    }
    fn nothing_moved(&self, why: &str) {
        let left = (
            self.has(&self.xlm, &self.old),
            self.has(&self.usdc, &self.old),
        );
        assert_eq!(left, (100, 50), "{why}, wallet code {}", &self.code[..8]);
        assert_eq!(self.has(&self.xlm, &self.new.address), START, "{why}");
    }
    fn all_arrived(&self) {
        let (old, new) = (&self.old, &self.new.address);
        assert_eq!(
            (self.has(&self.xlm, old), self.has(&self.usdc, old)),
            (0, 0)
        );
        assert_eq!(self.has(&self.xlm, new), START + 100);
        assert_eq!(self.has(&self.usdc, new), 50);
    }
}
const START: i128 = 50_000_000_000;
fn sc_symbol(s: &str) -> ScVal {
    ScVal::Symbol(xdr::ScSymbol(s.try_into().unwrap()))
}

// ---------- the rescue ----------

#[test]
fn a_real_passkey_moves_real_tokens_out_of_every_wallet_code() {
    for code in WALLETS {
        let w = world(code);
        let ask = w.ask();
        assert!(w.send(&ask, &[w.old_approves(&ask), w.new_approves(&ask)]));
        w.all_arrived();
    }
}

#[test]
fn an_approval_works_once() {
    for code in WALLETS {
        let w = world(code);
        let mut ask = w.ask();
        ask.moves = std::vec![(w.usdc.clone(), 20)];
        let old = w.old_approves(&ask);
        assert!(w.send(&ask, &[old.clone(), w.new_approves_again(&ask, 5)]));
        // The new wallet agrees again, so only the old approval can say no.
        assert!(!w.send(&ask, &[old, w.new_approves_again(&ask, 6)]));
        assert_eq!(w.has(&w.usdc, &w.new.address), 20);
    }
}

#[test]
fn an_approval_runs_out() {
    // The clock stands still here, so only the approval itself can be too old. The new wallet
    // approves in the last moment, so it must be the approval of the old one.
    for (later, works) in [(60, true), (61, false)] {
        let w = world(WALLETS[2]);
        let ask = w.ask();
        let old = w.old_approves(&ask);
        w.e.ledger().with_mut(|l| l.sequence_number += later);
        assert_eq!(w.send(&ask, &[old, w.new_approves_again(&ask, 5)]), works);
        if !works {
            w.nothing_moved("61 ledgers later");
        }
    }
    let w = world(WALLETS[2]);
    let approvals = [w.old_approves(&w.ask()), w.new_approves(&w.ask())];
    w.e.ledger().set_timestamp(DEADLINE + 1);
    assert!(!w.send(&w.ask(), &approvals));
    w.nothing_moved("after the deadline");
}

// ---------- attacks ----------

/// The passkey signed one rescue. A thief changes one thing in it and has everything else that the
/// changed rescue needs. To be sure that only the signature says no, every changed version also
/// runs once with an honest signature, and then it works.
#[test]
fn a_signed_approval_fits_nothing_else() {
    struct Scene {
        w: World,
        thief: Account,
        twin: Address,
        eurc: Address,
    }
    fn scene(code: (&'static str, &'static [u8])) -> Scene {
        let w = world(code);
        let thief = account(&w.e, 66);
        accept(&w.e, b"USDC", &w.issuer, &thief);
        let eurc = token(&w.e, b"EURC", Some(&w.issuer), &w.new);
        w.e.mock_all_auths();
        StellarAssetClient::new(&w.e, &eurc).mint(&w.old, &100);
        w.e.set_auths(&[]);
        let twin = w.e.register(RESCUE, (&w.guard.address,));
        Scene {
            w,
            thief,
            twin,
            eurc,
        }
    }
    type Change = fn(&mut Ask, &Scene);
    let changes: [(&str, Change); 7] = [
        ("another new wallet", |a, s| a.to = s.thief.address.clone()),
        ("another amount", |a, _| a.moves[0].1 = 99),
        ("one token less", |a, _| a.moves.truncate(1)),
        ("another order", |a, _| a.moves.reverse()),
        ("another token", |a, s| a.moves[0].0 = s.eurc.clone()),
        ("another deadline", |a, _| a.deadline += 1),
        ("another copy of the contract", |a, s| {
            a.contract = s.twin.clone()
        }),
    ];
    for code in WALLETS {
        for (what, change) in changes {
            let s = scene(code);
            let (w, signed) = (&s.w, s.w.ask());
            let mut sent = signed.clone();
            change(&mut sent, &s);
            // The new side approves the changed version, so only the passkey can say no.
            let by = if sent.to == s.thief.address {
                &s.thief
            } else {
                &w.new
            };
            let inv = node(&sent.contract, "rescue", w.args(&sent), std::vec![]);
            let theirs = w.account_approves(by, inv, 9);
            let old = w.old_approves(&signed);
            assert!(!w.send(&sent, &[old, theirs.clone()]), "{what}");
            // The thief also writes the changed call into the passkey's approval.
            let mut forged = w.old_approves(&signed);
            forged.root_invocation = w.old_approves(&sent).root_invocation;
            assert!(!w.send(&sent, &[forged, theirs.clone()]), "{what}, forged");
            w.nothing_moved(what);
            // The same change, signed by the owner.
            let honest = w.old_approves(&sent);
            assert!(w.send(&sent, &[honest, theirs]), "{what}, honest");
        }
    }
}

/// Addresses differ between the networks, which already stops this. Here they are the same on
/// purpose, so only the signature can say no.
#[test]
fn an_approval_for_one_network_is_worth_nothing_on_the_other() {
    for code in WALLETS {
        for (here, there) in [(TESTNET, MAINNET), (MAINNET, TESTNET)] {
            let w = world_on(here, code, only_the_passkey);
            let ask = w.ask();
            let approvals = [w.old_approves(&ask), w.new_approves(&ask)];
            w.e.ledger().set_network_id(Sha256::digest(there).into());
            // The new wallet approves on the other network too. Only the old one did not.
            assert!(!w.send(&ask, &[approvals[0].clone(), w.new_approves(&ask)]));
            w.nothing_moved("an approval of the other network");
            w.e.ledger().set_network_id(Sha256::digest(here).into());
            assert!(w.send(&ask, &approvals));
            w.all_arrived();
        }
    }
}

#[test]
fn the_wrong_people_move_nothing() {
    for code in WALLETS {
        let w = world(code);
        let ask = w.ask();
        let unverified = Passkey {
            flags: 0x01,
            ..passkey(7)
        };
        for (who, finger) in [
            ("a stranger", passkey(8)),
            ("nobody was checked", unverified),
        ] {
            let approvals = [
                w.old_approves_with(&ask, &finger, 1, 0),
                w.new_approves(&ask),
            ];
            assert!(!w.send(&ask, &approvals), "{who}");
            w.nothing_moved(who);
        }
        let (old, new) = (w.old_approves(&ask), w.new_approves(&ask));
        assert!(!w.send(&ask, &[]));
        assert!(
            !w.send(&ask, std::slice::from_ref(&old)),
            "the new wallet did not approve"
        );
        assert!(!w.send(&ask, &[new]), "the old wallet did not approve");
        // Someone else signs in the name of the new wallet.
        let inv = node(&ask.contract, "rescue", w.args(&ask), std::vec![]);
        let mut fake = w.account_approves(&w.guard, inv, 2);
        if let xdr::SorobanCredentials::Address(c) = &mut fake.credentials {
            c.address = ScAddress::from(&w.new.address);
        }
        assert!(!w.send(&ask, &[old, fake]));
        w.nothing_moved("the wrong people");
    }
}

/// The rule numbers travel next to the signature, so a thief could change them. This wallet has
/// two rules, and the passkey may use both. Still, only the rule that it signed for counts.
#[test]
fn changed_rule_numbers_move_nothing() {
    for code in WALLETS {
        for (signed, sent) in [(0, 0), (1, 1), (0, 1), (1, 0)] {
            let w = world(code);
            let e = &w.e;
            let none: Map<Address, Val> = Map::new(e);
            e.mock_all_auths();
            let _: Val = e.invoke_contract(
                &w.old,
                &Symbol::new(e, "add_context_rule"),
                vec![
                    e,
                    ContextRuleType::Default.into_val(e),
                    String::from_str(e, "second").into_val(e),
                    None::<u32>.into_val(e),
                    vec![e, w.owner.signer(e, &w.checker)].into_val(e),
                    none.into_val(e),
                ],
            );
            e.set_auths(&[]);
            let ask = w.ask();
            let mut old = w.old_approves_with(&ask, &w.owner, 1, signed);
            if let xdr::SorobanCredentials::Address(c) = &mut old.credentials {
                let val: Val = c.signature.try_into_val(e).unwrap();
                let mut auth = AuthPayload::try_from_val(e, &val).unwrap();
                auth.context_rule_ids = vec![e, sent, sent, sent];
                c.signature = sc(e, auth);
            }
            let worked = w.send(&ask, &[old, w.new_approves(&ask)]);
            assert_eq!(worked, signed == sent, "signed {signed}, sent {sent}");
            if !worked {
                w.nothing_moved("other rule numbers");
            }
        }
    }
}

/// Our website lets the new wallet send the transaction. That counts as its approval, and only
/// when the sender is this wallet.
#[test]
fn the_new_wallet_approves_by_sending() {
    for code in WALLETS {
        let w = world(code);
        let ask = w.ask();
        let by_sending = SorobanAuthorizationEntry {
            credentials: xdr::SorobanCredentials::SourceAccount,
            root_invocation: node(&ask.contract, "rescue", w.args(&ask), std::vec![]),
        };
        let approvals = [w.old_approves(&ask), by_sending];
        for (sender, may) in [(&w.guard, false), (&w.new, true)] {
            w.e.host().set_source_account(sender.id.clone()).unwrap();
            assert_eq!(w.send(&ask, &approvals), may);
        }
        w.all_arrived();
    }
}

/// Stellar destroys a token that goes back to its maker. A rescue never does that by mistake.
#[test]
fn tokens_are_never_destroyed_by_sending_them_to_their_maker() {
    let w = world(WALLETS[2]);
    let mut ask = w.ask();
    ask.to = w.issuer.address.clone();
    ask.moves = std::vec![(w.usdc.clone(), 50)];
    let inv = node(&ask.contract, "rescue", w.args(&ask), std::vec![]);
    let theirs = w.account_approves(&w.issuer, inv, 9);
    assert!(!w.send(&ask, &[w.old_approves(&ask), theirs]));
    w.nothing_moved("back to the maker");
}

// ---------- GHSA-jpg9-m7w4-c7wc ----------

/// An approval with no key at all: it only names the signer.
fn keyless(w: &World, ask: &Ask, named: &[Signer]) -> SorobanAuthorizationEntry {
    let e = &w.e;
    let mut signers = Map::new(e);
    for s in named {
        signers.set(s.clone(), Bytes::new(e));
    }
    let mut ids = vec![e];
    for _ in 0..=ask.moves.len() {
        ids.push_back(0u32);
    }
    let auth = AuthPayload {
        signers,
        context_rule_ids: ids,
    };
    let inv = node(&ask.contract, "rescue", w.args(ask), w.transfers(ask));
    entry(&w.old, 1, e.ledger().sequence() + 60, sc(e, auth), inv)
}

/// The weakness of the oldest code needs a rule that names another contract as signer. A wallet
/// whose rule holds one passkey, the only kind that Outlive accepts, does not have it.
#[test]
fn the_known_weakness_does_not_open_a_wallet_with_only_a_passkey() {
    for code in WALLETS {
        let w = world(code);
        let ask = w.ask();
        let named = [
            std::vec![],
            std::vec![Signer::Delegated(w.rescue.clone())],
            std::vec![Signer::Delegated(w.old.clone())],
            std::vec![Signer::Delegated(w.new.address.clone())],
            std::vec![w.owner.signer(&w.e, &w.checker)],
            std::vec![
                w.owner.signer(&w.e, &w.checker),
                Signer::Delegated(w.rescue.clone())
            ],
        ];
        for signers in named {
            assert!(!w.send(&ask, &[keyless(&w, &ask, &signers), w.new_approves(&ask)]));
            w.nothing_moved("an approval without a key");
        }
    }
}

/// The same attack on a wallet that does have such a rule. It shows that the test above really
/// tries the weakness: the oldest code gives the money away, the repaired ones do not.
#[test]
fn the_known_weakness_is_real_in_the_oldest_code_with_another_kind_of_rule() {
    for code in WALLETS {
        let w = world_on(TESTNET, code, |e, _, rescue, _| {
            vec![e, Signer::Delegated(rescue.clone())]
        });
        let ask = w.ask();
        let named = [Signer::Delegated(w.rescue.clone())];
        let worked = w.send(&ask, &[keyless(&w, &ask, &named), w.new_approves(&ask)]);
        assert_eq!(worked, code.0 == OLDEST, "wallet code {}", &code.0[..8]);
    }
}

// ---------- asleep, and big ----------

/// Nobody used the wallet for a year. Stellar put it to sleep, and the rescue wakes it up.
/// Waking costs nothing in this test. tests/asleep shows it with the real Stellar software.
#[test]
fn a_wallet_that_slept_for_a_year_is_rescued() {
    for code in WALLETS {
        let w = world(code);
        w.e.ledger().with_mut(|l| {
            l.sequence_number += 365 * 17_280;
        });
        let ask = w.ask();
        assert!(w.send(&ask, &[w.old_approves(&ask), w.new_approves(&ask)]));
        w.all_arrived();
    }
}

/// The most that one transaction on Stellar may use: 400 million instructions.
#[test]
fn eight_tokens_fit_into_one_transaction() {
    for code in WALLETS {
        let w = world(code);
        let mut ask = w.ask();
        let issuer = account(&w.e, 24);
        for i in 0..6u8 {
            let t = token(&w.e, &[b'T', b'K', b'N', b'0' + i], Some(&issuer), &w.new);
            w.e.mock_all_auths();
            StellarAssetClient::new(&w.e, &t).mint(&w.old, &9);
            ask.moves.push((t, 9));
        }
        // The test tool keeps notes about approvals and pays for them from the same purse.
        w.e.cost_estimate().budget().reset_unlimited();
        assert!(w.send(&ask, &[w.old_approves(&ask), w.new_approves(&ask)]));
        let used = w.e.cost_estimate().resources();
        std::println!("{} {used:?}", &w.code[..8]);
        assert!(used.instructions < 400_000_000, "{}", used.instructions);
        w.all_arrived();
    }
}

// ---------- random damage ----------

/// Few cases by default, so that everybody can run the tests quickly. `PROPTEST_CASES=2000` asks for more.
fn cases() -> proptest::prelude::ProptestConfig {
    let asked = std::env::var("PROPTEST_CASES")
        .ok()
        .and_then(|n| n.parse().ok());
    proptest::prelude::ProptestConfig::with_cases(asked.unwrap_or(48))
}

proptest::proptest! {
    #![proptest_config(cases())]

    /// One changed bit anywhere in the approvals: exactly the approved rescue happens, or nothing.
    #[test]
    fn a_damaged_approval_never_moves_anything_else(
        code in 0usize..3, which in 0usize..2, place in proptest::num::usize::ANY, bit in 0u8..8,
    ) {
        use xdr::{Limits, ReadXdr, WriteXdr};
        let w = world(WALLETS[code]);
        let ask = w.ask();
        let mut approvals = [w.old_approves(&ask), w.new_approves(&ask)];
        let mut bytes = approvals[which].to_xdr(Limits::none()).unwrap();
        let at = place % bytes.len();
        bytes[at] ^= 1 << bit;
        if let Ok(damaged) = SorobanAuthorizationEntry::from_xdr(&bytes, Limits::none()) {
            approvals[which] = damaged;
            if w.send(&ask, &approvals) { w.all_arrived() } else { w.nothing_moved("a damaged approval") }
        }
    }
}
