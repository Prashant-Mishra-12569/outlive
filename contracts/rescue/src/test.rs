extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Events as _, Ledger as _, MockAuth, MockAuthInvoke},
    token::StellarAssetClient,
    vec, Event as _, IntoVal, MuxedAddress, Symbol, Val,
};

const NOW: u64 = 1_000_000;
const SOON: u64 = NOW + 300;

/// A token that does not play fair. `trick` says how.
#[contract]
pub struct BadToken;
#[contractimpl]
impl BadToken {
    pub fn __constructor(e: Env, trick: Symbol, rescue: Address, other: Address) {
        e.storage()
            .instance()
            .set(&Symbol::new(&e, "how"), &(trick, rescue, other));
    }
    pub fn give(e: Env, to: Address, amount: i128) {
        let old = Self::balance(e.clone(), to.clone());
        e.storage().persistent().set(&to, &(old + amount));
    }
    pub fn balance(e: Env, id: Address) -> i128 {
        e.storage().persistent().get(&id).unwrap_or(0)
    }
    pub fn transfer(e: Env, from: Address, to: MuxedAddress, amount: i128) {
        from.require_auth();
        let to = to.address();
        let (trick, rescue, other): (Symbol, Address, Address) =
            e.storage().instance().get(&Symbol::new(&e, "how")).unwrap();
        let is = |name: &str| trick == Symbol::new(&e, name);
        let (out, in_) = if is("does_nothing") {
            (0, 0)
        } else if is("keeps_a_fee") {
            (amount, amount - 1)
        } else if is("takes_more") {
            (amount + 1, amount)
        } else if is("gives_more") {
            (amount, amount + 1)
        } else if is("old_side_wraps") {
            (0, amount)
        } else if is("new_side_wraps") {
            (amount, 0)
        } else {
            (amount, amount)
        };
        Self::give(e.clone(), from.clone(), -out);
        Self::give(e.clone(), to.clone(), in_);
        if is("calls_back") {
            let moves = vec![
                &e,
                Move {
                    token: other.clone(),
                    amount: 1,
                },
            ];
            OutliveRescueClient::new(&e, &rescue).rescue(&from, &to, &moves, &SOON);
        }
        if is("takes_another") {
            TokenClient::new(&e, &other).transfer(&from, e.current_contract_address(), &1);
        }
        if is("stops_it") {
            OutliveRescueClient::new(&e, &rescue).stop();
        }
        if is("jumps") {
            e.storage().persistent().set(&from, &i128::MIN);
            e.storage().persistent().set(&to, &i128::MAX);
        }
        if is("old_side_wraps") {
            e.storage().persistent().set(&from, &(i128::MAX - 4));
        }
        if is("new_side_wraps") {
            e.storage().persistent().set(&to, &(i128::MIN + 5));
        }
    }
}

struct T {
    e: Env,
    contract: Address,
    guard: Address,
    owner: Address,
    to: Address,
    usdc: Address,
    eurc: Address,
}

fn setup() -> T {
    let e = Env::default();
    e.ledger().set_timestamp(NOW);
    let (guard, owner, to) = (
        Address::generate(&e),
        Address::generate(&e),
        Address::generate(&e),
    );
    let contract = e.register(OutliveRescue, (&guard,));
    let (usdc, eurc) = (new_token(&e, &owner, 100), new_token(&e, &owner, 50));
    T {
        e,
        contract,
        guard,
        owner,
        to,
        usdc,
        eurc,
    }
}
fn new_token(e: &Env, holder: &Address, amount: i128) -> Address {
    let token = e
        .register_stellar_asset_contract_v2(Address::generate(e))
        .address();
    e.mock_all_auths();
    StellarAssetClient::new(e, &token).mint(holder, &amount);
    token
}

