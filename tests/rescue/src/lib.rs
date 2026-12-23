//! Full rescue in a local test: OpenZeppelin's real passkey account code, its
//! real WebAuthn verifier, a real P-256 signature made for a dead domain, and
//! the Outlive exit contract moving the money.
//!
//! Two things are not real here. The new wallet is a stand-in that always says
//! yes, because the old wallet is the thing under test. And the passkey is a
//! key in memory, not a fingerprint reader.
#![cfg(test)]
extern crate std;
mod real;

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use outlive_exit::{Call, Floor, OutliveExit, OutliveExitClient};
use p256::ecdsa::{signature::hazmat::PrehashSigner, Signature, SigningKey};
use sha2::{Digest, Sha256};
use soroban_sdk::{
    auth::{Context, CustomAccountInterface},
    contract, contractimpl,
    crypto::Hash,
    testutils::Address as _,
    token::{StellarAssetClient, TokenClient},
    vec,
    xdr::{
        self, FromXdr, HashIdPreimage, HashIdPreimageSorobanAuthorization, InvokeContractArgs,
        Limits, ScAddress, ScSymbol, ScVal, SorobanAddressCredentials, SorobanAuthorizationEntry,
        SorobanAuthorizedFunction, SorobanAuthorizedInvocation, SorobanCredentials, ToXdr, VecM,
        WriteXdr,
    },
    Address, Bytes, BytesN, Env, IntoVal, Map, String, Symbol, TryFromVal, Val, Vec,
};
use stellar_accounts::{
    smart_account::{
        self, AuthDigestPreimage, AuthPayload, ContextRuleType, Signer, SmartAccountError,
    },
    verifiers::webauthn::{self, WebAuthnSigData},
};

/// Same body as OpenZeppelin's multisig-account-example.
#[contract]
pub struct Wallet;
#[contractimpl]
impl Wallet {
    pub fn __constructor(e: &Env, signers: Vec<Signer>) {
        let name = String::from_str(e, "default");
        let none: Map<Address, Val> = Map::new(e);
        smart_account::add_context_rule(e, &ContextRuleType::Default, &name, None, &signers, &none);
    }
}
#[contractimpl]
impl CustomAccountInterface for Wallet {
    type Error = SmartAccountError;
    type Signature = AuthPayload;
    fn __check_auth(
        e: Env,
        payload: Hash<32>,
        sigs: AuthPayload,
        ctx: Vec<Context>,
    ) -> Result<(), Self::Error> {
        smart_account::do_check_auth(&e, &payload, &sigs, &ctx)
    }
}

/// Same body as OpenZeppelin's webauthn verifier example.
#[contract]
pub struct Verifier;
#[contractimpl]
impl Verifier {
    pub fn verify(e: &Env, payload: Bytes, key_data: Bytes, sig_data: Bytes) -> bool {
        let sig = WebAuthnSigData::from_xdr(e, &sig_data).unwrap();
        let key: BytesN<65> = key_data.slice(0..65).try_into().unwrap();
        webauthn::verify(e, &payload, &key, &sig)
    }
    pub fn canonicalize_key(e: &Env, key_data: Bytes) -> Bytes {
        let _ = e;
        key_data.slice(0..65)
    }
    pub fn batch_canonicalize_key(e: &Env, keys: Vec<Bytes>) -> Vec<Bytes> {
        let mut out = Vec::new(e);
        for k in keys.iter() {
            out.push_back(k.slice(0..65));
        }
        out
    }
}

/// The new wallet. It only says yes, because the thing under test is the old one.
#[contract]
pub struct NewWallet;
#[contractimpl]
impl NewWallet {
    pub fn __check_auth(_e: Env, _p: Hash<32>, _s: Val, _c: Vec<Context>) {}
}

