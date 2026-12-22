#![no_std]
//! Outlive Guides: exit instructions that live on-chain, not on a website.
//!
//! A guide is tied to the exact code (wasm hash) of the app it describes. If
//! the app is upgraded, the old guide stops matching by itself. Nobody owns
//! this contract: each author can only write and withdraw their own guides,
//! and readers choose which authors they trust.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, Address,
    Bytes, BytesN, Env, Executable,
};

pub const MAX_GUIDE_BYTES: u32 = 4_096;
const DAY: u32 = 17_280;
const KEEP_BELOW: u32 = 30 * DAY;
const KEEP_FOR: u32 = 170 * DAY;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum GuideError {
    /// The guide is empty or larger than `MAX_GUIDE_BYTES`.
    BadSize = 1,
    /// This author has no guide for this code.
    NotFound = 2,
    /// The address is not a contract with its own code.
    NotAContract = 3,
    /// The new version must be exactly one above the current version.
    WrongVersion = 4,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Guide {
    pub version: u32,
    /// Ledger time of the last change.
    pub updated: u64,
    /// Compact JSON, described in docs/guide-format.md.
    pub body: Bytes,
}

#[contracttype]
pub enum Key {
    Guide(BytesN<32>, Address),
}

#[contractevent]
#[derive(Clone, Debug)]
pub struct Published {
    #[topic]
    pub code: BytesN<32>,
    #[topic]
    pub author: Address,
    pub version: u32,
}

#[contractevent]
#[derive(Clone, Debug)]
pub struct Withdrawn {
    #[topic]
    pub code: BytesN<32>,
    #[topic]
    pub author: Address,
}

#[contract]
pub struct OutliveGuides;

#[contractimpl]
impl OutliveGuides {
    /// Add or replace your own guide. `version` starts at 1 and goes up by 1,
    /// so two editors can never silently overwrite each other.
    pub fn publish(e: Env, author: Address, code: BytesN<32>, version: u32, body: Bytes) {
        author.require_auth();
        if body.is_empty() || body.len() > MAX_GUIDE_BYTES {
            panic_with_error!(&e, GuideError::BadSize);
        }
        let key = Key::Guide(code.clone(), author.clone());
        let store = e.storage().persistent();
        let current = store.get::<_, Guide>(&key).map_or(0, |g| g.version);
        if version != current + 1 {
            panic_with_error!(&e, GuideError::WrongVersion);
        }
        store.set(
            &key,
            &Guide {
                version,
                updated: e.ledger().timestamp(),
                body,
            },
        );
        store.extend_ttl(&key, KEEP_BELOW, KEEP_FOR);
        e.storage().instance().extend_ttl(KEEP_BELOW, KEEP_FOR);
        Published {
            code,
            author,
            version,
        }
        .publish(&e);
    }

    /// Take back your own guide, for example when it turns out to be wrong.
    pub fn withdraw(e: Env, author: Address, code: BytesN<32>) {
        author.require_auth();
        let key = Key::Guide(code.clone(), author.clone());
        if !e.storage().persistent().has(&key) {
            panic_with_error!(&e, GuideError::NotFound);
        }
        e.storage().persistent().remove(&key);
        Withdrawn { code, author }.publish(&e);
    }

    /// Read a guide by code hash.
    pub fn get(e: Env, author: Address, code: BytesN<32>) -> Guide {
        e.storage()
            .persistent()
            .get(&Key::Guide(code, author))
            .unwrap_or_else(|| panic_with_error!(&e, GuideError::NotFound))
    }

    /// Read the guide that fits the code `app` runs right now. After an
    /// upgrade this fails with `NotFound` instead of returning old advice.
    pub fn guide_for(e: Env, author: Address, app: Address) -> Guide {
        match app.executable() {
            Some(Executable::Wasm(code)) => Self::get(e, author, code),
            _ => panic_with_error!(&e, GuideError::NotAContract),
        }
    }

    /// Anyone can pay to keep a guide alive longer.
    pub fn keep_alive(e: Env, author: Address, code: BytesN<32>) {
        let key = Key::Guide(code, author);
        if !e.storage().persistent().has(&key) {
            panic_with_error!(&e, GuideError::NotFound);
        }
        e.storage()
            .persistent()
            .extend_ttl(&key, KEEP_FOR, KEEP_FOR);
        e.storage().instance().extend_ttl(KEEP_FOR, KEEP_FOR);
    }
}

#[cfg(test)]
mod test;
