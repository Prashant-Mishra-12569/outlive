#![no_std]
//! Outlive Rescue: move tokens from an old wallet to a new one, all or nothing.
//!
//! A caller chooses tokens and amounts, never a function. The only call that
//! can move something is `transfer(owner, to, amount)`, and both wallets must
//! approve it.
//!
//! The contract holds no money and its code can never change. One key exists:
//! the guard can stop new rescues, forever. The guard cannot move money, change
//! anything else, or start the contract again.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error,
    token::TokenClient, Address, Env, Vec,
};

/// Keeps one rescue well inside the limits of the network.
pub const MAX_MOVES: u32 = 8;
/// A rescue must be used within 10 minutes. This is the longest wait, in seconds.
pub const MAX_WAIT: u64 = 600;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum RescueError {
    /// The guard has stopped this contract. It will never work again.
    Stopped = 1,
    /// The deadline has passed.
    Expired = 2,
    /// The deadline is more than `MAX_WAIT` seconds away.
    DeadlineTooFar = 3,
    /// Both wallets are the same, or one of them is this contract.
    BadWallet = 4,
    /// No moves, or more than `MAX_MOVES`.
    BadMoves = 5,
    /// The same token is in the list twice.
    RepeatedToken = 6,
    /// An amount is below 1.
    BadAmount = 7,
    /// A token did not move in full: not everything left the old wallet, or
    /// not everything reached the new one.
    NotInFull = 8,
}

/// One token, and how much of it to move. Nothing else can be asked for.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Move {
    pub token: Address,
    pub amount: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
enum Key {
    Guard,
    Stopped,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Rescued {
    #[topic]
    pub owner: Address,
    #[topic]
    pub to: Address,
    pub moves: Vec<Move>,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Stopped {
    #[topic]
    pub guard: Address,
}

#[contract]
pub struct OutliveRescue;

#[contractimpl]
impl OutliveRescue {
    /// `guard` is the one address that can stop this contract. It is set once.
    pub fn __constructor(e: Env, guard: Address) {
        e.storage().instance().set(&Key::Guard, &guard);
    }

    /// Moves every token in full from `owner` to `to`, or moves nothing.
    ///
    /// Both approve: the owner this exact list, and the new wallet to show that
    /// someone holds its key. So tokens cannot go to a mistyped address.
    pub fn rescue(e: Env, owner: Address, to: Address, moves: Vec<Move>, deadline: u64) {
        if Self::stopped(e.clone()) {
            panic_with_error!(&e, RescueError::Stopped);
        }
        let now = e.ledger().timestamp();
        if deadline < now {
            panic_with_error!(&e, RescueError::Expired);
        }
        if deadline - now > MAX_WAIT {
            panic_with_error!(&e, RescueError::DeadlineTooFar);
        }
        let this = e.current_contract_address();
        if owner == to || owner == this || to == this {
            panic_with_error!(&e, RescueError::BadWallet);
        }
        check_moves(&e, &moves);

        owner.require_auth();
        to.require_auth();

        let before = balances(&e, &moves, &owner, &to);
        for m in moves.iter() {
            TokenClient::new(&e, &m.token).transfer(&owner, &to, &m.amount);
        }
        let after = balances(&e, &moves, &owner, &to);
        for (m, (had, now)) in moves.iter().zip(before.iter().zip(after.iter())) {
            let left = had.0.checked_sub(now.0);
            let arrived = now.1.checked_sub(had.1);
            if left != Some(m.amount) || arrived != Some(m.amount) {
                panic_with_error!(&e, RescueError::NotInFull);
            }
        }
        Rescued { owner, to, moves }.publish(&e);
    }

    /// Stops new rescues, forever. Only the guard can do this, and nothing can undo it.
    pub fn stop(e: Env) {
        let guard = Self::guard(e.clone());
        guard.require_auth();
        e.storage().instance().set(&Key::Stopped, &true);
        Stopped { guard }.publish(&e);
    }

    /// Has the guard stopped this contract?
    pub fn stopped(e: Env) -> bool {
        e.storage().instance().has(&Key::Stopped)
    }

    /// The address that can stop this contract, and do nothing else.
    pub fn guard(e: Env) -> Address {
        e.storage().instance().get(&Key::Guard).unwrap()
    }
}

/// What both wallets hold of every token: (old wallet, new wallet).
fn balances(e: &Env, moves: &Vec<Move>, owner: &Address, to: &Address) -> Vec<(i128, i128)> {
    let mut all = Vec::new(e);
    for m in moves.iter() {
        let token = TokenClient::new(e, &m.token);
        all.push_back((token.balance(owner), token.balance(to)));
    }
    all
}

fn check_moves(e: &Env, moves: &Vec<Move>) {
    if moves.is_empty() || moves.len() > MAX_MOVES {
        panic_with_error!(e, RescueError::BadMoves);
    }
    for (i, m) in moves.iter().enumerate() {
        if m.amount < 1 {
            panic_with_error!(e, RescueError::BadAmount);
        }
        if moves.iter().skip(i + 1).any(|other| other.token == m.token) {
            panic_with_error!(e, RescueError::RepeatedToken);
        }
    }
}

#[cfg(test)]
mod test;
