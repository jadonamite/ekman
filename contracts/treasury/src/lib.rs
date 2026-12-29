#![no_std]
//! Holds a business's payout cash, keeps enough for the payouts due soon, and
//! moves the rest into a tokenized fund around its cut-off and settlement delay.

mod desk;
mod planner;
mod storage;
#[cfg(test)]
extern crate std;
#[cfg(test)]
mod test;
mod types;

pub use types::*;

use ekman_interfaces::{FundDeskClient, Order, OrderStatus, Side};
use soroban_sdk::{
    contract, contractevent, contractimpl, panic_with_error, token::TokenClient, Address, Env, Vec,
};

const MAX_PAYOUTS: u32 = 50;
const MAX_ORDERS: u32 = 10;
/// Order slots subscriptions cannot use, so a redemption always has room.
const REDEEM_SLOTS: u32 = 4;

#[contractevent]
pub struct Swept {
    pub action: Action,
    pub amount: i128,
    pub order_id: u64,
}

#[contractevent]
pub struct PayoutPaid {
    #[topic]
    pub payee: Address,
    pub id: u64,
    pub amount: i128,
}

#[contractevent]
pub struct PayoutAdded {
    #[topic]
    pub payee: Address,
    pub id: u64,
    pub amount: i128,
    pub due: u64,
}

#[contractevent]
pub struct PayoutCancelled {
    pub id: u64,
}

#[contractevent]
pub struct Withdrawn {
    #[topic]
    pub to: Address,
    pub amount: i128,
}

#[contractevent]
pub struct PolicyChanged {
    pub policy: Policy,
}

#[contractevent]
pub struct PauseChanged {
    pub paused: bool,
}

#[contractevent]
pub struct InvestingChanged {
    pub investing: bool,
}

#[contract]
pub struct Treasury;

#[contractimpl]
impl Treasury {
    pub fn __constructor(
        env: Env,
        owner: Address,
        cash: Address,
        share: Address,
        desk: Address,
        policy: Policy,
    ) {
        check_policy(&env, &policy);
        let config = Config {
            owner,
            cash,
            share,
            desk,
        };
        storage::init(&env, &config, &policy);
    }

    /// Schedules a payment. Check `plan` afterwards to see if it can be met on time, and
    /// call `sweep` in the same session: a redemption it needs may have to beat today's cut-off.
    pub fn add_payout(env: Env, payee: Address, amount: i128, due: u64) -> u64 {
        owner_only(&env);
        if amount <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        if due <= env.ledger().timestamp() {
            panic_with_error!(&env, Error::DueInPast);
        }
        if payee == env.current_contract_address() {
            panic_with_error!(&env, Error::InvalidPayee);
        }
        let mut payouts = storage::payouts(&env);
        if payouts.len() >= MAX_PAYOUTS {
            panic_with_error!(&env, Error::TooManyPayouts);
        }
        let id = storage::next_payout_id(&env);
        let at = payouts
            .iter()
            .position(|p| p.due > due)
            .map_or(payouts.len(), |i| i as u32);
        payouts.insert(
            at,
            Payout {
                id,
                payee: payee.clone(),
                amount,
                due,
            },
        );
        storage::set_payouts(&env, &payouts);
        storage::log(&env, Kind::PayoutAdded, amount, id);
        PayoutAdded {
            payee,
            id,
            amount,
            due,
        }
        .publish(&env);
        id
    }

    pub fn cancel_payout(env: Env, id: u64) {
        owner_only(&env);
        let payout = take_payout(&env, id, false);
        storage::log(&env, Kind::PayoutCancelled, payout.amount, id);
        PayoutCancelled { id }.publish(&env);
    }

    pub fn set_policy(env: Env, policy: Policy) {
        owner_only(&env);
        check_policy(&env, &policy);
        storage::set_policy(&env, &policy);
        PolicyChanged { policy }.publish(&env);
    }

