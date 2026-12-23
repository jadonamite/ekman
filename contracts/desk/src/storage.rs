//! Contract state. Calls here never extend rent: anyone can extend or restore the
//! entries with a separate transaction.

use ekman_interfaces::{Calendar, Order};
use soroban_sdk::{contracttype, Address, Env, Vec};

/// How many recent orders are listed per investor.
const ORDERS_LISTED: u32 = 40;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Admin,
    Cash,
    Share,
    Calendar,
    LatestNav,
    NextOrderId,
    Opened,
    Nav(u64),
    Order(u64),
    InvestorOrders(Address),
}

pub fn set_config(
    env: &Env,
    admin: &Address,
    cash: &Address,
    share: &Address,
    calendar: &Calendar,
    first_nav: i128,
) {
    let inst = env.storage().instance();
    inst.set(&DataKey::Admin, admin);
    inst.set(&DataKey::Cash, cash);
    inst.set(&DataKey::Share, share);
    inst.set(&DataKey::Calendar, calendar);
    inst.set(&DataKey::LatestNav, &first_nav);
    inst.set(&DataKey::NextOrderId, &1u64);
    inst.set(&DataKey::Opened, &false);
}

pub fn admin(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Admin).unwrap()
}

pub fn cash(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Cash).unwrap()
}

pub fn share(env: &Env) -> Address {
    env.storage().instance().get(&DataKey::Share).unwrap()
}

pub fn calendar(env: &Env) -> Calendar {
    env.storage().instance().get(&DataKey::Calendar).unwrap()
}

pub fn latest_nav(env: &Env) -> i128 {
    env.storage().instance().get(&DataKey::LatestNav).unwrap()
}

pub fn set_latest_nav(env: &Env, nav: i128) {
    env.storage().instance().set(&DataKey::LatestNav, &nav);
}

pub fn is_opened(env: &Env) -> bool {
    env.storage()
        .instance()
        .get(&DataKey::Opened)
        .unwrap_or(false)
}

pub fn set_opened(env: &Env, opened: bool) {
    env.storage().instance().set(&DataKey::Opened, &opened);
}

pub fn allocate_order_id(env: &Env) -> u64 {
    let inst = env.storage().instance();
    let id: u64 = inst.get(&DataKey::NextOrderId).unwrap_or(1);
    inst.set(&DataKey::NextOrderId, &(id + 1));
    id
}

pub fn nav_for(env: &Env, day: u64) -> Option<i128> {
    let key = DataKey::Nav(day);
    env.storage().persistent().get(&key)
}

pub fn set_nav_for(env: &Env, day: u64, nav: i128) {
    let key = DataKey::Nav(day);
    env.storage().persistent().set(&key, &nav);
}

pub fn get_order(env: &Env, order_id: u64) -> Option<Order> {
    let key = DataKey::Order(order_id);
    env.storage().persistent().get(&key)
}

pub fn set_order(env: &Env, order: &Order) {
    let key = DataKey::Order(order.id);
    env.storage().persistent().set(&key, order);
}

/// Latest order ids for an investor, oldest first.
pub fn investor_order_ids(env: &Env, investor: &Address) -> Vec<u64> {
    let key = DataKey::InvestorOrders(investor.clone());
    env.storage()
        .persistent()
        .get(&key)
        .unwrap_or_else(|| Vec::new(env))
}

pub fn append_investor_order_id(env: &Env, investor: &Address, order_id: u64) {
    let key = DataKey::InvestorOrders(investor.clone());
    let mut ids = investor_order_ids(env, investor);
    if ids.len() >= ORDERS_LISTED {
        ids.pop_front();
    }
    ids.push_back(order_id);
    env.storage().persistent().set(&key, &ids);
}
