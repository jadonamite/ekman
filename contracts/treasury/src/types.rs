use soroban_sdk::{contracterror, contracttype, Address};

/// Rules the owner sets for how much cash stays on hand.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Policy {
    /// Cash kept on top of the payouts that are due soon.
    pub margin: i128,
    /// How long before a payout its cash should already be on hand.
    pub lead_secs: u64,
    /// Smallest amount worth moving into the fund.
    pub min_sweep: i128,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Config {
    pub owner: Address,
    pub cash: Address,
    pub share: Address,
    pub desk: Address,
}

/// A payment that has not been made yet.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Payout {
    pub id: u64,
    pub payee: Address,
    pub amount: i128,
    pub due: u64,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Action {
    Hold = 0,
    Subscribe = 1,
    Redeem = 2,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Reason {
    /// Cash on hand matches what is needed.
    Covered = 0,
    /// Cash above the reserve can go into the fund.
    Excess = 1,
    /// Upcoming payouts need cash from the fund.
    PayoutsDue = 2,
    /// The excess is smaller than the policy minimum.
    BelowMinimum = 3,
    /// Cash is needed but no shares are available to redeem yet.
    AwaitingShares = 4,
    /// The fund has not approved the treasury, or has frozen it.
    NotAllowed = 5,
    /// Too many orders are waiting to settle.
    OrdersFull = 6,
    Paused = 7,
    /// The owner took the money out of the fund and has not resumed investing.
    Holding = 8,
}

/// What the treasury would do now, and the figures behind it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Plan {
    pub action: Action,
    pub reason: Reason,
    /// Cash to subscribe or shares to redeem.
    pub amount: i128,
    pub cash: i128,
    pub shares: i128,
    pub share_value: i128,
    pub reserve: i128,
    pub pending_cash_in: i128,
    pub pending_subscriptions: i128,
    pub frozen: bool,
    pub next_cutoff: u64,
    /// Cash moved now could not be back before this time.
    pub lock_until: u64,
    /// The first payout that cannot be met on its due date.
    pub short_payout: Option<u64>,
    pub short_amount: i128,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Kind {
    Subscribed = 0,
    Redeemed = 1,
    SharesReceived = 2,
    CashReceived = 3,
    Refunded = 4,
    Paid = 5,
    PayoutAdded = 6,
    PayoutCancelled = 7,
    Withdrawn = 8,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Entry {
    pub at: u64,
    pub kind: Kind,
    pub amount: i128,
    /// The order or payout this entry is about. Zero for withdrawals.
    pub id: u64,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    Paused = 1,
    InvalidAmount = 2,
    InvalidPolicy = 3,
    DueInPast = 4,
    InvalidPayee = 5,
    TooManyPayouts = 6,
    TooManyOrders = 7,
    PayoutNotFound = 8,
    NotDue = 9,
    InsufficientCash = 10,
    NothingToRedeem = 11,
    Overflow = 12,
}
