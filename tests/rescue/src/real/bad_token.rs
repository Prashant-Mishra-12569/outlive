//! A bad token stands in the approved list and uses its moment inside the rescue to attack another
//! token of the list. Nothing is pretended: real wallet codes, real signatures, the finished contract.
use super::*;
use soroban_sdk::{contract, contractimpl, contracttype, InvokeError, MuxedAddress};

#[contracttype]
#[derive(Clone)]
pub struct Plan {
    trick: Symbol,
    victim: Address,
    thief: Address,
    from: Address,
    to: Address,
    /// Go on as if nothing had happened when the attack is refused.
    hide: bool,
    /// Attack when somebody asks for a balance, not in the transfer.
    in_balance: bool,
}

#[contract]
pub struct BadToken;
#[contractimpl]
impl BadToken {
    pub fn plan(e: Env, plan: Plan) {
        e.storage().instance().set(&0u32, &plan);
    }
    pub fn give(e: Env, to: Address, amount: i128) {
        let had = Self::holds(e.clone(), to.clone());
        e.storage().persistent().set(&to, &(had + amount));
    }
    pub fn holds(e: Env, id: Address) -> i128 {
        e.storage().persistent().get(&id).unwrap_or(0)
    }
    pub fn balance(e: Env, id: Address) -> i128 {
        attack(&e, true);
        Self::holds(e, id)
    }
    pub fn transfer(e: Env, from: Address, to: MuxedAddress, amount: i128) {
        attack(&e, false);
        Self::give(e.clone(), from, -amount);
        Self::give(e, to.address(), amount);
    }
}

fn attack(e: &Env, in_balance: bool) {
    let p: Plan = e.storage().instance().get(&0u32).unwrap();
    if p.in_balance != in_balance {
        return;
    }
    let is = |name: &str| p.trick == Symbol::new(e, name);
    let (function, args): (&str, Vec<Val>) = if is("same_transfer") {
        ("transfer", (&p.from, &p.to, 50i128).into_val(e))
    } else if is("to_the_thief") {
        ("transfer", (&p.from, &p.thief, 50i128).into_val(e))
    } else if is("from_the_new_wallet") {
        ("transfer", (&p.to, &p.thief, 1i128).into_val(e))
    } else if is("allowance") {
        let until = e.ledger().sequence() + 100;
        ("approve", (&p.from, &p.thief, 50i128, until).into_val(e))
    } else if is("burn") {
        ("burn", (&p.from, 50i128).into_val(e))
    } else {
        return;
    };
    let function = Symbol::new(e, function);
    if p.hide {
        let _ = e.try_invoke_contract::<Val, InvokeError>(&p.victim, &function, args);
    } else {
        let _: Val = e.invoke_contract(&p.victim, &function, args);
    }
}

/// Whatever it does with the approvals of the other tokens: the thief gets nothing, and either
/// everything arrives or nothing moves.
#[test]
fn a_bad_token_in_the_list_never_makes_a_thief_richer() {
    let tricks = [
        "nothing",
        "same_transfer",
        "to_the_thief",
        "from_the_new_wallet",
        "allowance",
        "burn",
    ];
    let (mut arrived, mut undone) = (0, 0);
    for code in WALLETS {
        for trick in tricks {
            for (hide, in_balance) in [(false, false), (true, false), (false, true), (true, true)] {
                // Before, between and after the good tokens.
                for place in 0..3usize {
                    let w = world(code);
                    let e = &w.e;
                    let thief = account(e, 66);
                    accept(e, b"USDC", &w.issuer, &thief);
                    let bad = e.register(BadToken, ());
                    let token = BadTokenClient::new(e, &bad);
                    token.give(&w.old, &10);
                    token.plan(&Plan {
                        trick: Symbol::new(e, trick),
                        victim: w.usdc.clone(),
                        thief: thief.address.clone(),
                        from: w.old.clone(),
                        to: w.new.address.clone(),
                        hide,
                        in_balance,
                    });
                    let mut ask = w.ask();
                    ask.moves.insert(place, (bad.clone(), 10));
                    let worked = w.send(&ask, &[w.old_approves(&ask), w.new_approves(&ask)]);

                    assert_eq!(w.has(&w.usdc, &thief.address), 0, "{trick}");
                    let usdc = TokenClient::new(e, &w.usdc);
                    assert_eq!(usdc.allowance(&w.old, &thief.address), 0, "{trick}");
                    if worked {
                        w.all_arrived();
                        arrived += 1;
                    } else {
                        w.nothing_moved(trick);
                        undone += 1;
                    }
                    assert_eq!(token.holds(&w.new.address), if worked { 10 } else { 0 });
                    if trick == "nothing" {
                        assert!(worked, "without a trick this rescue must work");
                    }
                }
            }
        }
    }
    assert!(arrived > 0 && undone > 0, "{arrived} {undone}");
}

/// The transfers inside the approval are worth nothing without the rescue around them.
#[test]
fn the_transfers_of_an_approval_do_not_work_alone() {
    for code in WALLETS {
        let w = world(code);
        let approval = [w.old_approves(&w.ask())].to_vec();
        w.e.host().set_authorization_entries(approval).unwrap();
        let usdc = TokenClient::new(&w.e, &w.usdc);
        assert!(usdc.try_transfer(&w.old, &w.new.address, &50).is_err());
        w.nothing_moved("the transfer alone");
    }
}
