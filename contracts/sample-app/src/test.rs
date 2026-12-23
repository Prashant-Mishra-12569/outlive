extern crate std;

use super::*;
use outlive_exit::{Call, Floor, OutliveExit, OutliveExitClient};
use soroban_sdk::{
    testutils::{storage::Persistent as _, Address as _, Ledger as _},
    token::{StellarAssetClient, TokenClient},
    vec, IntoVal, Symbol,
};

struct T {
    e: Env,
    app: Address,
    token: Address,
    ann: Address,
    bob: Address,
}

fn setup() -> T {
    let e = Env::default();
    e.ledger().set_timestamp(1_000);
    let token = e
        .register_stellar_asset_contract_v2(Address::generate(&e))
        .address();
    let app = e.register(SampleApp, (token.clone(),));
    let (ann, bob) = (Address::generate(&e), Address::generate(&e));
    e.mock_all_auths();
    StellarAssetClient::new(&e, &token).mint(&ann, &100);
    StellarAssetClient::new(&e, &token).mint(&bob, &50);
    T {
        e,
        app,
        token,
        ann,
        bob,
    }
}

impl T {
    fn app(&self) -> SampleAppClient<'_> {
        SampleAppClient::new(&self.e, &self.app)
    }
    fn has(&self, who: &Address) -> i128 {
        TokenClient::new(&self.e, &self.token).balance(who)
    }
}

#[test]
fn keeps_every_persons_money_apart() {
    let t = setup();
    t.app().deposit(&t.ann, &70);
    t.app().deposit(&t.ann, &20);
    t.app().deposit(&t.bob, &50);
    assert_eq!((t.app().saved(&t.ann), t.app().saved(&t.bob)), (90, 50));
    assert_eq!((t.has(&t.ann), t.has(&t.bob), t.has(&t.app)), (10, 0, 140));

    assert_eq!(t.app().withdraw(&t.ann, &90), 90);
    assert_eq!((t.app().saved(&t.ann), t.app().saved(&t.bob)), (0, 50));
    assert_eq!((t.has(&t.ann), t.has(&t.bob), t.has(&t.app)), (100, 0, 50));
}

#[test]
fn nobody_takes_out_more_than_they_put_in() {
    let t = setup();
    t.app().deposit(&t.ann, &70);
    t.app().deposit(&t.bob, &50);
    assert_eq!(
        t.app().try_withdraw(&t.ann, &71),
        Err(Ok(BoxError::NotEnough.into()))
    );
    let stranger = Address::generate(&t.e);
    assert_eq!(
        t.app().try_withdraw(&stranger, &1),
        Err(Ok(BoxError::NotEnough.into()))
    );
    assert_eq!(t.has(&t.app), 120);
}

#[test]
fn an_amount_must_be_more_than_zero() {
    let t = setup();
    t.app().deposit(&t.ann, &70);
    for amount in [0, -1, i128::MIN] {
        let bad = Err(Ok(BoxError::BadAmount.into()));
        assert_eq!(t.app().try_deposit(&t.ann, &amount), bad);
        assert_eq!(
            t.app().try_withdraw(&t.ann, &amount),
            Err(Ok(BoxError::BadAmount.into()))
        );
    }
    assert_eq!(t.app().deposit(&t.ann, &1), ());
    assert_eq!(t.app().withdraw(&t.ann, &1), 1);
    assert_eq!(t.app().saved(&t.ann), 70);
}

#[test]
fn only_the_owner_can_move_their_money() {
    let t = setup();
    t.app().deposit(&t.ann, &70);
    t.e.set_auths(&[]);
    assert!(t.app().try_withdraw(&t.ann, &70).is_err());
    assert!(t.app().try_deposit(&t.ann, &10).is_err());
    assert_eq!((t.app().saved(&t.ann), t.has(&t.app)), (70, 70));
}

#[test]
fn a_deposit_stays_readable_for_170_days() {
    let t = setup();
    t.app().deposit(&t.ann, &70);
    let left = |who: &Address| {
        t.e.as_contract(&t.app, || {
            t.e.storage().persistent().get_ttl(&Key::Saved(who.clone()))
        })
    };
    assert_eq!(left(&t.ann), 170 * 17_280);
    // Ten days later there is enough time left, so nobody pays for more.
    t.e.ledger().with_mut(|l| l.sequence_number += 10 * 17_280);
    t.app().withdraw(&t.ann, &1);
    assert_eq!(left(&t.ann), 160 * 17_280);
    // With less than 30 days left, using the box makes it last longer again.
    t.e.ledger().with_mut(|l| l.sequence_number += 131 * 17_280);
    t.app().withdraw(&t.ann, &1);
    assert_eq!(left(&t.ann), 170 * 17_280);
}

/// What the page tries: our exit contract takes the money out of the app.
#[test]
fn a_person_leaves_through_outlive_and_gets_all_of_it() {
    let t = setup();
    t.app().deposit(&t.ann, &100);
    let exit = t.e.register(OutliveExit, ());
    let call = |amount: i128| {
        vec![
            &t.e,
            Call {
                contract: t.app.clone(),
                function: Symbol::new(&t.e, "withdraw"),
                args: (t.ann.clone(), amount).into_val(&t.e),
                required: true,
            },
        ]
    };
    let floor = |min: i128| {
        vec![
            &t.e,
            Floor {
                token: t.token.clone(),
                min,
            },
        ]
    };
    let outlive = OutliveExitClient::new(&t.e, &exit);
    // One unit less than promised: nothing moves at all.
    assert!(outlive
        .try_exit(&t.ann, &t.ann, &call(99), &floor(100), &2_000)
        .is_err());
    assert_eq!((t.app().saved(&t.ann), t.has(&t.ann)), (100, 0));

    let got = outlive.exit(&t.ann, &t.ann, &call(100), &floor(100), &2_000);
    assert_eq!(got.get(0).unwrap().amount, 100);
    assert_eq!((t.app().saved(&t.ann), t.has(&t.ann)), (0, 100));
}
