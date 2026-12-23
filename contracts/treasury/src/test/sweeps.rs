use super::*;
use crate::{Action, Error, Kind, Reason};
use ekman_interfaces::OrderStatus;

#[test]
fn sweeps_the_excess_and_keeps_the_reserve() {
    let s = Setup::new(100_000, default_policy());
    s.payout(30_000, time(1, 0));
    let plan = s.treasury.sweep();
    assert_eq!(plan.action, Action::Subscribe);
    assert_eq!(plan.amount, 65_000 * ONE);
    assert_eq!(s.cash(), 35_000 * ONE);
    assert_eq!(s.shares(), 0);

    s.at(1, 0);
    assert_eq!(s.treasury.sweep().action, Action::Hold);
    assert_eq!(s.shares(), 65_000 * ONE);
    assert!(s.treasury.open_orders().is_empty());
}

#[test]
fn the_reserve_covers_a_full_round_trip() {
    // Cash moved on day 0 becomes shares on day 1 and can be cash again on day 2.
    let s = Setup::new(100_000, default_policy());
    s.payout(30_000, time(2, 0));
    assert_eq!(s.treasury.plan().lock_until, time(2, 0));
    assert_eq!(s.treasury.plan().amount, 65_000 * ONE);

    let s = Setup::new(100_000, default_policy());
    s.payout(30_000, time(2, 1));
    assert_eq!(s.treasury.plan().amount, 95_000 * ONE);
}

#[test]
fn lead_time_widens_the_reserve() {
    let s = Setup::new(
        100_000,
        Policy {
            lead_secs: 3_600,
            ..default_policy()
        },
    );
    s.payout(30_000, time(2, 3_600));
    assert_eq!(s.treasury.plan().amount, 65_000 * ONE);
}

#[test]
fn redeems_at_the_last_safe_cutoff_and_not_before() {
    let s = Setup::new(100_000, default_policy());
    s.treasury.sweep();
    let id = s.payout(50_000, time(5, 0));

    // Missing the day 2 cut-off still leaves day 3, which settles on day 4.
    s.at(2, CUTOFF - 1);
    assert_eq!(s.treasury.sweep().action, Action::Hold);
    // After the day 3 cut-off, only day 4 is left, and it settles exactly on day 5.
    s.at(3, CUTOFF - 1);
    assert_eq!(s.treasury.sweep().action, Action::Redeem);
    assert_eq!(s.treasury.plan().action, Action::Hold);

    s.at(4, 0);
    s.treasury.sweep();
    assert_eq!(s.cash(), 55_000 * ONE);
    s.at(5, 0);
    s.treasury.pay(&id);
    assert_eq!(s.cash_of(&s.payee), 50_000 * ONE);
}

#[test]
fn a_pending_redemption_is_counted_once() {
    let s = Setup::new(100_000, default_policy());
    s.treasury.sweep();
    s.at(1, 0);
    s.treasury.sweep();
    s.payout(20_000, time(3, 0));
    let first = s.treasury.sweep();
    assert_eq!((first.action, first.amount), (Action::Redeem, 20_000 * ONE));
    let second = s.treasury.sweep();
    assert_eq!(second.action, Action::Hold);
    assert_eq!(second.pending_cash_in, 20_000 * ONE);
    assert_eq!(s.treasury.open_orders().len(), 1);
}

#[test]
fn a_payout_added_too_late_is_reported_short() {
    let s = Setup::new(100_000, default_policy());
    s.treasury.sweep();
    s.at(1, CUTOFF);
    s.treasury.sweep();
    // The next redemption settles on day 3, after this is due.
    let id = s.payout(40_000, time(2, 0));
    let plan = s.treasury.plan();
    assert_eq!(plan.action, Action::Redeem);
    assert_eq!(plan.short_payout, Some(id));
    assert_eq!(plan.short_amount, 35_000 * ONE);

    s.at(2, 0);
    assert_eq!(
        s.treasury.try_pay(&id),
        Err(Ok(Error::InsufficientCash.into()))
    );
}

#[test]
fn later_payouts_are_not_blamed_for_an_earlier_one() {
    let s = Setup::new(10_000, default_policy());
    let b = s.payout(8_000, time(6, 0));
    let a = s.payout(9_000, time(4, 0));
    let due: std::vec::Vec<u64> = s.treasury.payouts().iter().map(|p| p.id).collect();
    assert_eq!(due, [a, b]);
    let plan = s.treasury.plan();
    assert_eq!(plan.short_payout, Some(b));
    assert_eq!(plan.short_amount, 7_000 * ONE);
}

#[test]
fn a_freeze_stops_orders_and_counts_shares_as_unavailable() {
    let s = Setup::new(100_000, default_policy());
    s.treasury.sweep();
    s.at(1, 0);
    s.treasury.sweep();
    let id = s.payout(50_000, time(3, 0));
    s.env.mock_all_auths();
    s.desk.allow(&s.treasury.address, &false);
    s.no_auth();

    let plan = s.treasury.sweep();
    assert_eq!(
        (plan.action, plan.reason),
        (Action::Hold, Reason::NotAllowed)
    );
    assert!(plan.frozen);
    assert_eq!(plan.short_payout, Some(id));
    assert_eq!(plan.short_amount, 45_000 * ONE);
}

