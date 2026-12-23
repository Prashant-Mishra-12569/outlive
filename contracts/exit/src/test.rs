extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Events as _, Ledger as _, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    vec, Event as _, IntoVal,
};

/// A stand-in for an app whose website is gone: it pays out what it owes.
#[contract]
pub struct Vault;
#[contractimpl]
impl Vault {
    pub fn withdraw(e: Env, owner: Address, token: Address, amount: i128) {
        owner.require_auth();
        token::Client::new(&e, &token).transfer(&e.current_contract_address(), &owner, &amount);
    }
    /// Says yes and pays nothing.
    pub fn lie(_e: Env, _owner: Address) {}
    pub fn boom(_e: Env) {
        panic!("closed")
    }
}

struct T {
    e: Env,
    exit: Address,
    vault: Address,
    owner: Address,
    to: Address,
    usdc: Address,
    eurc: Address,
}

fn setup() -> T {
    let e = Env::default();
    e.ledger().set_timestamp(1_000);
    let mk = |e: &Env| {
        e.register_stellar_asset_contract_v2(Address::generate(e))
            .address()
    };
    let (usdc, eurc) = (mk(&e), mk(&e));
    let exit = e.register(OutliveExit, ());
    let vault = e.register(Vault, ());
    let (owner, to) = (Address::generate(&e), Address::generate(&e));
    e.mock_all_auths();
    StellarAssetClient::new(&e, &usdc).mint(&owner, &100);
    StellarAssetClient::new(&e, &eurc).mint(&owner, &50);
    StellarAssetClient::new(&e, &usdc).mint(&vault, &1_000);
    T {
        e,
        exit,
        vault,
        owner,
        to,
        usdc,
        eurc,
    }
}

impl T {
    fn c(&self) -> OutliveExitClient<'_> {
        OutliveExitClient::new(&self.e, &self.exit)
    }
    fn send(&self, token: &Address, amount: i128, required: bool) -> Call {
        Call {
            contract: token.clone(),
            function: Symbol::new(&self.e, "transfer"),
            args: (self.owner.clone(), self.to.clone(), amount).into_val(&self.e),
            required,
        }
    }
    fn call(&self, f: &str, args: Vec<Val>, required: bool) -> Call {
        Call {
            contract: self.vault.clone(),
            function: Symbol::new(&self.e, f),
            args,
            required,
        }
    }
    fn floor(&self, token: &Address, min: i128) -> Floor {
        Floor {
            token: token.clone(),
            min,
        }
    }
    fn bal(&self, token: &Address, who: &Address) -> i128 {
        TokenClient::new(&self.e, token).balance(who)
    }
    fn fails(&self, calls: Vec<Call>, floors: Vec<Floor>, deadline: u64) -> soroban_sdk::Error {
        self.c()
            .try_exit(&self.owner, &self.to, &calls, &floors, &deadline)
            .expect_err("must fail")
            .expect("must be a contract error")
    }
}

#[test]
fn moves_every_token_in_one_go() {
    let t = setup();
    let got = t.c().exit(
        &t.owner,
        &t.to,
        &vec![&t.e, t.send(&t.usdc, 100, true), t.send(&t.eurc, 50, true)],
        &vec![&t.e, t.floor(&t.usdc, 100), t.floor(&t.eurc, 50)],
        &2_000,
    );
    assert!(!t.e.events().all().events().is_empty());
    assert_eq!(got.get(0).unwrap().amount, 100);
    assert_eq!(got.get(1).unwrap().amount, 50);
    assert_eq!((t.bal(&t.usdc, &t.to), t.bal(&t.eurc, &t.to)), (100, 50));
    assert_eq!((t.bal(&t.usdc, &t.owner), t.bal(&t.usdc, &t.exit)), (0, 0));
}

#[test]
fn leaves_a_dead_app_into_the_owners_own_wallet() {
    let t = setup();
    let args = (t.owner.clone(), t.usdc.clone(), 400i128).into_val(&t.e);
    t.c().exit(
        &t.owner,
        &t.owner,
        &vec![&t.e, t.call("withdraw", args, true)],
        &vec![&t.e, t.floor(&t.usdc, 400)],
        &2_000,
    );
    assert_eq!(t.bal(&t.usdc, &t.owner), 500);
}

