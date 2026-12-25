//! Wallets made with passkey-kit. They run other code than the ones of Smart Account Kit: the passkey
//! signs Stellar's own message for an approval, and there are no rules with numbers. The wallet codes
//! are copies from Stellar. Here they go through our contract. direct.rs tries a plain transfer.
use super::*;

/// How a code writes down until when a passkey may approve, and what "no limits" looks like.
#[derive(Clone, Copy, PartialEq)]
pub(super) enum Layout {
    /// Until 13 December 2024: a plain number of a ledger, and always a list of limits.
    Bare,
    /// After that: the number stands in a list of its own.
    Wrapped,
    /// Since 2026: a time in seconds. An empty list of limits means "nothing at all".
    Seconds,
}
use Layout::*;

macro_rules! kit {
    ($name:literal) => {
        (
            concat!("passkey-kit-", $name),
            include_bytes!(concat!("../../wallet-codes/passkey-kit-", $name, ".wasm")).as_slice(),
        )
    };
}
pub(super) const KITS: [((&str, &[u8]), Layout); 10] = [
    (
        kit!("0c0a264d4cc0b3e79b8533e2a2e1f0ed21501a5a3f9f2455d2f18c232940b865"),
        Bare,
    ),
    (
        kit!("19868df3653d427cafa1c30bdb6cec1ca5c8c815eeabab8a8bae6d83efb1fedd"),
        Bare,
    ),
    (
        kit!("b62f62217ff256d557513793e9e44317b25b14401a8a6b6149a04d38d72d6c7c"),
        Wrapped,
    ),
    (
        kit!("c5509dfa5f022deb8ae621f073adac5fd788feca0b24d15b5f392ab22c2ff222"),
        Wrapped,
    ),
    (
        kit!("c079d3a4136eb6ca68eb724acd3d8af11b0be4a0ed82605925a6dfd4dd83a97c"),
        Wrapped,
    ),
    (
        kit!("ecd990f0b45ca6817149b6175f79b32efb442f35731985a084131e8265c4cd90"),
        Wrapped,
    ),
    (
        kit!("e45c42b944a767bd5f37f8c4a469b48917d28e23481dbfd550419c84cdacde92"),
        Wrapped,
    ),
    (
        kit!("fdefad64b96837147e1c333e51f537b696eab925e9f147e63d597c04e3c903f0"),
        Seconds,
    ),
    (
        kit!("502ea4e7bdb3ea99880941f1d35ceb67fb598692c0bb40f842ef9c9f17d58b58"),
        Seconds,
    ),
    (
        kit!("97ce047884106b1c6c3bb40b8973cc48db1c4dad95c9e20462bf2c701daa764e"),
        Seconds,
    ),
];
/// Everybody can replace the passkey in these. The makers say so in their own document.
const OPEN: usize = 4;
const ID: &[u8] = b"credential-id";

fn name(e: &Env, s: &str) -> Val {
    Symbol::new(e, s).into_val(e)
}
fn list(e: &Env, all: &[Val]) -> Val {
    Vec::from_slice(e, all).into_val(e)
}
fn bytes(e: &Env, b: &[u8]) -> Val {
    Bytes::from_slice(e, b).into_val(e)
}
fn point(finger: &Passkey) -> [u8; 65] {
    let point = finger.key.verifying_key().to_encoded_point(false);
    point.as_bytes().try_into().unwrap()
}

#[derive(Clone, Copy)]
pub(super) struct Entry {
    until: Option<u64>,
    /// Only for this token, and nothing else.
    only_xlm: bool,
}
pub(super) const FREE: Entry = Entry {
    until: None,
    only_xlm: false,
};

fn signer(e: &Env, layout: Layout, finger: &Passkey, entry: Entry, xlm: &Address) -> Val {
    let until: Val = match (layout, entry.until) {
        (_, None) => ().into_val(e),
        (Seconds, Some(time)) => time.into_val(e),
        (_, Some(ledger)) => (ledger as u32).into_val(e),
    };
    let until = if layout == Bare {
        until
    } else {
        list(e, &[until])
    };
    let mut limits: Map<Address, Val> = Map::new(e);
    if entry.only_xlm {
        limits.set(xlm.clone(), ().into_val(e));
    }
    let limits = if entry.only_xlm || layout == Bare {
        limits.into_val(e)
    } else {
        ().into_val(e)
    };
    let kept = list(e, &[name(e, "Persistent")]);
    let all = [
        name(e, "Secp256r1"),
        bytes(e, ID),
        BytesN::from_array(e, &point(finger)).into_val(e),
        until,
        list(e, &[limits]),
        kept,
    ];
    list(e, &all)
}

