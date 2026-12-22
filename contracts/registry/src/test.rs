extern crate std;
use super::*;
use soroban_sdk::testutils::{
    storage::Persistent as _, Address as _, Ledger as _, MockAuth, MockAuthInvoke,
};
use soroban_sdk::IntoVal;

fn setup() -> (Env, OutliveGuidesClient<'static>, Address, BytesN<32>) {
    let e = Env::default();
    e.ledger().set_timestamp(1_000);
    let c = OutliveGuidesClient::new(&e, &e.register(OutliveGuides, ()));
    let author = Address::generate(&e);
    let code = BytesN::from_array(&e, &[7; 32]);
    e.mock_all_auths();
    (e, c, author, code)
}

#[test]
fn publish_read_update() {
    let (e, c, a, code) = setup();
    c.publish(&a, &code, &1, &Bytes::from_slice(&e, b"one"));
    c.publish(&a, &code, &2, &Bytes::from_slice(&e, b"two"));
    let g = c.get(&a, &code);
    assert_eq!((g.version, g.updated), (2, 1_000));
    assert_eq!(g.body, Bytes::from_slice(&e, b"two"));
}

#[test]
fn versions_cannot_skip_or_repeat() {
    let (e, c, a, code) = setup();
    let b = Bytes::from_slice(&e, b"x");
    for v in [0, 2, u32::MAX] {
        let r = c.try_publish(&a, &code, &v, &b);
        assert_eq!(r.unwrap_err().unwrap(), GuideError::WrongVersion.into());
    }
    c.publish(&a, &code, &1, &b);
    assert_eq!(
        c.try_publish(&a, &code, &1, &b).unwrap_err().unwrap(),
        GuideError::WrongVersion.into()
    );
}

#[test]
fn size_limits() {
    let (e, c, a, code) = setup();
    let full = Bytes::from_slice(&e, &[b'a'; MAX_GUIDE_BYTES as usize]);
    let mut over = full.clone();
    over.push_back(b'a');
    for bad in [Bytes::new(&e), over] {
        assert_eq!(
            c.try_publish(&a, &code, &1, &bad).unwrap_err().unwrap(),
            GuideError::BadSize.into()
        );
    }
    c.publish(&a, &code, &1, &full);
}

#[test]
fn a_fake_author_never_touches_the_real_guide() {
    let (e, c, real, code) = setup();
    let fake = Address::generate(&e);
    c.publish(&real, &code, &1, &Bytes::from_slice(&e, b"real"));
    c.publish(&fake, &code, &1, &Bytes::from_slice(&e, b"steal"));
    assert_eq!(c.get(&real, &code).body, Bytes::from_slice(&e, b"real"));
    c.withdraw(&fake, &code);
    assert_eq!(c.get(&real, &code).version, 1);
}

#[test]
fn nobody_can_write_or_withdraw_for_someone_else() {
    let (e, c, real, code) = setup();
    c.publish(&real, &code, &1, &Bytes::from_slice(&e, b"real"));
    let thief = Address::generate(&e);
    let body = Bytes::from_slice(&e, b"steal");
    e.mock_auths(&[MockAuth {
        address: &thief,
        invoke: &MockAuthInvoke {
            contract: &c.address,
            fn_name: "publish",
            args: (real.clone(), code.clone(), 2u32, body.clone()).into_val(&e),
            sub_invokes: &[],
        },
    }]);
    assert!(c.try_publish(&real, &code, &2, &body).is_err());
    assert!(c.try_withdraw(&real, &code).is_err());
    assert_eq!(c.get(&real, &code).version, 1);
}

#[test]
fn withdraw_then_gone() {
    let (e, c, a, code) = setup();
    c.publish(&a, &code, &1, &Bytes::from_slice(&e, b"x"));
    c.withdraw(&a, &code);
    assert_eq!(
        c.try_get(&a, &code).unwrap_err().unwrap(),
        GuideError::NotFound.into()
    );
    assert_eq!(
        c.try_withdraw(&a, &code).unwrap_err().unwrap(),
        GuideError::NotFound.into()
    );
    assert_eq!(
        c.try_keep_alive(&a, &code).unwrap_err().unwrap(),
        GuideError::NotFound.into()
    );
}

#[test]
fn a_plain_account_or_asset_is_not_an_app() {
    let (e, c, a, _) = setup();
    let asset = e
        .register_stellar_asset_contract_v2(Address::generate(&e))
        .address();
    for x in [asset, Address::generate(&e)] {
        assert!(c.try_guide_for(&a, &x).is_err());
    }
}

/// Uses two small compiled contracts from OpenZeppelin (see testdata/README.md).
#[test]
fn an_upgraded_app_no_longer_matches_its_old_guide() {
    let (e, c, a, _) = setup();
    let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/testdata/");
    let read = |n: &str| std::fs::read(std::format!("{dir}{n}.wasm")).unwrap();
    let v1 = e.register(
        read("upgradeable_v1_example").as_slice(),
        (a.clone(), 0i128),
    );
    let v2 = e.register(read("upgradeable_v2_example").as_slice(), ());
    let Some(Executable::Wasm(code)) = v1.executable() else {
        panic!()
    };
    c.publish(&a, &code, &1, &Bytes::from_slice(&e, b"exit v1"));
    assert_eq!(c.guide_for(&a, &v1).body, Bytes::from_slice(&e, b"exit v1"));
    assert_eq!(
        c.try_guide_for(&a, &v2).unwrap_err().unwrap(),
        GuideError::NotFound.into()
    );
}

#[test]
fn anyone_can_keep_a_guide_alive() {
    let (e, c, a, code) = setup();
    c.publish(&a, &code, &1, &Bytes::from_slice(&e, b"x"));
    e.ledger().with_mut(|l| l.sequence_number += 100 * DAY);
    e.set_auths(&[]);
    c.keep_alive(&a, &code);
    let ttl = e.as_contract(&c.address, || {
        e.storage()
            .persistent()
            .get_ttl(&Key::Guide(code.clone(), a.clone()))
    });
    assert!(ttl >= KEEP_FOR);
}

#[test]
fn an_update_renews_a_guide_that_is_about_to_expire() {
    let (e, c, a, code) = setup();
    let ttl = |e: &Env| {
        e.as_contract(&c.address, || {
            e.storage()
                .persistent()
                .get_ttl(&Key::Guide(code.clone(), a.clone()))
        })
    };
    c.publish(&a, &code, &1, &Bytes::from_slice(&e, b"x"));
    e.ledger().with_mut(|l| l.sequence_number += 141 * DAY);
    assert!(ttl(&e) < 30 * DAY);
    c.publish(&a, &code, &2, &Bytes::from_slice(&e, b"y"));
    assert!(ttl(&e) >= KEEP_FOR);
}