impl T {
    fn c(&self) -> OutliveRescueClient<'_> {
        OutliveRescueClient::new(&self.e, &self.contract)
    }
    fn list(&self, moves: &[(&Address, i128)]) -> Vec<Move> {
        let mut all = vec![&self.e];
        for (token, amount) in moves {
            all.push_back(Move {
                token: (*token).clone(),
                amount: *amount,
            });
        }
        all
    }
    fn bal(&self, token: &Address, who: &Address) -> i128 {
        TokenClient::new(&self.e, token).balance(who)
    }
    fn go(&self, moves: &[(&Address, i128)]) -> Result<(), RescueError> {
        self.between(&self.owner, &self.to, moves, SOON)
    }
    /// The error of our contract. Every other failure ends the test.
    fn between(
        &self,
        owner: &Address,
        to: &Address,
        moves: &[(&Address, i128)],
        deadline: u64,
    ) -> Result<(), RescueError> {
        match self.c().try_rescue(owner, to, &self.list(moves), &deadline) {
            Ok(done) => done.map_err(|_| unreachable!()),
            Err(Ok(e)) => Err(all_errors()
                .into_iter()
                .find(|known| soroban_sdk::Error::from(*known) == e)
                .unwrap_or_else(|| panic!("not an error of ours: {e:?}"))),
            Err(Err(e)) => panic!("the call was aborted: {e:?}"),
        }
    }
    fn bad_token(&self, trick: &str) -> Address {
        let token = self.e.register(
            BadToken,
            (Symbol::new(&self.e, trick), &self.contract, &self.usdc),
        );
        BadTokenClient::new(&self.e, &token).give(&self.owner, &100);
        token
    }
    /// Only these people approve, each for exactly this list.
    fn approve(&self, who: &[&Address], moves: &[(&Address, i128)], deadline: u64) {
        let args: Vec<Val> = (&self.owner, &self.to, self.list(moves), deadline).into_val(&self.e);
        let transfers: std::vec::Vec<MockAuthInvoke> = moves
            .iter()
            .map(|(token, amount)| MockAuthInvoke {
                contract: token,
                fn_name: "transfer",
                args: (&self.owner, &self.to, *amount).into_val(&self.e),
                sub_invokes: &[],
            })
            .collect();
        let call = |sub_invokes| MockAuthInvoke {
            contract: &self.contract,
            fn_name: "rescue",
            args: args.clone(),
            sub_invokes,
        };
        let (with, without) = (call(&transfers), call(&[]));
        let all: std::vec::Vec<MockAuth> = who
            .iter()
            .map(|address| MockAuth {
                address,
                invoke: if *address == &self.owner {
                    &with
                } else {
                    &without
                },
            })
            .collect();
        self.e.mock_auths(&all);
    }
    fn works(&self, moves: &[(&Address, i128)], deadline: u64) -> bool {
        self.c()
            .try_rescue(&self.owner, &self.to, &self.list(moves), &deadline)
            .is_ok()
    }
    fn nothing_moved(&self) {
        assert_eq!(
            (
                self.bal(&self.usdc, &self.owner),
                self.bal(&self.eurc, &self.owner)
            ),
            (100, 50)
        );
        assert_eq!(
            (
                self.bal(&self.usdc, &self.to),
                self.bal(&self.eurc, &self.to)
            ),
            (0, 0)
        );
    }
}
fn all_errors() -> [RescueError; 8] {
    use RescueError::*;
    [
        Stopped,
        Expired,
        DeadlineTooFar,
        BadWallet,
        BadMoves,
        RepeatedToken,
        BadAmount,
        NotInFull,
    ]
}

// What it does

#[test]
fn moves_every_token_in_full() {
    let t = setup();
    assert_eq!(t.go(&[(&t.usdc, 100), (&t.eurc, 20)]), Ok(()));
    let want = Rescued {
        owner: t.owner.clone(),
        to: t.to.clone(),
        moves: t.list(&[(&t.usdc, 100), (&t.eurc, 20)]),
    };
    let told = t.e.events().all().filter_by_contract(&t.contract);
    assert_eq!(told.events(), &[want.to_xdr(&t.e, &t.contract)]);
    assert_eq!((t.bal(&t.usdc, &t.owner), t.bal(&t.usdc, &t.to)), (0, 100));
    assert_eq!((t.bal(&t.eurc, &t.owner), t.bal(&t.eurc, &t.to)), (30, 20));
}