/// The answer of a passkey in the form that passkey-kit's code reads.
fn answer(e: &Env, finger: &Passkey, message: &[u8; 32]) -> Val {
    use soroban_sdk::xdr::FromXdr;
    let sig = WebAuthnSigData::from_xdr(e, &finger.answer(e, message)).unwrap();
    let mut all: Map<Symbol, Val> = Map::new(e);
    all.set(
        Symbol::new(e, "authenticator_data"),
        sig.authenticator_data.into_val(e),
    );
    all.set(
        Symbol::new(e, "client_data_json"),
        sig.client_data.into_val(e),
    );
    all.set(Symbol::new(e, "signature"), sig.signature.into_val(e));
    all.into_val(e)
}

/// The newest code wants the first passkey to agree to exactly this wallet.
fn proof(e: &Env, wallet: &Address, first: &Val, finger: &Passkey) -> Val {
    let mut all: Map<Symbol, Val> = Map::new(e);
    all.set(Symbol::new(e, "domain"), name(e, "secp256r1_genesis_v1"));
    all.set(
        Symbol::new(e, "network_id"),
        e.ledger().network_id().into_val(e),
    );
    all.set(Symbol::new(e, "contract"), wallet.into_val(e));
    all.set(Symbol::new(e, "purpose"), list(e, &[name(e, "Genesis")]));
    all.set(Symbol::new(e, "signer"), *first);
    let text: List<u8> = all.to_xdr(e).iter().collect();
    answer(e, finger, &Sha256::digest(text).into())
}

pub(super) fn kit_world_on(
    network: &str,
    (code, layout): ((&'static str, &'static [u8]), Layout),
    entry: Entry,
) -> World {
    let mut w = world_on(network, WALLETS[2], only_the_passkey);
    let e = w.e.clone();
    // The newest code takes only a first passkey without an end and without limits.
    let first = signer(
        &e,
        layout,
        &w.owner,
        if layout == Seconds { FREE } else { entry },
        &w.xlm,
    );
    let place = <Address as soroban_sdk::testutils::Address>::generate(&e);
    if layout == Bare {
        e.register_at(&place, code.1, ());
        let args = soroban_sdk::vec![&e, first];
        e.invoke_contract::<()>(&place, &Symbol::new(&e, "add_signer"), args);
    } else if code.0.contains("97ce0478") {
        let proof = proof(&e, &place, &first, &w.owner);
        e.register_at(&place, code.1, (first, proof));
    } else {
        e.register_at(&place, code.1, (first,));
    }
    if layout == Seconds && (entry.until.is_some() || entry.only_xlm) {
        // So it gets such an entry the way the chain would hold it.
        let key = list(&e, &[name(&e, "Secp256r1"), bytes(&e, ID)]);
        let ScVal::Vec(Some(all)) = sc(&e, signer(&e, layout, &w.owner, entry, &w.xlm)) else {
            unreachable!()
        };
        let value = Val::try_from_val(
            &e,
            &ScVal::Vec(Some(
                std::vec![
                    all[0].clone(),
                    all[2].clone(),
                    all[3].clone(),
                    all[4].clone()
                ]
                .try_into()
                .unwrap(),
            )),
        )
        .unwrap();
        e.as_contract(&place, || e.storage().persistent().set(&key, &value));
    }
    e.mock_all_auths();
    TokenClient::new(&e, &w.xlm).transfer(&w.guard.address, &place, &100);
    StellarAssetClient::new(&e, &w.usdc).mint(&place, &50);
    e.set_auths(&[]);
    w.old = place;
    w.code = code.0;
    w
}
fn kit_world(kit: ((&'static str, &'static [u8]), Layout)) -> World {
    kit_world_on(TESTNET, kit, FREE)
}

impl World {
    /// What a wallet of passkey-kit approves, with this finger.
    pub(super) fn kit_approves(
        &self,
        inv: SorobanAuthorizedInvocation,
        finger: &Passkey,
        nonce: i64,
    ) -> SorobanAuthorizationEntry {
        let e = &self.e;
        let until = e.ledger().sequence() + 60;
        let signature = answer(e, finger, &payload(e, nonce, until, &inv));
        let mut all: Map<Val, Val> = Map::new(e);
        all.set(
            list(e, &[name(e, "Secp256r1"), bytes(e, ID)]),
            list(e, &[name(e, "Secp256r1"), signature]),
        );
        let all = list(e, &[all.into_val(e)]);
        entry(&self.old, nonce, until, sc(e, all), inv)
    }
    fn whole_rescue(&self, ask: &Ask) -> SorobanAuthorizedInvocation {
        node(&ask.contract, "rescue", self.args(ask), self.transfers(ask))
    }
}

/// The whole way with our contract. Says if it worked.
fn rescue(w: &World, finger: &Passkey) -> bool {
    let ask = w.ask();
    let old = w.kit_approves(w.whole_rescue(&ask), finger, 1);
    w.send(&ask, &[old, w.new_approves(&ask)])
}