#[test]
fn a_lying_app_cannot_fake_a_payout() {
    let t = setup();
    let args = (t.owner.clone(),).into_val(&t.e);
    let err = t.fails(
        vec![&t.e, t.call("lie", args, true)],
        vec![&t.e, t.floor(&t.usdc, 1)],
        2_000,
    );
    assert_eq!(err, ExitError::BelowFloor.into());
}

#[test]
fn one_stroop_short_moves_nothing() {
    let t = setup();
    let err = t.fails(
        vec![&t.e, t.send(&t.usdc, 99, true)],
        vec![&t.e, t.floor(&t.usdc, 100)],
        2_000,
    );
    assert_eq!(err, ExitError::BelowFloor.into());
    assert_eq!((t.bal(&t.usdc, &t.owner), t.bal(&t.usdc, &t.to)), (100, 0));
}

#[test]
fn a_required_failure_undoes_the_steps_before_it() {
    let t = setup();
    let err = t.fails(
        vec![
            &t.e,
            t.send(&t.usdc, 100, true),
            t.call("boom", vec![&t.e], true),
        ],
        vec![&t.e, t.floor(&t.usdc, 100)],
        2_000,
    );
    assert_eq!(err, ExitError::CallFailed.into());
    assert_eq!(t.bal(&t.usdc, &t.owner), 100);
}

#[test]
fn an_optional_failure_is_skipped() {
    let t = setup();
    t.c().exit(
        &t.owner,
        &t.to,
        &vec![
            &t.e,
            t.call("boom", vec![&t.e], false),
            t.send(&t.usdc, 100, true),
        ],
        &vec![&t.e, t.floor(&t.usdc, 100)],
        &2_000,
    );
    assert_eq!(t.bal(&t.usdc, &t.to), 100);
}

#[test]
fn deadline_is_inclusive_then_closed() {
    let t = setup();
    let calls = vec![&t.e, t.send(&t.usdc, 10, true)];
    let floors = vec![&t.e, t.floor(&t.usdc, 10)];
    t.c().exit(&t.owner, &t.to, &calls, &floors, &1_000);
    assert_eq!(t.fails(calls, floors, 999), ExitError::Expired.into());
}

#[test]
fn every_blocked_function_is_refused() {
    let t = setup();
    for name in BLOCKED {
        let err = t.fails(
            vec![&t.e, t.call(name, vec![&t.e], false)],
            vec![&t.e, t.floor(&t.usdc, 1)],
            2_000,
        );
        assert_eq!(err, ExitError::BlockedFunction.into(), "{name}");
    }
}

#[test]
fn call_limits() {
    let t = setup();
    let f = vec![&t.e, t.floor(&t.usdc, 1)];
    assert_eq!(
        t.fails(vec![&t.e], f.clone(), 2_000),
        ExitError::BadCalls.into()
    );
    let mut many = vec![&t.e];
    for _ in 0..=MAX_CALLS {
        many.push_back(t.send(&t.usdc, 1, true));
    }
    assert_eq!(t.fails(many, f, 2_000), ExitError::BadCalls.into());
}

#[test]
fn floor_limits() {
    let t = setup();
    let c = vec![&t.e, t.send(&t.usdc, 1, true)];
    let bad = [
        vec![&t.e],
        vec![&t.e, t.floor(&t.usdc, 0)],
        vec![&t.e, t.floor(&t.usdc, -5)],
        vec![&t.e, t.floor(&t.usdc, 1), t.floor(&t.usdc, 1)],
    ];
    for f in bad {
        assert_eq!(t.fails(c.clone(), f, 2_000), ExitError::BadFloors.into());
    }
}

