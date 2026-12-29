//! Contract state. Calls here never extend rent: anyone can extend or restore the
//! entries with a separate transaction, so a rent bill cannot block a sweep or a payout.

use soroban_sdk::{contracttype, Env, Vec};

use crate::types::{Config, Entry, Kind, Payout, Policy};

const HISTORY_LEN: u32 = 40;

#[contracttype]
enum Key {
    Config,
    Policy,
    Paused,
    Investing,
    NextPayout,
    Payouts,
    Orders,
    History,
}

pub fn init(env: &Env, config: &Config, policy: &Policy) {
    env.storage().instance().set(&Key::Config, config);
    set_policy(env, policy);
}

pub fn config(env: &Env) -> Config {
    env.storage().instance().get(&Key::Config).unwrap()
}

pub fn policy(env: &Env) -> Policy {
    env.storage().instance().get(&Key::Policy).unwrap()
}

pub fn set_policy(env: &Env, policy: &Policy) {
    env.storage().instance().set(&Key::Policy, policy);
}

pub fn paused(env: &Env) -> bool {
    env.storage().instance().get(&Key::Paused).unwrap_or(false)
}

pub fn set_paused(env: &Env, paused: bool) {
    env.storage().instance().set(&Key::Paused, &paused);
}

/// Whether spare cash may move into the fund. Off after the owner redeems everything.
pub fn investing(env: &Env) -> bool {
    env.storage()
        .instance()
        .get(&Key::Investing)
        .unwrap_or(true)
}

pub fn set_investing(env: &Env, investing: bool) {
    env.storage().instance().set(&Key::Investing, &investing);
}

/// Returns a new payout id, starting at 1.
pub fn next_payout_id(env: &Env) -> u64 {
    let id: u64 = env.storage().instance().get(&Key::NextPayout).unwrap_or(1);
    env.storage().instance().set(&Key::NextPayout, &(id + 1));
    id
}

/// Unpaid payouts, earliest due first.
pub fn payouts(env: &Env) -> Vec<Payout> {
    let stored = env.storage().persistent().get(&Key::Payouts);
    stored.unwrap_or_else(|| Vec::new(env))
}

pub fn set_payouts(env: &Env, payouts: &Vec<Payout>) {
    env.storage().persistent().set(&Key::Payouts, payouts);
}

/// Ids of desk orders that have not settled.
pub fn orders(env: &Env) -> Vec<u64> {
    let stored = env.storage().persistent().get(&Key::Orders);
    stored.unwrap_or_else(|| Vec::new(env))
}

pub fn set_orders(env: &Env, orders: &Vec<u64>) {
    env.storage().persistent().set(&Key::Orders, orders);
}

pub fn history(env: &Env) -> Vec<Entry> {
    let stored = env.storage().persistent().get(&Key::History);
    stored.unwrap_or_else(|| Vec::new(env))
}

/// Appends to the history and drops the oldest entry once it is full.
pub fn log(env: &Env, kind: Kind, amount: i128, id: u64) {
    let mut entries = history(env);
    if entries.len() >= HISTORY_LEN {
        entries.pop_front();
    }
    entries.push_back(Entry {
        at: env.ledger().timestamp(),
        kind,
        amount,
        id,
    });
    env.storage().persistent().set(&Key::History, &entries);
}
