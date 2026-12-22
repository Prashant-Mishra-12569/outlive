#![no_std]
//! Outlive Exit: move everything out in one signature, or move nothing.
//!
//! The contract holds no money, stores nothing, has no admin and cannot be
//! upgraded. It runs the calls the owner signed, then checks that the
//! destination really received at least what the owner was promised.

use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, panic_with_error, token,
    Address, Env, InvokeError, Symbol, Val, Vec,
};

/// Upper bounds keep one exit well inside network limits.
pub const MAX_CALLS: u32 = 12;
pub const MAX_FLOORS: u32 = 8;

/// Functions an exit never needs. The floors below are the real protection;
/// this list stops the most common ways a rescue could be turned into a trap.
const BLOCKED: [&str; 10] = [
    "approve",
    "increase_allowance",
    "set_admin",
    "set_authorized",
    "upgrade",
    "execute",
    "add_signer",
    "remove_signer",
    "add_context_rule",
    "remove_context_rule",
];

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ExitError {
    /// The signed deadline has passed.
    Expired = 1,
    /// No calls, or more than `MAX_CALLS`.
    BadCalls = 2,
    /// No floors, more than `MAX_FLOORS`, a repeated token, or a floor below 1.
    BadFloors = 3,
    /// A call uses a function an exit must never use.
    BlockedFunction = 4,
    /// A required call failed.
    CallFailed = 5,
    /// The destination received less than promised.
    BelowFloor = 6,
    /// The destination cannot be this contract.
    BadDestination = 7,
}

/// One step of the exit.
#[contracttype]
#[derive(Clone, Debug)]
pub struct Call {
    pub contract: Address,
    pub function: Symbol,
    pub args: Vec<Val>,
    /// When false, a failure is skipped and the other steps still run.
    pub required: bool,
}

/// The least the destination must receive of one token.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Floor {
    pub token: Address,
    pub min: i128,
}

/// What the destination actually received of one token.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Received {
    pub token: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug)]
pub struct Exited {
    #[topic]
    pub owner: Address,
    #[topic]
    pub to: Address,
    pub received: Vec<Received>,
    /// How many optional steps were skipped.
    pub skipped: u32,
}

#[contract]
pub struct OutliveExit;

#[contractimpl]
impl OutliveExit {
    /// Run `calls` for `owner` and make sure `to` gains at least every floor.
    ///
    /// Both sides sign: the owner approves the exact calls, and the destination
    /// proves someone controls it, so money cannot go to a mistyped address.
    pub fn exit(
        e: Env,
        owner: Address,
        to: Address,
        calls: Vec<Call>,
        floors: Vec<Floor>,
        deadline: u64,
    ) -> Vec<Received> {
        if e.ledger().timestamp() > deadline {
            panic_with_error!(&e, ExitError::Expired);
        }
        if to == e.current_contract_address() {
            panic_with_error!(&e, ExitError::BadDestination);
        }
        check_calls(&e, &calls);
        check_floors(&e, &floors);

        owner.require_auth();
        if to != owner {
            to.require_auth();
        }

        let mut before: Vec<i128> = Vec::new(&e);
        for f in floors.iter() {
            before.push_back(token::Client::new(&e, &f.token).balance(&to));
        }

        let mut skipped = 0u32;
        for c in calls.iter() {
            let ran = e
                .try_invoke_contract::<Val, InvokeError>(&c.contract, &c.function, c.args.clone())
                .is_ok();
            if !ran {
                if c.required {
                    panic_with_error!(&e, ExitError::CallFailed);
                }
                skipped += 1;
            }
        }

        let mut received: Vec<Received> = Vec::new(&e);
        for (f, old) in floors.iter().zip(before.iter()) {
            let now = token::Client::new(&e, &f.token).balance(&to);
            let amount = now.checked_sub(old).unwrap_or(0);
            if amount < f.min {
                panic_with_error!(&e, ExitError::BelowFloor);
            }
            received.push_back(Received {
                token: f.token,
                amount,
            });
        }

        Exited {
            owner,
            to,
            received: received.clone(),
            skipped,
        }
        .publish(&e);
        received
    }
}

fn check_calls(e: &Env, calls: &Vec<Call>) {
    if calls.is_empty() || calls.len() > MAX_CALLS {
        panic_with_error!(e, ExitError::BadCalls);
    }
    for c in calls.iter() {
        for name in BLOCKED {
            if c.function == Symbol::new(e, name) {
                panic_with_error!(e, ExitError::BlockedFunction);
            }
        }
    }
}

fn check_floors(e: &Env, floors: &Vec<Floor>) {
    if floors.is_empty() || floors.len() > MAX_FLOORS {
        panic_with_error!(e, ExitError::BadFloors);
    }
    for (i, f) in floors.iter().enumerate() {
        if f.min < 1 {
            panic_with_error!(e, ExitError::BadFloors);
        }
        for other in floors.iter().skip(i + 1) {
            if other.token == f.token {
                panic_with_error!(e, ExitError::BadFloors);
            }
        }
    }
}

#[cfg(test)]
mod test;