#[test]
fn eight_tokens_are_fine_and_nine_are_not() {
    let t = setup();
    assert_eq!(MAX_MOVES, 8);
    let tokens: std::vec::Vec<Address> = (0..=MAX_MOVES)
        .map(|_| new_token(&t.e, &t.owner, 5))
        .collect();
    let all: std::vec::Vec<(&Address, i128)> = tokens.iter().map(|a| (a, 5)).collect();
    // The pretend approvals of this test need more than one real transaction may use.
    // tests/rescue measures the real cost.
    t.e.cost_estimate().budget().reset_unlimited();
    assert_eq!(t.go(&all), Err(RescueError::BadMoves));
    assert_eq!(t.go(&all[1..]), Ok(()));
    assert!(tokens[1..].iter().all(|a| t.bal(a, &t.to) == 5));
    assert_eq!(t.bal(&tokens[0], &t.to), 0);
}

#[test]
fn a_new_wallet_that_holds_some_already_keeps_it() {
    let t = setup();
    StellarAssetClient::new(&t.e, &t.usdc).mint(&t.to, &7);
    assert_eq!(t.go(&[(&t.usdc, 100)]), Ok(()));
    assert_eq!(t.bal(&t.usdc, &t.to), 107);
}

// What it refuses

#[test]
fn the_deadline_is_from_now_to_ten_minutes() {
    let t = setup();
    let (o, to, m) = (&t.owner, &t.to, [(&t.usdc, 1)]);
    for (deadline, want) in [
        (0, Err(RescueError::Expired)),
        (NOW - 1, Err(RescueError::Expired)),
        (NOW, Ok(())),
        (NOW + MAX_WAIT, Ok(())),
        (NOW + MAX_WAIT + 1, Err(RescueError::DeadlineTooFar)),
        (u64::MAX, Err(RescueError::DeadlineTooFar)),
    ] {
        assert_eq!(t.between(o, to, &m, deadline), want, "{deadline}");
    }
    assert_eq!(MAX_WAIT, 10 * 60);
}

#[test]
fn both_wallets_must_be_real_and_different() {
    let t = setup();
    StellarAssetClient::new(&t.e, &t.usdc).mint(&t.contract, &70);
    let (o, to, this) = (&t.owner, &t.to, &t.contract);
    for (from, into) in [(o, o), (to, to), (this, to), (o, this), (this, this)] {
        let got = t.between(from, into, &[(&t.usdc, 1)], SOON);
        assert_eq!(got, Err(RescueError::BadWallet));
    }
    assert_eq!(t.bal(&t.usdc, this), 70);
    t.nothing_moved();
}

#[test]
fn bad_lists_are_refused() {
    use RescueError::*;
    let t = setup();
    let (u, e) = (&t.usdc, &t.eurc);
    assert_eq!(t.go(&[]), Err(BadMoves));
    for amount in [0, -1, i128::MIN] {
        assert_eq!(t.go(&[(u, amount)]), Err(BadAmount));
        assert_eq!(t.go(&[(e, 1), (u, amount)]), Err(BadAmount));
    }
    assert_eq!(t.go(&[(u, 1), (u, 1)]), Err(RepeatedToken));
    assert_eq!(t.go(&[(u, 1), (e, 1), (u, 2)]), Err(RepeatedToken));
    assert_eq!(t.go(&[(e, 1), (u, 1), (u, 2)]), Err(RepeatedToken));
    t.nothing_moved();
}

#[test]
fn more_than_the_wallet_holds_undoes_everything() {
    let t = setup();
    assert!(!t.works(&[(&t.usdc, 100), (&t.eurc, 51)], SOON));
    assert!(!t.works(&[(&t.usdc, i128::MAX)], SOON));
    t.nothing_moved();
}

// Who must approve

#[test]
fn both_wallets_must_approve() {
    let t = setup();
    let m = [(&t.usdc, 100i128)];
    for who in [
        std::vec![],
        std::vec![&t.owner],
        std::vec![&t.to],
        std::vec![&t.guard, &t.to],
        std::vec![&t.owner, &t.guard],
    ] {
        t.approve(&who, &m, SOON);
        assert!(!t.works(&m, SOON));
    }
    t.nothing_moved();
    t.approve(&[&t.owner, &t.to], &m, SOON);
    assert!(t.works(&m, SOON));
}