    /// Stops sweeps and payouts. Owner calls keep working.
    pub fn set_paused(env: Env, paused: bool) {
        owner_only(&env);
        storage::set_paused(&env, paused);
        PauseChanged { paused }.publish(&env);
    }

    pub fn withdraw(env: Env, to: Address, amount: i128) {
        owner_only(&env);
        if amount <= 0 {
            panic_with_error!(&env, Error::InvalidAmount);
        }
        send_cash(&env, &to, amount);
        storage::log(&env, Kind::Withdrawn, amount, 0);
        Withdrawn { to, amount }.publish(&env);
    }

    /// Asks the fund for everything back and stops investing, so the cash stays in the
    /// treasury until `set_investing(true)`. Payouts keep being paid. Returns the order
    /// placed, or nothing when there are no shares to redeem yet.
    pub fn redeem_all(env: Env) -> Option<Order> {
        owner_only(&env);
        storage::set_investing(&env, false);
        InvestingChanged { investing: false }.publish(&env);
        let config = storage::config(&env);
        desk::settle_due(&env, &config);
        let shares = balance(&env, &config.share);
        if shares == 0 || storage::orders(&env).len() >= MAX_ORDERS {
            return None;
        }
        Some(desk::redeem(&env, &config, shares))
    }

    /// Lets spare cash move into the fund again, or keeps it in the treasury.
    pub fn set_investing(env: Env, investing: bool) {
        owner_only(&env);
        storage::set_investing(&env, investing);
        InvestingChanged { investing }.publish(&env);
    }

    /// Settles orders that are due without placing new ones. Anyone may call, paused or not,
    /// so money on its way back from the fund is never stuck.
    pub fn settle(env: Env) {
        desk::settle_due(&env, &storage::config(&env));
    }

    /// Settles orders that are due, then carries out the current plan. Anyone may call.
    pub fn sweep(env: Env) -> Plan {
        if storage::paused(&env) {
            panic_with_error!(&env, Error::Paused);
        }
        let config = storage::config(&env);
        desk::settle_due(&env, &config);
        let plan = make_plan(&env, &config);
        let order = match plan.action {
            Action::Hold => None,
            Action::Subscribe => Some(desk::subscribe(&env, &config, plan.amount)),
            Action::Redeem => Some(desk::redeem(&env, &config, plan.amount)),
        };
        if let Some(order) = order {
            Swept {
                action: plan.action,
                amount: plan.amount,
                order_id: order.id,
            }
            .publish(&env);
        }
        plan
    }

    /// Pays a payout that is due, to its stored payee. Anyone may call.
    pub fn pay(env: Env, id: u64) {
        if storage::paused(&env) {
            panic_with_error!(&env, Error::Paused);
        }
        let payout = take_payout(&env, id, true);
        send_cash(&env, &payout.payee, payout.amount);
        storage::log(&env, Kind::Paid, payout.amount, id);
        PayoutPaid {
            payee: payout.payee,
            id,
            amount: payout.amount,
        }
        .publish(&env);
    }

    /// What `sweep` would do now, apart from settling orders first.
    pub fn plan(env: Env) -> Plan {
        make_plan(&env, &storage::config(&env))
    }

    pub fn payouts(env: Env) -> Vec<Payout> {
        storage::payouts(&env)
    }

    pub fn history(env: Env) -> Vec<Entry> {
        storage::history(&env)
    }

    pub fn open_orders(env: Env) -> Vec<Order> {
        let desk = FundDeskClient::new(&env, &storage::config(&env).desk);
        let mut orders = Vec::new(&env);
        for id in storage::orders(&env).iter() {
            orders.push_back(desk.order(&id));
        }
        orders
    }

    pub fn policy(env: Env) -> Policy {
        storage::policy(&env)
    }

    pub fn paused(env: Env) -> bool {
        storage::paused(&env)
    }

    pub fn investing(env: Env) -> bool {
        storage::investing(&env)
    }

    pub fn config(env: Env) -> Config {
        storage::config(&env)
    }
}

fn owner_only(env: &Env) {
    storage::config(env).owner.require_auth();
}