#[test]
fn the_codes_are_copies() {
    for ((name, bytes), _) in KITS {
        let hash: Text = Sha256::digest(bytes)
            .iter()
            .map(|b| std::format!("{b:02x}"))
            .collect();
        assert_eq!(name.trim_start_matches("passkey-kit-"), hash);
    }
}

#[test]
fn the_right_passkey_moves_everything_and_another_one_nothing() {
    for kit in KITS {
        let w = kit_world(kit);
        assert!(!rescue(&w, &passkey(8)), "{}", w.code);
        w.nothing_moved("another passkey");
        assert!(rescue(&w, &w.owner), "{}", w.code);
        w.all_arrived();
    }
}

#[test]
fn a_changed_rescue_moves_nothing() {
    for kit in KITS {
        let w = kit_world(kit);
        let ask = w.ask();
        let thief = account(&w.e, 66);
        let old = w.kit_approves(w.whole_rescue(&ask), &w.owner, 1);
        let mut more = ask.clone();
        more.moves[0].1 = 99;
        let mut other = ask.clone();
        other.to = thief.address.clone();
        for changed in [more, other] {
            let by = if changed.to == thief.address {
                &thief
            } else {
                &w.new
            };
            let inv = node(&changed.contract, "rescue", w.args(&changed), std::vec![]);
            assert!(!w.send(&changed, &[old.clone(), w.account_approves(by, inv, 2)]));
            w.nothing_moved("changed");
        }
        // The same approval without a change is fine, once.
        assert!(w.send(&ask, &[old.clone(), w.new_approves_again(&ask, 3)]));
        w.all_arrived();
        w.e.mock_all_auths();
        TokenClient::new(&w.e, &w.xlm).transfer(&w.new.address, &w.old, &100);
        StellarAssetClient::new(&w.e, &w.usdc).mint(&w.old, &50);
        w.e.set_auths(&[]);
        assert!(
            !w.send(&ask, &[old, w.new_approves_again(&ask, 4)]),
            "twice"
        );
    }
}

/// Our app stops before it asks such a passkey. Here the wallets themselves say no.
#[test]
fn an_expired_or_limited_passkey_moves_nothing() {
    for kit in KITS {
        let past = if kit.1 == Seconds { NOW - 1 } else { 999 };
        for entry in [
            Entry {
                until: Some(past),
                only_xlm: false,
            },
            Entry {
                until: None,
                only_xlm: true,
            },
        ] {
            let w = kit_world_on(TESTNET, kit, entry);
            assert!(!rescue(&w, &w.owner), "{}", w.code);
            w.nothing_moved("expired or limited");
        }
        // One that ends later still works.
        let later = if kit.1 == Seconds { NOW + 3600 } else { 5_000 };
        let w = kit_world_on(
            TESTNET,
            kit,
            Entry {
                until: Some(later),
                only_xlm: false,
            },
        );
        assert!(rescue(&w, &w.owner), "{}", w.code);
        w.all_arrived();
    }
}

#[test]
fn a_wallet_that_slept_for_a_year_wakes_up() {
    for kit in KITS {
        let w = kit_world(kit);
        w.e.ledger().with_mut(|l| l.sequence_number += 365 * 17_280);
        assert!(rescue(&w, &w.owner), "{}", w.code);
        w.all_arrived();
    }
}

#[test]
fn an_approval_for_one_network_is_nothing_on_the_other() {
    for kit in KITS {
        let (test, main) = (kit_world(kit), kit_world_on(MAINNET, kit, FREE));
        let ask = main.ask();
        // The addresses are the same in both worlds, so only the network differs.
        assert_eq!(sc(&test.e, test.old.clone()), sc(&main.e, main.old.clone()));
        let old = test.kit_approves(test.whole_rescue(&test.ask()), &test.owner, 1);
        assert!(!main.send(&ask, &[old, main.new_approves(&ask)]));
        main.nothing_moved("from the other network");
    }
}

/// The weakness that the makers of passkey-kit describe themselves. In the old codes everybody can put
/// another key into the wallet. Then the right finger no longer opens it, and our app says so.
#[test]
fn in_the_old_codes_a_stranger_can_replace_the_passkey_and_then_the_owner_is_out() {
    for (i, kit) in KITS.iter().enumerate().filter(|(_, k)| k.1 != Seconds) {
        let w = kit_world(*kit);
        let theirs = signer(&w.e, kit.1, &passkey(9), FREE, &w.xlm);
        let done = w.e.try_invoke_contract::<(), soroban_sdk::Error>(
            &w.old,
            &Symbol::new(&w.e, "update_signer"),
            soroban_sdk::vec![&w.e, theirs],
        );
        assert_eq!(done.is_ok(), i < OPEN, "{}", w.code);
        assert_eq!(rescue(&w, &w.owner), i >= OPEN, "{}", w.code);
    }
}
