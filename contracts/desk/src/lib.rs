#![no_std]

mod admin;
mod calendar;
mod error;
mod events;
mod orders;
mod storage;

pub use error::DeskError;

use ekman_interfaces::{Calendar, Order};
use soroban_sdk::{contract, contractimpl, Address, Env, Vec};

#[contract]
pub struct Desk;

#[contractimpl]
impl Desk {
    /// Initializes the fund desk with admin, cash/share SAC addresses, calendar, and initial NAV.
    pub fn __constructor(
        env: Env,
        admin: Address,
        cash: Address,
        share: Address,
        calendar: Calendar,
        first_nav: i128,
    ) -> Result<(), DeskError> {
        admin::init(&env, admin, cash, share, calendar, first_nav)
    }

    /// Authorizes the desk contract itself to hold shares. Call once after moving share SAC admin.
    pub fn open(env: Env) -> Result<(), DeskError> {
        admin::open(&env)
    }

    /// Strikes the NAV for the current open fund day (once per day, admin only).
    pub fn strike_nav(env: Env, nav: i128) -> Result<(), DeskError> {
        admin::strike_nav(&env, nav)
    }

    /// Strikes the NAV for a past open day that was missed (admin only).
    pub fn strike_missed(env: Env, day: u64, nav: i128) -> Result<(), DeskError> {
        admin::strike_missed(&env, day, nav)
    }

    /// Authorizes `investor` on the share SAC (admin only).
    pub fn approve(env: Env, investor: Address) -> Result<(), DeskError> {
        admin::approve(&env, investor)
    }

    /// Freezes `investor` on the share SAC (admin only).
    pub fn freeze(env: Env, investor: Address) -> Result<(), DeskError> {
        admin::freeze(&env, investor)
    }

    /// Claws back `shares` from `investor` (admin only).
    pub fn clawback(env: Env, investor: Address, shares: i128) -> Result<(), DeskError> {
        admin::clawback(&env, investor, shares)
    }

    /// Moves cash from `investor` to the desk and queues a subscription order.
    pub fn subscribe(env: Env, investor: Address, cash: i128) -> Result<Order, DeskError> {
        orders::subscribe(&env, investor, cash)
    }

    /// Moves shares from `investor` to the desk and queues a redemption order.
    pub fn redeem(env: Env, investor: Address, shares: i128) -> Result<Order, DeskError> {
        orders::redeem(&env, investor, shares)
    }

    /// Completes a pending order once due and its dealing NAV is struck. Anyone may call.
    pub fn settle(env: Env, order_id: u64) -> Result<Order, DeskError> {
        orders::settle(&env, order_id)
    }

    /// Returns a stored order by ID.
    pub fn order(env: Env, order_id: u64) -> Result<Order, DeskError> {
        orders::order(&env, order_id)
    }

    /// Returns the latest 40 orders placed by `investor`.
    pub fn orders_of(env: Env, investor: Address) -> Vec<Order> {
        orders::orders_of(&env, investor)
    }

    /// Returns the settlement timestamp for an order placed at `at`.
    pub fn settlement_for(env: Env, at: u64) -> Result<u64, DeskError> {
        let cal = storage::calendar(&env);
        calendar::settlement_for(&cal, at)
    }

    /// Returns the first cut-off timestamp strictly after `at` on an open day.
    pub fn next_cutoff(env: Env, at: u64) -> Result<u64, DeskError> {
        let cal = storage::calendar(&env);
        calendar::next_cutoff(&cal, at)
    }

    /// Returns the latest struck NAV (or `first_nav` before any NAV is struck).
    pub fn nav(env: Env) -> i128 {
        storage::latest_nav(&env)
    }

    /// Returns the NAV struck for `day`, if any.
    pub fn nav_for(env: Env, day: u64) -> Option<i128> {
        storage::nav_for(&env, day)
    }

    /// Returns the fund dealing calendar.
    pub fn calendar(env: Env) -> Calendar {
        storage::calendar(&env)
    }

    /// Returns whether `investor` is currently authorized to hold shares.
    pub fn is_allowed(env: Env, investor: Address) -> bool {
        orders::is_allowed(&env, &investor)
    }

    /// Returns the desk admin address.
    pub fn admin(env: Env) -> Address {
        storage::admin(&env)
    }

    /// Returns the cash token address.
    pub fn cash(env: Env) -> Address {
        storage::cash(&env)
    }

    /// Returns the share token address.
    pub fn share(env: Env) -> Address {
        storage::share(&env)
    }
}
