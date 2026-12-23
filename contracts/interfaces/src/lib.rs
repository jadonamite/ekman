#![no_std]
//! Types and client shared by the treasury and the fund desk.

use soroban_sdk::{contractclient, contracttype, Address, Env};

/// NAV is the price of one share in cash, scaled by this factor.
pub const NAV_SCALE: i128 = 10_000_000;

/// The fund's dealing calendar.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Calendar {
    /// Timestamp at which fund day 0 begins.
    pub epoch: u64,
    /// Length of one fund day in seconds.
    pub day_secs: u64,
    /// Orders placed this many seconds or more into a day deal on the next open day.
    pub cutoff_secs: u64,
    /// Open days between dealing and settlement. At least 1.
    pub settle_days: u32,
    /// Bit n set means the fund is closed on days where `day % 7 == n`.
    pub closed_mask: u32,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Side {
    Subscribe = 0,
    Redeem = 1,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum OrderStatus {
    Pending = 0,
    Settled = 1,
    /// The investor was not authorized at settlement, so the cash went back.
    Refunded = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Order {
    pub id: u64,
    pub investor: Address,
    pub side: Side,
    /// Cash for a subscription, shares for a redemption.
    pub amount_in: i128,
    /// Shares for a subscription, cash for a redemption or refund. Zero while pending.
    pub amount_out: i128,
    /// The order uses the NAV struck for this fund day.
    pub dealing_day: u64,
    pub settles_at: u64,
    pub status: OrderStatus,
}

#[contractclient(name = "FundDeskClient")]
pub trait FundDesk {
    /// Moves cash from the investor to the desk and queues a subscription.
    fn subscribe(env: Env, investor: Address, cash: i128) -> Order;
    /// Moves shares from the investor to the desk and queues a redemption.
    fn redeem(env: Env, investor: Address, shares: i128) -> Order;
    /// Completes an order once it is due and its NAV is struck. Anyone may call.
    fn settle(env: Env, order_id: u64) -> Order;
    fn order(env: Env, order_id: u64) -> Order;
    /// When an order placed at `at` would settle.
    fn settlement_for(env: Env, at: u64) -> u64;
    /// The first cut-off strictly after `at` on an open day.
    fn next_cutoff(env: Env, at: u64) -> u64;
    /// The latest struck NAV.
    fn nav(env: Env) -> i128;
    /// The NAV struck for a fund day, if any.
    fn nav_for(env: Env, day: u64) -> Option<i128>;
    fn calendar(env: Env) -> Calendar;
    /// Whether the investor may hold shares right now.
    fn is_allowed(env: Env, investor: Address) -> bool;
}