fn check_policy(env: &Env, policy: &Policy) {
    if policy.margin < 0 || policy.min_sweep <= 0 {
        panic_with_error!(env, Error::InvalidPolicy);
    }
}

fn balance(env: &Env, token: &Address) -> i128 {
    TokenClient::new(env, token).balance(&env.current_contract_address())
}

fn send_cash(env: &Env, to: &Address, amount: i128) {
    let cash = storage::config(env).cash;
    if balance(env, &cash) < amount {
        panic_with_error!(env, Error::InsufficientCash);
    }
    TokenClient::new(env, &cash).transfer(&env.current_contract_address(), to, &amount);
}

/// Removes a payout from the schedule and returns it.
fn take_payout(env: &Env, id: u64, must_be_due: bool) -> Payout {
    let mut payouts = storage::payouts(env);
    let Some(at) = payouts.iter().position(|p| p.id == id) else {
        panic_with_error!(env, Error::PayoutNotFound);
    };
    let payout = payouts.get_unchecked(at as u32);
    if must_be_due && env.ledger().timestamp() < payout.due {
        panic_with_error!(env, Error::NotDue);
    }
    payouts.remove(at as u32);
    storage::set_payouts(env, &payouts);
    payout
}

fn make_plan(env: &Env, config: &Config) -> Plan {
    let desk = FundDeskClient::new(env, &config.desk);
    let now = env.ledger().timestamp();
    let nav = desk.nav();
    let allowed = desk.is_allowed(&env.current_contract_address());
    let next_cutoff = desk.next_cutoff(&now);
    let settles_if_now = desk.settlement_for(&now);

    let ids = storage::orders(env);
    let mut inflows = [planner::Inflow { at: 0, amount: 0 }; MAX_ORDERS as usize];
    let mut count = 0;
    let mut pending_cash_in = 0i128;
    let mut pending_subscriptions = 0i128;
    for id in ids.iter() {
        let order = desk.order(&id);
        if order.status != OrderStatus::Pending {
            continue;
        }
        // Once its dealing day is priced, an order no longer follows the NAV.
        let struck = desk.nav_for(&order.dealing_day).unwrap_or(nav);
        // An order that is overdue can settle now at the earliest.
        let settles = order.settles_at.max(now);
        inflows[count] = match order.side {
            Side::Redeem => {
                let value = or_panic(env, planner::value_of(order.amount_in, struck));
                pending_cash_in += value;
                planner::Inflow {
                    at: settles,
                    amount: value,
                }
            }
            Side::Subscribe => {
                pending_subscriptions += order.amount_in;
                let shares = or_panic(env, planner::shares_bought(order.amount_in, struck));
                planner::Inflow {
                    // Refunded at settlement if not allowed, otherwise redeemable from then.
                    at: if allowed {
                        desk.settlement_for(&settles)
                    } else {
                        settles
                    },
                    amount: if allowed {
                        or_panic(env, planner::value_of(shares, nav))
                    } else {
                        order.amount_in
                    },
                }
            }
        };
        count += 1;
    }

    let result = planner::plan(&planner::Inputs {
        now,
        policy: &storage::policy(env),
        payouts: &storage::payouts(env),
        cash: balance(env, &config.cash),
        shares: balance(env, &config.share),
        nav,
        allowed,
        paused: storage::paused(env),
        investing: storage::investing(env),
        pending_cash_in,
        pending_subscriptions,
        inflows: &inflows[..count],
        can_subscribe: ids.len() < MAX_ORDERS - REDEEM_SLOTS,
        can_redeem: ids.len() < MAX_ORDERS,
        next_cutoff,
        settles_if_now,
        settles_if_missed: desk.settlement_for(&next_cutoff),
        round_trip: desk.settlement_for(&settles_if_now),
    });
    or_panic(env, result)
}

fn or_panic<T>(env: &Env, result: Result<T, Error>) -> T {
    match result {
        Ok(value) => value,
        Err(error) => panic_with_error!(env, error),
    }
}