/// What the browser and the fingerprint reader produce.
struct Passkey {
    key: SigningKey,
    domain: &'static str,
}
impl Passkey {
    fn public_key(&self) -> [u8; 65] {
        self.key
            .verifying_key()
            .to_encoded_point(false)
            .as_bytes()
            .try_into()
            .unwrap()
    }
    fn touch(&self, e: &Env, challenge: &[u8; 32]) -> Bytes {
        let client = std::format!(
            r#"{{"type":"webauthn.get","challenge":"{}","origin":"chrome-extension://abcdefghijklmnopabcdefghijklmnop","crossOrigin":false}}"#,
            URL_SAFE_NO_PAD.encode(challenge)
        );
        let mut auth = Sha256::digest(self.domain).to_vec();
        auth.extend([0x1d, 0, 0, 0, 0]);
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

fn sc(e: &Env, v: impl IntoVal<Env, Val>) -> ScVal {
    ScVal::try_from_val(e, &v.into_val(e)).unwrap()
}
fn node(
    c: &Address,
    f: &str,
    args: std::vec::Vec<ScVal>,
    subs: std::vec::Vec<SorobanAuthorizedInvocation>,
) -> SorobanAuthorizedInvocation {
    SorobanAuthorizedInvocation {
        function: SorobanAuthorizedFunction::ContractFn(InvokeContractArgs {
            contract_address: ScAddress::from(c),
            function_name: ScSymbol(f.try_into().unwrap()),
            args: args.try_into().unwrap(),
        }),
        sub_invocations: VecM::try_from(subs).unwrap(),
    }
}
fn payload(e: &Env, nonce: i64, exp: u32, inv: &SorobanAuthorizedInvocation) -> [u8; 32] {
    let p = HashIdPreimage::SorobanAuthorization(HashIdPreimageSorobanAuthorization {
        network_id: xdr::Hash(e.ledger().network_id().to_array()),
        nonce,
        signature_expiration_ledger: exp,
        invocation: inv.clone(),
    });
    Sha256::digest(p.to_xdr(Limits::none()).unwrap()).into()
}
fn entry(
    who: &Address,
    nonce: i64,
    exp: u32,
    signature: ScVal,
    inv: SorobanAuthorizedInvocation,
) -> SorobanAuthorizationEntry {
    SorobanAuthorizationEntry {
        credentials: SorobanCredentials::Address(SorobanAddressCredentials {
            address: ScAddress::from(who),
            nonce,
            signature_expiration_ledger: exp,
            signature,
        }),
        root_invocation: inv,
    }
}

/// Returns (money that arrived, money left behind).
/// `signer` touches the reader; `signed`/`sent` differ only in the attack test.
fn rescue(owner_seed: u8, finger_seed: u8, signed: i128, sent: i128) -> (i128, i128) {
    let e = Env::default();
    let key = |s: u8| SigningKey::from_slice(&[s; 32]).unwrap();
    let owner = Passkey {
        key: key(owner_seed),
        domain: "wallet-that-died.com",
    };
    let finger = Passkey {
        key: key(finger_seed),
        domain: "wallet-that-died.com",
    };

    let verifier = e.register(Verifier, ());
    let mut key_data = Bytes::from_slice(&e, &owner.public_key());
    key_data.append(&Bytes::from_slice(&e, b"credential-id"));
    let signer = Signer::External(verifier, key_data);
    let old = e.register(Wallet, (vec![&e, signer.clone()],));
    let new = e.register(NewWallet, ());
    let exit = e.register(OutliveExit, ());
    let usdc = e
        .register_stellar_asset_contract_v2(Address::generate(&e))
        .address();
    e.mock_all_auths();
    StellarAssetClient::new(&e, &usdc).mint(&old, &100);

    let calls = |amount: i128| {
        vec![
            &e,
            Call {
                contract: usdc.clone(),
                function: Symbol::new(&e, "transfer"),
                args: (old.clone(), new.clone(), amount).into_val(&e),
                required: true,
            },
        ]
    };
    let floors = vec![
        &e,
        Floor {
            token: usdc.clone(),
            min: 1,
        },
    ];
    let deadline = 9_999u64;
    let args = std::vec![
        sc(&e, old.clone()),
        sc(&e, new.clone()),
        sc(&e, calls(signed)),
        sc(&e, floors.clone()),
        sc(&e, deadline),
    ];
    let transfer = node(
        &usdc,
        "transfer",
        std::vec![sc(&e, old.clone()), sc(&e, new.clone()), sc(&e, signed)],
        std::vec![],
    );
    let old_inv = node(&exit, "exit", args.clone(), std::vec![transfer]);
    let new_inv = node(&exit, "exit", args, std::vec![]);
    let exp = e.ledger().sequence() + 100;

    // One rule id per call in the tree: exit + transfer.
    let ids = vec![&e, 0u32, 0u32];
    let host = payload(&e, 1, exp, &old_inv);
    let digest = AuthDigestPreimage {
        account: old.clone(),
        signature_payload: BytesN::from_array(&e, &host),
        context_rule_ids: ids.clone(),
    }
    .to_xdr(&e);
    let digest: std::vec::Vec<u8> = digest.iter().collect();
    let sig = finger.touch(&e, &Sha256::digest(&digest).into());
    let mut signers = Map::new(&e);
    signers.set(signer, sig);
    let auth = AuthPayload {
        signers,
        context_rule_ids: ids,
    };

    e.set_auths(&[
        entry(&old, 1, exp, sc(&e, auth), old_inv),
        entry(&new, 2, exp, ScVal::Void, new_inv),
    ]);
    let _ =
        OutliveExitClient::new(&e, &exit).try_exit(&old, &new, &calls(sent), &floors, &deadline);
    let t = TokenClient::new(&e, &usdc);
    (t.balance(&new), t.balance(&old))
}

#[test]
fn a_fingerprint_for_a_dead_site_still_moves_the_money() {
    assert_eq!(rescue(7, 7, 100, 100), (100, 0));
}

#[test]
fn someone_elses_fingerprint_moves_nothing() {
    assert_eq!(rescue(7, 8, 100, 100), (0, 100));
}

#[test]
fn changing_the_amount_after_the_touch_moves_nothing() {
    assert_eq!(rescue(7, 7, 10, 100), (0, 100));
}