#[test]
fn an_approval_fits_only_the_list_and_deadline_that_were_approved() {
    let t = setup();
    let approved = [(&t.usdc, 10i128)];
    let others: [&[(&Address, i128)]; 4] = [
        &[(&t.usdc, 11)],
        &[(&t.usdc, 9)],
        &[(&t.eurc, 10)],
        &[(&t.usdc, 10), (&t.eurc, 1)],
    ];
    for other in others {
        t.approve(&[&t.owner, &t.to], &approved, SOON);
        assert!(!t.works(other, SOON));
    }
    t.approve(&[&t.owner, &t.to], &approved, SOON);
    assert!(!t.works(&approved, SOON + 1));
    t.nothing_moved();
}

// The two attacks on our older contract, and the closest thing a stranger can do here

#[test]
fn an_allowance_given_to_the_contract_is_no_use_to_a_stranger() {
    let t = setup();
    TokenClient::new(&t.e, &t.usdc).approve(&t.owner, &t.contract, &100, &1_000);
    let thief = Address::generate(&t.e);
    stranger_tries(&t, &t.owner, &thief);
    t.nothing_moved();
    assert_eq!(t.bal(&t.usdc, &thief), 0);
}

#[test]
fn tokens_sent_to_the_contract_cannot_be_taken_by_a_stranger() {
    let t = setup();
    StellarAssetClient::new(&t.e, &t.usdc).mint(&t.contract, &70);
    let thief = Address::generate(&t.e);
    stranger_tries(&t, &t.contract, &thief);
    assert_eq!(t.bal(&t.usdc, &t.contract), 70);
    assert_eq!(t.bal(&t.usdc, &thief), 0);
}

/// The stranger approves everything they can, but only for themselves.
fn stranger_tries(t: &T, from: &Address, thief: &Address) {
    let moves = t.list(&[(&t.usdc, 1)]);
    let transfer = MockAuthInvoke {
        contract: &t.usdc,
        fn_name: "transfer",
        args: (from, thief, 1i128).into_val(&t.e),
        sub_invokes: &[],
    };
    t.e.mock_auths(&[MockAuth {
        address: thief,
        invoke: &MockAuthInvoke {
            contract: &t.contract,
            fn_name: "rescue",
            args: (from, thief, moves.clone(), SOON).into_val(&t.e),
            sub_invokes: &[transfer],
        },
    }]);
    let got = t.c().try_rescue(from, thief, &moves, &SOON);
    assert!(got.is_err());
}

// Tokens that lie, take more, or call back

#[test]
fn a_token_that_does_not_move_in_full_undoes_everything() {
    for trick in ["does_nothing", "keeps_a_fee", "takes_more", "gives_more"] {
        let t = setup();
        let bad = t.bad_token(trick);
        assert_eq!(
            t.go(&[(&t.usdc, 100), (&bad, 10)]),
            Err(RescueError::NotInFull),
            "{trick}"
        );
        t.nothing_moved();
        assert_eq!((t.bal(&bad, &t.owner), t.bal(&bad, &t.to)), (100, 0));
    }
    let t = setup();
    let fair = t.bad_token("none");
    assert_eq!(t.go(&[(&t.usdc, 100), (&fair, 10)]), Ok(()));
}

#[test]
fn balances_that_jump_past_the_largest_number_are_refused() {
    let t = setup();
    let bad = t.bad_token("jumps");
    assert_eq!(t.go(&[(&bad, 10)]), Err(RescueError::NotInFull));
    let t = setup();
    let bad = t.bad_token("jumps");
    BadTokenClient::new(&t.e, &bad).give(&t.to, &-5);
    assert_eq!(t.go(&[(&bad, 10)]), Err(RescueError::NotInFull));
    // Careless arithmetic would start again at the smallest number, and see exactly 10 here.
    let t = setup();
    let bad = t.bad_token("old_side_wraps");
    BadTokenClient::new(&t.e, &bad).give(&t.owner, &-100);
    BadTokenClient::new(&t.e, &bad).give(&t.owner, &(i128::MIN + 5));
    assert_eq!(t.go(&[(&bad, 10)]), Err(RescueError::NotInFull));
    let t = setup();
    let bad = t.bad_token("new_side_wraps");
    BadTokenClient::new(&t.e, &bad).give(&t.to, &(i128::MAX - 4));
    assert_eq!(t.go(&[(&bad, 10)]), Err(RescueError::NotInFull));
}