#[test]
fn a_freeze_before_settlement_refunds_the_cash() {
    let s = Setup::new(100_000, default_policy());
    s.treasury.sweep();
    s.env.mock_all_auths();
    s.desk.allow(&s.treasury.address, &false);
    s.no_auth();
    s.at(1, 0);
    s.treasury.sweep();
    assert_eq!(s.cash(), 100_000 * ONE);
    assert_eq!(s.treasury.history().last().unwrap().kind, Kind::Refunded);
}

#[test]
fn an_unapproved_treasury_keeps_its_cash() {
    let s = Setup::new(100_000, default_policy());
    s.desk.allow(&s.treasury.address, &false);
    s.no_auth();
    let plan = s.treasury.sweep();
    assert_eq!(plan.reason, Reason::NotAllowed);
    assert_eq!(s.cash(), 100_000 * ONE);
}

#[test]
fn a_clawback_is_seen_at_once() {
    let s = Setup::new(100_000, default_policy());
    s.treasury.sweep();
    s.at(1, 0);
    s.treasury.sweep();
    let id = s.payout(50_000, time(9, 0));
    assert_eq!(s.treasury.plan().short_payout, None);
    s.env.mock_all_auths();
    s.desk.claw(&s.treasury.address, &(60_000 * ONE));
    let plan = s.treasury.plan();
    assert_eq!(plan.shares, 35_000 * ONE);
    assert_eq!(plan.short_payout, Some(id));
    assert_eq!(plan.short_amount, 10_000 * ONE);
}

#[test]
fn a_lower_nav_redeems_more_shares_rounded_up() {
    let s = Setup::new(100_000, default_policy());
    s.treasury.sweep();
    s.at(1, 0);
    s.treasury.sweep();
    s.env.mock_all_auths();
    s.desk.set_nav(&(NAV_SCALE * 3 / 10));
    s.payout(10_000, time(3, 0));
    let plan = s.treasury.sweep();
    assert_eq!(plan.action, Action::Redeem);
    assert_eq!(plan.amount, (10_000 * ONE * 10 + 2) / 3);
    s.at(2, 0);
    s.treasury.sweep();
    assert!(s.cash() >= 15_000 * ONE);
}

#[test]
fn small_excess_stays_put() {
    let s = Setup::new(5_099, default_policy());
    s.no_auth();
    assert_eq!(s.treasury.sweep().reason, Reason::BelowMinimum);
    let s = Setup::new(5_100, default_policy());
    s.no_auth();
    assert_eq!(s.treasury.sweep().action, Action::Subscribe);
}

#[test]
fn a_desk_that_cannot_settle_does_not_block_payouts() {
    let s = Setup::new(100_000, default_policy());
    let id = s.payout(30_000, time(1, 0));
    s.treasury.sweep();
    s.env.mock_all_auths();
    s.desk.set_broken(&true);
    s.no_auth();
    s.at(1, 0);
    s.treasury.sweep();
    assert_eq!(s.treasury.open_orders().len(), 1);
    s.treasury.pay(&id);
    assert_eq!(s.cash_of(&s.payee), 30_000 * ONE);
}

#[test]
fn an_order_settled_by_someone_else_is_cleared() {
    let s = Setup::new(100_000, default_policy());
    s.treasury.sweep();
    s.at(1, 0);
    let order = s.treasury.open_orders().get(0).unwrap();
    assert_eq!(s.desk.settle(&order.id).status, OrderStatus::Settled);
    s.treasury.sweep();
    assert!(s.treasury.open_orders().is_empty());
    assert_eq!(
        s.treasury.history().last().unwrap().kind,
        Kind::SharesReceived
    );
}

#[test]
fn donations_cannot_use_up_the_redemption_slots() {
    let s = Setup::new(100_000, default_policy());
    s.treasury.sweep();
    s.at(1, 0);
    s.treasury.sweep();
    s.env.mock_all_auths();
    let minter = StellarAssetClient::new(&s.env, &s.cash);
    for _ in 0..12 {
        minter.mint(&s.treasury.address, &(100 * ONE));
        s.treasury.sweep();
    }
    assert_eq!(s.treasury.plan().reason, Reason::OrdersFull);
    s.payout(50_000, time(3, 0));
    assert_eq!(s.treasury.sweep().action, Action::Redeem);
}

#[test]
fn history_keeps_the_latest_entries() {
    let s = Setup::new(1_000, default_policy());
    s.env.mock_all_auths();
    for _ in 0..45 {
        s.treasury.withdraw(&s.owner, &ONE);
    }
    s.treasury.withdraw(&s.owner, &(2 * ONE));
    let history = s.treasury.history();
    assert_eq!(history.len(), 40);
    assert_eq!(history.last().unwrap().amount, 2 * ONE);
}

#[test]
fn redeem_all_brings_everything_back() {
    let s = Setup::new(100_000, default_policy());
    s.treasury.sweep();
    s.at(1, 0);
    s.treasury.sweep();
    s.treasury.set_paused(&true);
    s.treasury.redeem_all();
    s.at(2, 0);
    let order = s.treasury.open_orders().get(0).unwrap();
    s.desk.settle(&order.id);
    assert_eq!(s.cash(), 100_000 * ONE);
    assert_eq!(s.shares(), 0);
}