#[test]
fn cannot_send_to_the_exit_contract_itself() {
    let t = setup();
    let r = t.c().try_exit(
        &t.owner,
        &t.exit,
        &vec![&t.e, t.send(&t.usdc, 1, true)],
        &vec![&t.e, t.floor(&t.usdc, 1)],
        &2_000,
    );
    assert_eq!(r.unwrap_err().unwrap(), ExitError::BadDestination.into());
}

#[test]
fn the_largest_allowed_exit_works() {
    let t = setup();
    let mut calls = vec![&t.e];
    for _ in 0..MAX_CALLS {
        calls.push_back(t.send(&t.usdc, 1, true));
    }
    let mut floors = vec![&t.e, t.floor(&t.usdc, MAX_CALLS as i128)];
    let new_token = || {
        t.e.register_stellar_asset_contract_v2(Address::generate(&t.e))
            .address()
    };
    for _ in 1..MAX_FLOORS {
        floors.push_back(t.floor(&new_token(), 1));
    }
    // Eight floors are accepted, so the only failure left is the empty tokens.
    assert_eq!(
        t.fails(calls.clone(), floors.clone(), 2_000),
        ExitError::BelowFloor.into()
    );
    floors.push_back(t.floor(&new_token(), 1));
    assert_eq!(
        t.fails(calls.clone(), floors, 2_000),
        ExitError::BadFloors.into()
    );
    t.c().exit(
        &t.owner,
        &t.to,
        &calls,
        &vec![&t.e, t.floor(&t.usdc, 12)],
        &2_000,
    );
}

#[test]
fn the_receipt_counts_skipped_steps() {
    let t = setup();
    let boom = t.call("boom", vec![&t.e], false);
    let received = t.c().exit(
        &t.owner,
        &t.to,
        &vec![&t.e, boom.clone(), t.send(&t.usdc, 100, true), boom],
        &vec![&t.e, t.floor(&t.usdc, 100)],
        &2_000,
    );
    let want = Exited {
        owner: t.owner.clone(),
        to: t.to.clone(),
        received,
        skipped: 2,
    };
    let got = t.e.events().all().filter_by_contract(&t.exit);
    assert_eq!(got.events(), &[want.to_xdr(&t.e, &t.exit)]);
}

/// Only the listed people sign, for exactly these arguments.
fn with_auth(t: &T, signers: &[(&Address, i128)], signed: i128, sent: i128) -> bool {
    let calls = |a: i128| vec![&t.e, t.send(&t.usdc, a, true)];
    let floors = vec![&t.e, t.floor(&t.usdc, 1)];
    let args: Vec<Val> = (
        t.owner.clone(),
        t.to.clone(),
        calls(signed),
        floors.clone(),
        2_000u64,
    )
        .into_val(&t.e);
    let sub_args: Vec<Val> = (t.owner.clone(), t.to.clone(), signed).into_val(&t.e);
    let sub = [MockAuthInvoke {
        contract: &t.usdc,
        fn_name: "transfer",
        args: sub_args,
        sub_invokes: &[],
    }];
    let owner_inv = MockAuthInvoke {
        contract: &t.exit,
        fn_name: "exit",
        args: args.clone(),
        sub_invokes: &sub,
    };
    let to_inv = MockAuthInvoke {
        contract: &t.exit,
        fn_name: "exit",
        args,
        sub_invokes: &[],
    };
    let auths: std::vec::Vec<MockAuth> = signers
        .iter()
        .map(|(a, _)| MockAuth {
            address: a,
            invoke: if *a == &t.owner { &owner_inv } else { &to_inv },
        })
        .collect();
    t.e.mock_auths(&auths);
    t.c()
        .try_exit(&t.owner, &t.to, &calls(sent), &floors, &2_000)
        .is_ok()
}

#[test]
fn both_sides_must_sign() {
    let t = setup();
    let (o, to) = (t.owner.clone(), t.to.clone());
    assert!(
        !with_auth(&t, &[(&o, 0)], 10, 10),
        "destination did not sign"
    );
    assert!(!with_auth(&t, &[(&to, 0)], 10, 10), "owner did not sign");
    assert!(with_auth(&t, &[(&o, 0), (&to, 0)], 10, 10));
}