#[test]
fn a_token_that_calls_back_undoes_everything() {
    let t = setup();
    // Everyone approves everything here. Stellar itself lets no contract be called again before it is done.
    t.e.mock_all_auths_allowing_non_root_auth();
    for trick in ["calls_back", "stops_it"] {
        let bad = t.bad_token(trick);
        assert!(!t.works(&[(&bad, 10), (&t.eurc, 50)], SOON), "{trick}");
        t.nothing_moved();
        assert!(!t.c().stopped());
    }
}

#[test]
fn a_token_cannot_take_another_token_that_was_not_approved() {
    let t = setup();
    let bad = t.bad_token("takes_another");
    let m = [(&bad, 10i128)];
    t.approve(&[&t.owner, &t.to], &m, SOON);
    assert!(!t.works(&m, SOON));
    t.nothing_moved();
}

/// An approval already stops this. Here every approval is given, to see the second line of defence.
#[test]
fn a_token_that_takes_another_token_in_the_list_is_noticed() {
    let t = setup();
    t.e.mock_all_auths_allowing_non_root_auth();
    let bad = t.bad_token("takes_another");
    for order in [[(&bad, 10), (&t.usdc, 50)], [(&t.usdc, 50), (&bad, 10)]] {
        assert_eq!(t.go(&order), Err(RescueError::NotInFull));
    }
    t.nothing_moved();
}

#[test]
fn an_address_that_is_no_token_moves_nothing() {
    let t = setup();
    for wrong in [&t.contract, &t.owner, &t.guard] {
        assert!(!t.works(&[(&t.usdc, 100), (wrong, 1)], SOON));
    }
    t.nothing_moved();
}

// The guard

#[test]
fn the_guard_stops_it_for_ever() {
    let t = setup();
    assert!(!t.c().stopped());
    assert_eq!(t.c().guard(), t.guard);
    t.c().stop();
    let want = Stopped {
        guard: t.guard.clone(),
    };
    let told = t.e.events().all().filter_by_contract(&t.contract);
    assert_eq!(told.events(), &[want.to_xdr(&t.e, &t.contract)]);
    assert!(t.c().stopped());
    assert_eq!(t.go(&[(&t.usdc, 1)]), Err(RescueError::Stopped));
    // Stopping it again does not start it.
    t.c().stop();
    assert!(t.c().stopped());
    assert_eq!(t.go(&[(&t.usdc, 1)]), Err(RescueError::Stopped));
    t.nothing_moved();
}

#[test]
fn only_the_guard_can_stop_it() {
    let t = setup();
    let stranger = Address::generate(&t.e);
    let invoke = MockAuthInvoke {
        contract: &t.contract,
        fn_name: "stop",
        args: ().into_val(&t.e),
        sub_invokes: &[],
    };
    t.e.mock_auths(&[]);
    assert!(t.c().try_stop().is_err());
    for address in [&stranger, &t.owner, &t.to] {
        t.e.mock_auths(&[MockAuth {
            address,
            invoke: &invoke,
        }]);
        assert!(t.c().try_stop().is_err());
    }
    assert!(!t.c().stopped());
    t.e.mock_auths(&[MockAuth {
        address: &t.guard,
        invoke: &invoke,
    }]);
    t.c().stop();
    assert!(t.c().stopped());
}

#[test]
fn a_stolen_guard_key_cannot_take_anything() {
    let t = setup();
    StellarAssetClient::new(&t.e, &t.usdc).mint(&t.contract, &70);
    for from in [&t.owner, &t.contract] {
        stranger_tries(&t, from, &t.guard);
    }
    assert_eq!(t.bal(&t.usdc, &t.guard), 0);
    assert_eq!(t.bal(&t.usdc, &t.contract), 70);
    t.nothing_moved();
}

