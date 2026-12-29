//! The buffer rule. Pure functions with no storage or contract calls.

use ekman_interfaces::NAV_SCALE;
use soroban_sdk::Vec;

use crate::types::{Action, Error, Payout, Plan, Policy, Reason};

/// Cash that will become available at a known time.
#[derive(Clone, Copy)]
pub struct Inflow {
    pub at: u64,
    pub amount: i128,
}

pub struct Inputs<'a> {
    pub now: u64,
    pub policy: &'a Policy,
    pub payouts: &'a Vec<Payout>,
    pub cash: i128,
    pub shares: i128,
    pub nav: i128,
    /// Whether the fund lets the treasury hold and move shares.
    pub allowed: bool,
    pub paused: bool,
    /// Off once the owner has asked for everything back.
    pub investing: bool,
    /// Cash expected from pending redemptions.
    pub pending_cash_in: i128,
    /// Cash inside subscriptions that have not settled.
    pub pending_subscriptions: i128,
    /// When cash from orders in flight could be spent.
    pub inflows: &'a [Inflow],
    pub can_subscribe: bool,
    pub can_redeem: bool,
    pub next_cutoff: u64,
    /// When a redemption placed now would settle.
    pub settles_if_now: u64,
    /// When a redemption would settle if the next cut-off is missed.
    pub settles_if_missed: u64,
    /// When cash subscribed now could be back.
    pub round_trip: u64,
}

pub fn value_of(shares: i128, nav: i128) -> Result<i128, Error> {
    Ok(shares.checked_mul(nav).ok_or(Error::Overflow)? / NAV_SCALE)
}

/// Shares that `cash` buys, rounded down.
pub fn shares_bought(cash: i128, nav: i128) -> Result<i128, Error> {
    Ok(cash.checked_mul(NAV_SCALE).ok_or(Error::Overflow)? / nav)
}

/// Shares that must be redeemed to raise `cash`, rounded up.
pub fn shares_for(cash: i128, nav: i128) -> Result<i128, Error> {
    let scaled = cash.checked_mul(NAV_SCALE).ok_or(Error::Overflow)?;
    Ok(scaled.checked_add(nav - 1).ok_or(Error::Overflow)? / nav)
}

fn due_by(payouts: &Vec<Payout>, time: u64) -> Result<i128, Error> {
    let mut sum = 0i128;
    for p in payouts.iter().filter(|p| p.due <= time) {
        sum = sum.checked_add(p.amount).ok_or(Error::Overflow)?;
    }
    Ok(sum)
}

/// The first payout, in due order, that cannot be met on time, and by how much.
fn shortfall(i: &Inputs, share_value: i128) -> Result<(Option<u64>, i128), Error> {
    let mut owed = 0i128;
    for p in i.payouts.iter() {
        owed = owed.checked_add(p.amount).ok_or(Error::Overflow)?;
        let due = p.due.max(i.now);
        let mut available = i.cash;
        for f in i.inflows.iter().filter(|f| f.at <= due) {
            available = available.checked_add(f.amount).ok_or(Error::Overflow)?;
        }
        if i.allowed && i.settles_if_now <= due {
            available = available.checked_add(share_value).ok_or(Error::Overflow)?;
        }
        if owed > available {
            return Ok((Some(p.id), owed - available));
        }
    }
    Ok((None, 0))
}

pub fn plan(i: &Inputs) -> Result<Plan, Error> {
    let share_value = value_of(i.shares, i.nav)?;
    let lock_until = i.round_trip.saturating_add(i.policy.lead_secs);
    let late = i.settles_if_missed.saturating_add(i.policy.lead_secs);

    let reserve = due_by(i.payouts, lock_until)?
        .checked_add(i.policy.margin)
        .ok_or(Error::Overflow)?;
    let need = due_by(i.payouts, late)?
        .checked_add(i.policy.margin)
        .ok_or(Error::Overflow)?
        - i.cash
        - i.pending_cash_in;
    let excess = i.cash - reserve;

    let (action, reason, amount) = if i.paused {
        (Action::Hold, Reason::Paused, 0)
    } else if !i.investing {
        // Shares still held, or arriving later, go back to cash.
        if i.shares > 0 && i.allowed && i.can_redeem {
            (Action::Redeem, Reason::Holding, i.shares)
        } else {
            (Action::Hold, Reason::Holding, 0)
        }
    } else if need > 0 {
        if !i.allowed {
            (Action::Hold, Reason::NotAllowed, 0)
        } else if i.shares == 0 {
            (Action::Hold, Reason::AwaitingShares, 0)
        } else if !i.can_redeem {
            (Action::Hold, Reason::OrdersFull, 0)
        } else {
            let shares = shares_for(need, i.nav)?.min(i.shares);
            (Action::Redeem, Reason::PayoutsDue, shares)
        }
    } else if excess <= 0 {
        (Action::Hold, Reason::Covered, 0)
    } else if excess < i.policy.min_sweep {
        (Action::Hold, Reason::BelowMinimum, 0)
    } else if !i.allowed {
        (Action::Hold, Reason::NotAllowed, 0)
    } else if !i.can_subscribe {
        (Action::Hold, Reason::OrdersFull, 0)
    } else {
        (Action::Subscribe, Reason::Excess, excess)
    };

    let (short_payout, short_amount) = shortfall(i, share_value)?;
    Ok(Plan {
        action,
        reason,
        amount,
        cash: i.cash,
        shares: i.shares,
        share_value,
        reserve,
        pending_cash_in: i.pending_cash_in,
        pending_subscriptions: i.pending_subscriptions,
        frozen: !i.allowed,
        next_cutoff: i.next_cutoff,
        lock_until,
        short_payout,
        short_amount,
    })
}
