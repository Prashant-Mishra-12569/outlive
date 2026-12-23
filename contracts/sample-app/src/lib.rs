#![no_std]
//! A sample app: a savings box for test money, on testnet only.
//!
//! It has no website on purpose. The Outlive page uses it to show how a person
//! leaves an app whose site is gone. Every person can take out only what they
//! put in. There is no admin and no upgrade.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, token, Address, Env,
};

const DAY: u32 = 17_280;
const KEEP_BELOW: u32 = 30 * DAY;
const KEEP_FOR: u32 = 170 * DAY;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum BoxError {
    /// An amount must be more than zero.
    BadAmount = 1,
    /// This person has less than that in the box.
    NotEnough = 2,
}

#[contracttype]
enum Key {
    Token,
    Saved(Address),
}

#[contract]
pub struct SampleApp;

#[contractimpl]
impl SampleApp {
    /// The box holds one kind of token, chosen once.
    pub fn __constructor(e: Env, token: Address) {
        e.storage().instance().set(&Key::Token, &token);
    }

    /// Put money into the box.
    pub fn deposit(e: Env, owner: Address, amount: i128) {
        owner.require_auth();
        check_amount(&e, amount);
        save(&e, &owner, Self::saved(e.clone(), owner.clone()) + amount);
        money(&e).transfer(&owner, e.current_contract_address(), &amount);
    }

    /// Take your own money out again. Returns what was paid.
    pub fn withdraw(e: Env, owner: Address, amount: i128) -> i128 {
        owner.require_auth();
        check_amount(&e, amount);
        let left = Self::saved(e.clone(), owner.clone()) - amount;
        if left < 0 {
            panic_with_error!(&e, BoxError::NotEnough);
        }
        save(&e, &owner, left);
        money(&e).transfer(&e.current_contract_address(), &owner, &amount);
        amount
    }

    /// What one person has in the box.
    pub fn saved(e: Env, owner: Address) -> i128 {
        e.storage()
            .persistent()
            .get(&Key::Saved(owner))
            .unwrap_or(0)
    }
}

fn check_amount(e: &Env, amount: i128) {
    if amount < 1 {
        panic_with_error!(e, BoxError::BadAmount);
    }
}

fn money(e: &Env) -> token::Client<'_> {
    let token: Address = e.storage().instance().get(&Key::Token).unwrap();
    token::Client::new(e, &token)
}

fn save(e: &Env, owner: &Address, amount: i128) {
    let key = Key::Saved(owner.clone());
    e.storage().persistent().set(&key, &amount);
    e.storage()
        .persistent()
        .extend_ttl(&key, KEEP_BELOW, KEEP_FOR);
    e.storage().instance().extend_ttl(KEEP_BELOW, KEEP_FOR);
}

#[cfg(test)]
mod test;