// Asleep on Stellar

#[test]
fn a_contract_that_slept_is_still_stopped_when_it_wakes_up() {
    let t = setup();
    t.c().stop();
    let longest = t.e.ledger().get().max_entry_ttl;
    t.e.ledger().with_mut(|l| l.sequence_number += longest + 1);
    assert!(t.c().stopped());
    assert_eq!(t.go(&[(&t.usdc, 1)]), Err(RescueError::Stopped));
}

// Random input

/// What the rules say about a list, written a second time in the plainest way.
fn allowed(moves: &[(usize, i128)], wait: i64, have: &[i128]) -> bool {
    let mut seen = std::collections::BTreeSet::new();
    (0..=600).contains(&wait)
        && (1..=8).contains(&moves.len())
        && moves
            .iter()
            .all(|(token, amount)| seen.insert(*token) && *amount >= 1 && *amount <= have[*token])
}

/// Few cases by default, so that everybody can run the tests quickly. `PROPTEST_CASES=2000` asks for more.
fn cases() -> proptest::prelude::ProptestConfig {
    let asked = std::env::var("PROPTEST_CASES")
        .ok()
        .and_then(|n| n.parse().ok());
    proptest::prelude::ProptestConfig::with_cases(asked.unwrap_or(48))
}

proptest::proptest! {
    #![proptest_config(cases())]

    /// For any list, any wait and any mix of fair and unfair tokens: all of it moved, or none of it.
    #[test]
    fn all_or_nothing(
        moves in proptest::collection::vec((0usize..10, -2i128..60), 0..10),
        wait in -3i64..606,
        unfair in proptest::option::weighted(0.2, 0usize..10),
        trick in proptest::sample::select(std::vec!["does_nothing", "keeps_a_fee", "takes_more", "gives_more"]),
        stopped in proptest::bool::weighted(0.05),
    ) {
        let t = setup();
        let tokens: std::vec::Vec<Address> = (0..10)
            .map(|i| if unfair == Some(i) { t.bad_token(trick) } else { new_token(&t.e, &t.owner, 50) })
            .collect();
        let have: std::vec::Vec<i128> = tokens.iter().map(|a| t.bal(a, &t.owner)).collect();
        let list: std::vec::Vec<(&Address, i128)> = moves.iter().map(|(i, a)| (&tokens[*i], *a)).collect();
        if stopped { t.c().stop(); }
        // The test tool keeps notes about approvals and pays for them from the same purse.
        t.e.cost_estimate().budget().reset_unlimited();

        let worked = t.works(&list, NOW.saturating_add_signed(wait));

        let want = !stopped && allowed(&moves, wait, &have) && !moves.iter().any(|(i, _)| unfair == Some(*i));
        proptest::prop_assert_eq!(worked, want);
        let mut left = have.clone();
        if worked { for (i, amount) in &moves { left[*i] -= amount; } }
        for (i, token) in tokens.iter().enumerate() {
            proptest::prop_assert_eq!(t.bal(token, &t.owner), left[i]);
            proptest::prop_assert_eq!(t.bal(token, &t.to), have[i] - left[i]);
            proptest::prop_assert_eq!(t.bal(token, &t.contract), 0);
        }
    }

    /// Whoever approves, tokens move only when both wallets approved exactly this.
    #[test]
    fn nobody_moves_anything_without_both(
        owner_says in proptest::bool::ANY, to_says in proptest::bool::ANY,
        approved in 1i128..4, sent in 1i128..4, later in 0u64..2,
    ) {
        let t = setup();
        let who: std::vec::Vec<&Address> = [(owner_says, &t.owner), (to_says, &t.to)]
            .into_iter().filter_map(|(yes, a)| yes.then_some(a)).collect();
        t.approve(&who, &[(&t.usdc, approved)], SOON);
        let worked = t.works(&[(&t.usdc, sent)], SOON + later);
        proptest::prop_assert_eq!(worked, owner_says && to_says && approved == sent && later == 0);
        proptest::prop_assert_eq!(t.bal(&t.usdc, &t.to), if worked { sent } else { 0 });
    }
}