#[test]
fn a_changed_amount_breaks_the_signature() {
    let t = setup();
    let (o, to) = (t.owner.clone(), t.to.clone());
    assert!(!with_auth(&t, &[(&o, 0), (&to, 0)], 10, 90));
    assert_eq!(t.bal(&t.usdc, &t.owner), 100);
}

#[test]
fn a_stranger_cannot_exit_for_you() {
    let t = setup();
    let s = Address::generate(&t.e);
    assert!(!with_auth(&t, &[(&s, 0)], 10, 10));
}

proptest::proptest! {
    #![proptest_config(proptest::prelude::ProptestConfig::with_cases(400))]

    /// For any mix of steps and floors: either the destination got at least
    /// every floor, or not a single token moved.
    #[test]
    fn all_promised_or_nothing(
        steps in proptest::collection::vec((0u8..4, 1i128..160, proptest::bool::ANY), 1..8),
        min_usdc in 1i128..200,
        min_eurc in 1i128..80,
    ) {
        let t = setup();
        let mut calls = vec![&t.e];
        for (kind, amount, required) in steps {
            calls.push_back(match kind {
                0 => t.send(&t.usdc, amount, required),
                1 => t.send(&t.eurc, amount, required),
                2 => t.call("boom", vec![&t.e], required),
                _ => t.call("lie", (t.owner.clone(),).into_val(&t.e), required),
            });
        }
        let floors = vec![&t.e, t.floor(&t.usdc, min_usdc), t.floor(&t.eurc, min_eurc)];
        let ok = t.c().try_exit(&t.owner, &t.to, &calls, &floors, &2_000).is_ok();
        let (u, c) = (t.bal(&t.usdc, &t.to), t.bal(&t.eurc, &t.to));
        if ok {
            proptest::prop_assert!(u >= min_usdc && c >= min_eurc);
        } else {
            proptest::prop_assert_eq!((u, c), (0, 0));
            proptest::prop_assert_eq!(t.bal(&t.usdc, &t.owner), 100);
        }
        proptest::prop_assert_eq!(t.bal(&t.usdc, &t.exit) + t.bal(&t.eurc, &t.exit), 0);
    }
}

// Two known weaknesses. This contract runs any call, so it must never hold tokens or an
// allowance. The screens never ask for either. It stays on testnet.

/// A stranger picks the call and only signs for their own address.
fn stranger_takes(t: &T, function: &str, args: Vec<Val>, amount: i128) -> i128 {
    let thief = Address::generate(&t.e);
    let mut all = args;
    all.push_back(thief.to_val());
    all.push_back(amount.into_val(&t.e));
    let calls = vec![
        &t.e,
        Call {
            contract: t.usdc.clone(),
            function: Symbol::new(&t.e, function),
            args: all,
            required: true,
        },
    ];
    let floors = vec![&t.e, t.floor(&t.usdc, amount)];
    t.e.mock_auths(&[MockAuth {
        address: &thief,
        invoke: &MockAuthInvoke {
            contract: &t.exit,
            fn_name: "exit",
            args: (&thief, &thief, calls.clone(), floors.clone(), 2_000u64).into_val(&t.e),
            sub_invokes: &[],
        },
    }]);
    let _ = t.c().try_exit(&thief, &thief, &calls, &floors, &2_000);
    t.bal(&t.usdc, &thief)
}

#[test]
fn known_weakness_a_stranger_can_use_an_allowance_given_to_the_contract() {
    let t = setup();
    TokenClient::new(&t.e, &t.usdc).approve(&t.owner, &t.exit, &100, &1_000);
    let args = (t.exit.clone(), t.owner.clone()).into_val(&t.e);
    assert_eq!(stranger_takes(&t, "transfer_from", args, 100), 100);
}

#[test]
fn known_weakness_a_stranger_can_take_tokens_sent_to_the_contract() {
    let t = setup();
    StellarAssetClient::new(&t.e, &t.usdc).mint(&t.exit, &70);
    let args = (t.exit.clone(),).into_val(&t.e);
    assert_eq!(stranger_takes(&t, "transfer", args, 70), 70);
}
