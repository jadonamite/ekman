//! The treasury against the real fund desk, with no mocked signatures during sweeps.

use ekman_desk::{Desk, DeskClient};
use ekman_interfaces::{Calendar, OrderStatus, NAV_SCALE};
use ekman_treasury::{Action, Policy, Treasury, TreasuryClient};
use soroban_sdk::{
    testutils::{Address as _, EnvTestConfig, IssuerFlags, Ledger},
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

const ONE: i128 = 10_000_000;
const DAY: u64 = 86_400;
const CUTOFF: u64 = 15 * 3_600;
const EPOCH: u64 = 1_000 * DAY;
/// Closed on days 5 and 6 of each week.
const WEEKENDS: u32 = 0b110_0000;

struct World {
    env: Env,
    payee: Address,
    cash: Address,
    desk: DeskClient<'static>,
    treasury: TreasuryClient<'static>,
}

impl World {
    fn new(units: i128, settle_days: u32, closed_mask: u32) -> Self {
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        env.cost_estimate().budget().reset_unlimited();
        env.mock_all_auths();
        env.ledger().set_timestamp(EPOCH);
        let admin = Address::generate(&env);
        let cash = env.register_stellar_asset_contract_v2(admin.clone());
        let share = env.register_stellar_asset_contract_v2(admin.clone());
        for flag in [
            IssuerFlags::RequiredFlag,
            IssuerFlags::RevocableFlag,
            IssuerFlags::ClawbackEnabledFlag,
        ] {
            share.issuer().set_flag(flag);
        }
        let (cash, share) = (cash.address(), share.address());
        let calendar = Calendar {
            epoch: EPOCH,
            day_secs: DAY,
            cutoff_secs: CUTOFF,
            settle_days,
            closed_mask,
        };
        let desk_id = env.register(Desk, (&admin, &cash, &share, calendar, NAV_SCALE));
        let desk = DeskClient::new(&env, &desk_id);
        StellarAssetClient::new(&env, &share).set_admin(&desk_id);
        desk.open();
        let policy = Policy {
            margin: ONE,
            lead_secs: 0,
            min_sweep: ONE,
        };
        let id = env.register(Treasury, (&admin, &cash, &share, &desk_id, policy));
        desk.approve(&id);
        let minter = StellarAssetClient::new(&env, &cash);
        minter.mint(&id, &(units * ONE));
        minter.mint(&desk_id, &(1_000_000 * ONE));
        World {
            payee: Address::generate(&env),
            treasury: TreasuryClient::new(&env, &id),
            env,
            cash,
            desk,
        }
    }

    fn go(&self, at: u64) {
        self.env.ledger().set_timestamp(at);
    }

    fn strike(&self, nav: i128) {
        self.env.mock_all_auths();
        self.desk.strike_nav(&nav);
        self.env.set_auths(&[]);
    }

    fn add(&self, amount: i128, due: u64) -> u64 {
        self.env.mock_all_auths();
        let id = self.treasury.add_payout(&self.payee, &amount, &due);
        self.env.set_auths(&[]);
        id
    }

    fn cash(&self) -> i128 {
        TokenClient::new(&self.env, &self.cash).balance(&self.treasury.address)
    }
}

#[test]
fn a_full_cycle_needs_no_signature_from_the_treasury_owner() {
    let w = World::new(100_000, 1, 0);
    let payroll = w.add(40_000 * ONE, EPOCH + 3 * DAY);
    w.env.set_auths(&[]);
    assert_eq!(w.treasury.sweep().action, Action::Subscribe);
    w.go(EPOCH + CUTOFF);
    w.strike(NAV_SCALE);

    w.go(EPOCH + DAY);
    let plan = w.treasury.sweep();
    assert_eq!(plan.action, Action::Redeem);
    w.go(EPOCH + DAY + CUTOFF);
    w.strike(NAV_SCALE + 1_000);

    w.go(EPOCH + 3 * DAY);
    w.treasury.sweep();
    w.treasury.pay(&payroll);
    let paid = TokenClient::new(&w.env, &w.cash).balance(&w.payee);
    assert_eq!(paid, 40_000 * ONE);
    // The redemption was priced at the higher NAV, and the gain went back into the fund.
    assert_eq!(w.cash(), ONE);
    assert!(w.treasury.plan().pending_subscriptions > 0);
}

#[test]
fn a_missed_nav_leaves_the_order_open_until_it_is_struck() {
    let w = World::new(100_000, 1, 0);
    w.env.set_auths(&[]);
    w.treasury.sweep();
    w.go(EPOCH + 2 * DAY);
    w.treasury.sweep();
    let open = w.treasury.open_orders();
    assert_eq!(open.first().unwrap().status, OrderStatus::Pending);

    w.env.mock_all_auths();
    w.desk.strike_missed(&0, &NAV_SCALE);
    w.env.set_auths(&[]);
    assert!(w.treasury.sweep().shares > 0);
    assert!(w.treasury.open_orders().is_empty());
}

/// Random schedules over six weeks. A payout stays only if it was payable when added.
///
/// With `outages`, nobody calls the treasury on every fourth day except to pay what is due,
/// and the policy asks for cash a day early to make up for it.
fn simulate(seed: u64, settle_days: u32, closed_mask: u32, outages: bool) -> u32 {
    let mut state = seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1;
    let mut below = |n: u64| {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        state % n
    };
    let w = World::new(200_000, settle_days, closed_mask);
    if outages {
        let mut policy = w.treasury.policy();
        policy.lead_secs = DAY;
        w.treasury.set_policy(&policy);
    }
    w.env.set_auths(&[]);
    // Far enough ahead for the spare day to exist.
    let first_due = if outages { 5 * DAY } else { DAY };
    let mut nav = NAV_SCALE;
    let mut paid = 0;
    for day in 0..42 {
        let start = EPOCH + day * DAY;
        let mut calls = vec![start, start + CUTOFF - 1, start + CUTOFF];
        let due_today = w.treasury.payouts();
        calls.extend(due_today.iter().map(|p| p.due).filter(|d| *d < start + DAY));
        calls.sort();
        let offline = outages && day % 4 == 3;
        for now in calls {
            w.go(now);
            if now == start + CUTOFF
                && closed_mask & (1 << (day % 7)) == 0
                && w.desk.nav_for(&day).is_none()
            {
                nav += below(2_000) as i128;
                w.strike(nav);
            }
            if !offline {
                w.treasury.sweep();
            }
            for p in w.treasury.payouts().iter().filter(|p| p.due <= now) {
                assert_eq!(p.due, now, "seed {seed}: payout {} was late", p.id);
                w.treasury.pay(&p.id);
                paid += 1;
            }
            if offline {
                continue;
            }
            let plan = w.treasury.plan();
            assert_eq!(plan.short_payout, None, "seed {seed}, day {day}: {plan:?}");
            if below(3) == 0 {
                let id = w.add(
                    (1 + below(40_000)) as i128 * ONE,
                    start + first_due + below(9 * DAY),
                );
                if w.treasury.plan().short_payout.is_some() {
                    w.env.mock_all_auths();
                    w.treasury.cancel_payout(&id);
                    w.env.set_auths(&[]);
                }
                w.treasury.sweep();
            }
        }
    }
    paid
}

fn simulate_seeds(settle_days: u32, closed_mask: u32, outages: bool) {
    let paid: u32 = (1..26)
        .map(|s| simulate(s, settle_days, closed_mask, outages))
        .sum();
    assert!(paid > 100, "only {paid} payouts were exercised");
}

#[test]
fn payouts_are_on_time_with_next_day_settlement() {
    simulate_seeds(1, 0, false);
}

#[test]
fn payouts_are_on_time_across_weekends() {
    simulate_seeds(1, WEEKENDS, false);
}

#[test]
fn payouts_are_on_time_with_two_day_settlement() {
    simulate_seeds(2, WEEKENDS, false);
}

#[test]
fn payouts_are_on_time_with_three_day_settlement() {
    simulate_seeds(3, WEEKENDS, false);
}

#[test]
fn a_day_of_lead_time_survives_a_day_with_no_calls() {
    simulate_seeds(1, 0, true);
}

/// A treasury with its first subscription settled into shares.
fn invested() -> World {
    let w = World::new(100_000, 1, 0);
    w.env.set_auths(&[]);
    w.treasury.sweep();
    w.go(EPOCH + CUTOFF);
    w.strike(NAV_SCALE);
    w.go(EPOCH + DAY);
    w.treasury.sweep();
    w
}

#[test]
fn redeemed_cash_stays_in_the_treasury_until_investing_resumes() {
    let w = invested();
    w.env.mock_all_auths();
    assert!(w.treasury.redeem_all().is_some());
    w.env.set_auths(&[]);
    w.go(EPOCH + DAY + CUTOFF);
    w.strike(NAV_SCALE);
    w.go(EPOCH + 3 * DAY);
    assert_eq!(w.treasury.sweep().action, Action::Hold);
    assert_eq!(w.cash(), 100_000 * ONE);

    w.env.mock_all_auths();
    w.treasury.set_investing(&true);
    w.env.set_auths(&[]);
    assert_eq!(w.treasury.sweep().action, Action::Subscribe);
}

#[test]
fn shares_that_arrive_after_redeeming_everything_are_redeemed_too() {
    let w = World::new(100_000, 1, 0);
    w.env.set_auths(&[]);
    w.treasury.sweep();
    w.env.mock_all_auths();
    assert!(w.treasury.redeem_all().is_none());
    w.env.set_auths(&[]);
    w.go(EPOCH + CUTOFF);
    w.strike(NAV_SCALE);
    w.go(EPOCH + DAY);
    assert_eq!(w.treasury.sweep().action, Action::Redeem);
}

#[test]
fn a_paused_treasury_can_still_collect_a_redemption() {
    let w = invested();
    w.env.mock_all_auths();
    w.treasury.set_paused(&true);
    w.treasury.redeem_all();
    w.env.set_auths(&[]);
    w.go(EPOCH + DAY + CUTOFF);
    w.strike(NAV_SCALE);
    w.go(EPOCH + 3 * DAY);
    w.treasury.settle();
    assert_eq!(w.cash(), 100_000 * ONE);
    assert!(w.treasury.open_orders().is_empty());
}

#[test]
fn the_fund_cannot_price_a_day_before_its_cutoff() {
    let w = World::new(100_000, 1, 0);
    w.env.mock_all_auths();
    w.go(EPOCH + CUTOFF - 1);
    assert!(w.desk.try_strike_nav(&NAV_SCALE).is_err());
    w.go(EPOCH + CUTOFF);
    w.desk.strike_nav(&NAV_SCALE);
}
