#![cfg(test)]

use ekman_desk::{Desk, DeskArgs, DeskClient, DeskError};
use ekman_interfaces::{Calendar, FundDeskClient, OrderStatus, Side, NAV_SCALE};
use soroban_sdk::{
    testutils::{Address as _, Events as _, IssuerFlags, Ledger as _, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    Address, Env, IntoVal,
};

const ONE: i128 = 10_000_000;

/// Prices the current fund day, first moving on to its cut-off when that is still ahead.
fn strike(env: &Env, desk: &DeskClient, nav: &i128) {
    let cal = desk.calendar();
    let now = env.ledger().timestamp();
    let cutoff = now - (now - cal.epoch) % cal.day_secs + cal.cutoff_secs;
    env.ledger().set_timestamp(now.max(cutoff));
    desk.strike_nav(nav);
}

fn default_calendar() -> Calendar {
    Calendar {
        epoch: 1_000_000,
        day_secs: 300,
        cutoff_secs: 180,
        settle_days: 1,
        closed_mask: 0,
    }
}

struct Fixture {
    env: Env,
    admin: Address,
    cash: Address,
    share: Address,
    desk_id: Address,
}

impl Fixture {
    fn new(calendar: Calendar, first_nav: i128) -> Self {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(calendar.epoch);

        let admin = Address::generate(&env);
        let cash_admin = Address::generate(&env);
        let share_init_admin = Address::generate(&env);

        let cash_sac = env.register_stellar_asset_contract_v2(cash_admin.clone());
        let share_sac = env.register_stellar_asset_contract_v2(share_init_admin);
        share_sac.issuer().set_flag(IssuerFlags::RequiredFlag);
        share_sac.issuer().set_flag(IssuerFlags::RevocableFlag);
        share_sac
            .issuer()
            .set_flag(IssuerFlags::ClawbackEnabledFlag);

        let desk_id = env.register(
            Desk,
            DeskArgs::__constructor(
                &admin,
                &cash_sac.address(),
                &share_sac.address(),
                &calendar,
                &first_nav,
            ),
        );

        let share_sac_client = StellarAssetClient::new(&env, &share_sac.address());
        share_sac_client.set_admin(&desk_id);

        let desk = DeskClient::new(&env, &desk_id);
        desk.open();

        Self {
            env,
            admin,
            cash: cash_sac.address(),
            share: share_sac.address(),
            desk_id,
        }
    }

    fn desk(&self) -> DeskClient<'_> {
        DeskClient::new(&self.env, &self.desk_id)
    }

    fn cash_client(&self) -> TokenClient<'_> {
        TokenClient::new(&self.env, &self.cash)
    }

    fn cash_sac(&self) -> StellarAssetClient<'_> {
        StellarAssetClient::new(&self.env, &self.cash)
    }

    fn share_client(&self) -> TokenClient<'_> {
        TokenClient::new(&self.env, &self.share)
    }

    fn mint_cash(&self, to: &Address, amount: i128) {
        self.cash_sac().mint(to, &amount);
    }

    fn setup_investor(&self, cash_amount: i128) -> Address {
        let investor = Address::generate(&self.env);
        self.mint_cash(&investor, cash_amount);
        self.desk().approve(&investor);
        investor
    }
}

#[test]
fn constructor_rejects_invalid_calendar_and_nav() {
    let cases = [
        (
            Calendar {
                day_secs: 0,
                ..default_calendar()
            },
            ONE,
        ),
        (
            Calendar {
                cutoff_secs: 0,
                ..default_calendar()
            },
            ONE,
        ),
        (
            Calendar {
                cutoff_secs: 300,
                ..default_calendar()
            },
            ONE,
        ),
        (
            Calendar {
                cutoff_secs: 301,
                ..default_calendar()
            },
            ONE,
        ),
        (
            Calendar {
                settle_days: 0,
                ..default_calendar()
            },
            ONE,
        ),
        (
            Calendar {
                closed_mask: 0x7f,
                ..default_calendar()
            },
            ONE,
        ),
        (default_calendar(), 0),
        (default_calendar(), -1),
    ];

    for (cal, nav) in cases {
        let env = Env::default();
        let admin = Address::generate(&env);
        let cash = Address::generate(&env);
        let share = Address::generate(&env);
        let res = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            env.register(
                Desk,
                DeskArgs::__constructor(&admin, &cash, &share, &cal, &nav),
            );
        }));
        assert!(res.is_err());
    }
}

#[test]
fn open_cannot_run_twice_and_fund_desk_client_works() {
    let f = Fixture::new(default_calendar(), ONE);
    let desk = f.desk();

    assert_eq!(desk.try_open(), Err(Ok(DeskError::AlreadyOpen)));
    let inv = Address::generate(&f.env);
    desk.approve(&inv);
    assert!(!f.env.events().all().events().is_empty());

    assert_eq!(desk.admin(), f.admin);
    assert_eq!(desk.cash(), f.cash);
    assert_eq!(desk.share(), f.share);
    assert_eq!(desk.nav(), ONE);
    assert!(desk.is_allowed(&f.desk_id));

    let client = FundDeskClient::new(&f.env, &f.desk_id);
    assert_eq!(client.nav(), ONE);
    assert_eq!(client.calendar(), default_calendar());
}

#[test]
fn cutoff_boundaries_before_at_and_after() {
    let cal = default_calendar();
    let f = Fixture::new(cal.clone(), ONE);
    let desk = f.desk();
    let inv = f.setup_investor(100 * ONE);

    // Day 0: [1_000_000, 1_000_300), cutoff at 1_000_180.
    // Just before cutoff (offset = 179): deals day 0, settles day 1.
    let before = cal.epoch + cal.cutoff_secs - 1;
    f.env.ledger().set_timestamp(before);
    assert_eq!(desk.next_cutoff(&before), cal.epoch + cal.cutoff_secs);
    assert_eq!(desk.settlement_for(&before), cal.epoch + cal.day_secs);
    let o1 = desk.subscribe(&inv, &(10 * ONE));
    assert_eq!(o1.side, Side::Subscribe);
    assert_eq!(o1.dealing_day, 0);
    assert_eq!(o1.settles_at, cal.epoch + cal.day_secs);

    // Exactly at cutoff (offset = 180): deals day 1, settles day 2.
    let at_cutoff = cal.epoch + cal.cutoff_secs;
    f.env.ledger().set_timestamp(at_cutoff);
    assert_eq!(
        desk.next_cutoff(&at_cutoff),
        cal.epoch + cal.day_secs + cal.cutoff_secs
    );
    assert_eq!(
        desk.settlement_for(&at_cutoff),
        cal.epoch + 2 * cal.day_secs
    );
    let o2 = desk.subscribe(&inv, &(10 * ONE));
    assert_eq!(o2.dealing_day, 1);
    assert_eq!(o2.settles_at, cal.epoch + 2 * cal.day_secs);

    // After cutoff (offset = 181): deals day 1, settles day 2.
    let after = cal.epoch + cal.cutoff_secs + 1;
    f.env.ledger().set_timestamp(after);
    assert_eq!(
        desk.next_cutoff(&after),
        cal.epoch + cal.day_secs + cal.cutoff_secs
    );
    assert_eq!(desk.settlement_for(&after), cal.epoch + 2 * cal.day_secs);
    let o3 = desk.subscribe(&inv, &(10 * ONE));
    assert_eq!(o3.dealing_day, 1);
    assert_eq!(o3.settles_at, cal.epoch + 2 * cal.day_secs);
}

#[test]
fn closed_days_weekend_mask_and_multi_day_settlement() {
    // Days 5 and 6 closed (weekend), settle_days = 2.
    let cal = Calendar {
        epoch: 10_000,
        day_secs: 300,
        cutoff_secs: 180,
        settle_days: 2,
        closed_mask: (1 << 5) | (1 << 6),
    };
    let f = Fixture::new(cal.clone(), ONE);
    let desk = f.desk();
    let inv = f.setup_investor(100 * ONE);

    // Day 4 (Friday) before cutoff -> deals day 4.
    // Open days after 4: day 7 (1st), day 8 (2nd) -> settles at start of day 8.
    let fri_before = cal.epoch + 4 * cal.day_secs + 100;
    f.env.ledger().set_timestamp(fri_before);
    let o1 = desk.subscribe(&inv, &(10 * ONE));
    assert_eq!(o1.dealing_day, 4);
    assert_eq!(o1.settles_at, cal.epoch + 8 * cal.day_secs);
    assert_eq!(
        desk.next_cutoff(&fri_before),
        cal.epoch + 4 * cal.day_secs + cal.cutoff_secs
    );

    // Day 4 at cutoff -> skips weekend (5, 6), deals day 7.
    // Open days after 7: day 8 (1st), day 9 (2nd) -> settles at start of day 9.
    let fri_cutoff = cal.epoch + 4 * cal.day_secs + cal.cutoff_secs;
    f.env.ledger().set_timestamp(fri_cutoff);
    let o2 = desk.subscribe(&inv, &(10 * ONE));
    assert_eq!(o2.dealing_day, 7);
    assert_eq!(o2.settles_at, cal.epoch + 9 * cal.day_secs);
    assert_eq!(
        desk.next_cutoff(&fri_cutoff),
        cal.epoch + 7 * cal.day_secs + cal.cutoff_secs
    );

    // Day 5 (Saturday) even before cutoff -> deals day 7, settles day 9.
    // Strike NAV on Saturday fails with ClosedDay.
    let sat = cal.epoch + 5 * cal.day_secs + 50;
    f.env.ledger().set_timestamp(sat);
    assert_eq!(desk.try_strike_nav(&ONE), Err(Ok(DeskError::ClosedDay)));
    let o3 = desk.subscribe(&inv, &(10 * ONE));
    assert_eq!(o3.dealing_day, 7);
    assert_eq!(o3.settles_at, cal.epoch + 9 * cal.day_secs);

    // Day 6 (Sunday) -> strike NAV fails, order deals day 7, settles day 9.
    let sun = cal.epoch + 6 * cal.day_secs + 50;
    f.env.ledger().set_timestamp(sun);
    assert_eq!(desk.try_strike_nav(&ONE), Err(Ok(DeskError::ClosedDay)));
    assert_eq!(
        desk.next_cutoff(&sun),
        cal.epoch + 7 * cal.day_secs + cal.cutoff_secs
    );
}

#[test]
fn settle_too_early_no_nav_twice_and_strike_twice() {
    let cal = default_calendar();
    let f = Fixture::new(cal.clone(), ONE);
    let desk = f.desk();
    let inv = f.setup_investor(50 * ONE);

    f.env.ledger().set_timestamp(cal.epoch + 50);
    let order = desk.subscribe(&inv, &(20 * ONE));
    assert_eq!(order.dealing_day, 0);
    assert_eq!(order.settles_at, cal.epoch + cal.day_secs);

    // Settle before settles_at fails with TooEarly (even 1s before).
    f.env.ledger().set_timestamp(order.settles_at - 1);
    assert_eq!(desk.try_settle(&order.id), Err(Ok(DeskError::TooEarly)));

    // At settles_at, without NAV struck for day 0, fails with NavNotStruck.
    f.env.ledger().set_timestamp(order.settles_at);
    assert_eq!(desk.try_settle(&order.id), Err(Ok(DeskError::NavNotStruck)));

    // Strike NAV on day 0, then test striking twice on day 0.
    f.env.ledger().set_timestamp(cal.epoch + 200);
    strike(&f.env, &desk, &ONE);
    assert_eq!(desk.nav_for(&0), Some(ONE));
    assert_eq!(desk.nav_for(&1), None);
    assert_eq!(
        desk.try_strike_nav(&(ONE + 1)),
        Err(Ok(DeskError::NavAlreadyStruck))
    );
    assert_eq!(desk.try_strike_nav(&0), Err(Ok(DeskError::InvalidNav)));

    // Now at settles_at, settle succeeds.
    f.env.ledger().set_timestamp(order.settles_at);
    let settled = desk.settle(&order.id);
    assert_eq!(settled.status, OrderStatus::Settled);
    assert_eq!(settled.amount_out, 20 * ONE);
    assert_eq!(f.share_client().balance(&inv), 20 * ONE);

    // Settling twice fails with AlreadySettled.
    assert_eq!(
        desk.try_settle(&order.id),
        Err(Ok(DeskError::AlreadySettled))
    );
    assert_eq!(desk.try_settle(&999), Err(Ok(DeskError::OrderNotFound)));
}

#[test]
fn unapproved_investor_cannot_subscribe() {
    let f = Fixture::new(default_calendar(), ONE);
    let desk = f.desk();
    let stranger = Address::generate(&f.env);
    f.mint_cash(&stranger, 10 * ONE);

    assert!(!desk.is_allowed(&stranger));
    assert_eq!(
        desk.try_subscribe(&stranger, &(10 * ONE)),
        Err(Ok(DeskError::NotAllowed))
    );
    assert_eq!(f.cash_client().balance(&stranger), 10 * ONE);
}

#[test]
fn freeze_between_order_and_settlement_refunds_cash() {
    let cal = default_calendar();
    let f = Fixture::new(cal.clone(), ONE);
    let desk = f.desk();
    let inv = f.setup_investor(30 * ONE);

    f.env.ledger().set_timestamp(cal.epoch + 10);
    let order = desk.subscribe(&inv, &(25 * ONE));
    assert_eq!(f.cash_client().balance(&inv), 5 * ONE);
    assert_eq!(f.cash_client().balance(&f.desk_id), 25 * ONE);

    strike(&f.env, &desk, &ONE);

    // Admin freezes investor before settlement.
    desk.freeze(&inv);
    assert!(!desk.is_allowed(&inv));

    f.env.ledger().set_timestamp(order.settles_at);
    let settled = desk.settle(&order.id);
    assert_eq!(settled.status, OrderStatus::Refunded);
    assert_eq!(settled.amount_out, 25 * ONE);
    assert_eq!(f.cash_client().balance(&inv), 30 * ONE);
    assert_eq!(f.cash_client().balance(&f.desk_id), 0);
    assert_eq!(f.share_client().balance(&inv), 0);
    assert_eq!(desk.order(&order.id), settled);
}

#[test]
fn clawback_reduces_balance_and_frozen_investor_cannot_redeem() {
    let cal = default_calendar();
    let f = Fixture::new(cal.clone(), ONE);
    let desk = f.desk();
    let inv = f.setup_investor(50 * ONE);

    f.env.ledger().set_timestamp(cal.epoch + 10);
    let sub = desk.subscribe(&inv, &(50 * ONE));
    strike(&f.env, &desk, &ONE);

    f.env.ledger().set_timestamp(sub.settles_at);
    desk.settle(&sub.id);
    assert_eq!(f.share_client().balance(&inv), 50 * ONE);

    // Freeze blocks redemption, and clawback still works while frozen.
    desk.freeze(&inv);
    assert!(!desk.is_allowed(&inv));
    assert_eq!(
        desk.try_redeem(&inv, &(10 * ONE)),
        Err(Ok(DeskError::NotAllowed))
    );

    desk.clawback(&inv, &(20 * ONE));
    assert_eq!(f.share_client().balance(&inv), 30 * ONE);
    assert_eq!(
        desk.try_clawback(&inv, &(31 * ONE)),
        Err(Ok(DeskError::InsufficientShares))
    );

    // Re-approve lets investor redeem the remaining 30 shares.
    desk.approve(&inv);
    assert!(desk.is_allowed(&inv));
    let red = desk.redeem(&inv, &(30 * ONE));
    assert_eq!(red.side, Side::Redeem);
    assert_eq!(f.share_client().balance(&inv), 0);
    assert_eq!(f.share_client().balance(&f.desk_id), 30 * ONE);

    strike(&f.env, &desk, &ONE);
    f.env.ledger().set_timestamp(red.settles_at);
    let settled_red = desk.settle(&red.id);
    assert_eq!(settled_red.status, OrderStatus::Settled);
    assert_eq!(settled_red.amount_out, 30 * ONE);
    assert_eq!(f.cash_client().balance(&inv), 30 * ONE);
    assert_eq!(f.share_client().balance(&f.desk_id), 0);
    assert_eq!(desk.orders_of(&inv).len(), 2);
}

#[test]
fn rounding_against_requester_on_subscribe_and_redeem() {
    let cal = default_calendar();
    let f = Fixture::new(cal.clone(), ONE);
    let desk = f.desk();
    let inv = f.setup_investor(100 * ONE);

    // NAV = 1.0500003 -> 10_500_003.
    // Subscribe 10_000_000: 10_000_000 * 10_000_000 / 10_500_003 = 9_523_806.803... -> 9_523_806 (rounds down).
    let nav_day0 = 10_500_003;
    f.env.ledger().set_timestamp(cal.epoch + 10);
    let sub = desk.subscribe(&inv, &ONE);
    strike(&f.env, &desk, &nav_day0);
    assert_eq!(desk.nav(), nav_day0);

    f.env.ledger().set_timestamp(sub.settles_at);
    let sub_settled = desk.settle(&sub.id);
    let expected_shares = (ONE * NAV_SCALE) / nav_day0;
    assert_eq!(expected_shares, 9_523_806);
    assert_eq!(sub_settled.amount_out, expected_shares);
    assert_eq!(f.share_client().balance(&inv), expected_shares);

    // Redeem 9_523_806 shares on day 1 with NAV = 10_500_003:
    // 9_523_806 * 10_500_003 / 10_000_000 = 9_999_999.157... -> 9_999_999 (rounds down).
    let nav_day1 = 10_500_003;
    let red = desk.redeem(&inv, &expected_shares);
    strike(&f.env, &desk, &nav_day1);

    f.env.ledger().set_timestamp(red.settles_at);
    let red_settled = desk.settle(&red.id);
    let expected_cash = (expected_shares * nav_day1) / NAV_SCALE;
    assert_eq!(expected_cash, 9_999_999);
    assert_eq!(red_settled.amount_out, expected_cash);
    assert_eq!(f.cash_client().balance(&inv), 99 * ONE + expected_cash);

    // Extreme remainder (.9999999): 1 share at NAV 19_999_999 yields 1 cash, not 2.
    f.env
        .ledger()
        .set_timestamp(cal.epoch + 2 * cal.day_secs + 10);
    let sub2 = desk.subscribe(&inv, &19_999_999);
    let nav_day2 = 19_999_999;
    strike(&f.env, &desk, &nav_day2);
    f.env.ledger().set_timestamp(sub2.settles_at);
    let sub2_settled = desk.settle(&sub2.id);
    assert_eq!(sub2_settled.amount_out, ONE);

    // Still on day 3 (before cutoff): redeem 1 share, strike day 3 NAV = 19_999_999.
    let red2 = desk.redeem(&inv, &1);
    strike(&f.env, &desk, &nav_day2);
    f.env.ledger().set_timestamp(red2.settles_at);
    let red2_settled = desk.settle(&red2.id);
    assert_eq!(red2_settled.amount_out, 1);
}

#[test]
fn desk_without_enough_cash_fails_cleanly_until_topped_up() {
    let cal = default_calendar();
    let f = Fixture::new(cal.clone(), ONE);
    let desk = f.desk();
    let inv = f.setup_investor(10 * ONE);

    f.env.ledger().set_timestamp(cal.epoch + 10);
    let sub = desk.subscribe(&inv, &(10 * ONE));
    strike(&f.env, &desk, &ONE);
    f.env.ledger().set_timestamp(sub.settles_at);
    desk.settle(&sub.id);

    // NAV doubles to 2.00 on day 1; desk only holds 10 cash, redemption needs 20.
    let red = desk.redeem(&inv, &(10 * ONE));
    strike(&f.env, &desk, &(2 * ONE));

    f.env.ledger().set_timestamp(red.settles_at);
    assert_eq!(
        desk.try_settle(&red.id),
        Err(Ok(DeskError::InsufficientCash))
    );
    // Order remains pending and shares are not burned.
    assert_eq!(desk.order(&red.id).status, OrderStatus::Pending);
    assert_eq!(f.share_client().balance(&f.desk_id), 10 * ONE);

    // Top up desk cash with 10 more and retry permissionless settlement.
    f.mint_cash(&f.desk_id, 10 * ONE);
    let settled = desk.settle(&red.id);
    assert_eq!(settled.status, OrderStatus::Settled);
    assert_eq!(settled.amount_out, 20 * ONE);
    assert_eq!(f.cash_client().balance(&inv), 20 * ONE);
    assert_eq!(f.share_client().balance(&f.desk_id), 0);
}

#[test]
fn auth_non_admin_and_wrong_owner_without_mock_all_auths() {
    let cal = default_calendar();
    let env = Env::default();
    env.ledger().set_timestamp(cal.epoch);

    let admin = Address::generate(&env);
    let stranger = Address::generate(&env);
    let investor = Address::generate(&env);
    let other_owner = Address::generate(&env);
    let cash_admin = Address::generate(&env);
    let share_init_admin = Address::generate(&env);

    let cash_sac = env.register_stellar_asset_contract_v2(cash_admin.clone());
    let share_sac = env.register_stellar_asset_contract_v2(share_init_admin.clone());
    share_sac.issuer().set_flag(IssuerFlags::RequiredFlag);
    share_sac.issuer().set_flag(IssuerFlags::RevocableFlag);
    share_sac
        .issuer()
        .set_flag(IssuerFlags::ClawbackEnabledFlag);

    let desk_id = env.register(
        Desk,
        DeskArgs::__constructor(
            &admin,
            &cash_sac.address(),
            &share_sac.address(),
            &cal,
            &ONE,
        ),
    );
    let desk = DeskClient::new(&env, &desk_id);
    let share_sac_client = StellarAssetClient::new(&env, &share_sac.address());
    let cash_sac_client = StellarAssetClient::new(&env, &cash_sac.address());

    // Setup using explicit MockAuths (no mock_all_auths anywhere in this test).
    env.mock_auths(&[MockAuth {
        address: &share_init_admin,
        invoke: &MockAuthInvoke {
            contract: &share_sac.address(),
            fn_name: "set_admin",
            args: (&desk_id,).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    share_sac_client.set_admin(&desk_id);

    // Non-admin calling open() fails.
    env.mock_auths(&[MockAuth {
        address: &stranger,
        invoke: &MockAuthInvoke {
            contract: &desk_id,
            fn_name: "open",
            args: ().into_val(&env),
            sub_invokes: &[],
        },
    }]);
    assert!(desk.try_open().is_err());

    // Admin open() succeeds.
    env.mock_auths(&[MockAuth {
        address: &admin,
        invoke: &MockAuthInvoke {
            contract: &desk_id,
            fn_name: "open",
            args: ().into_val(&env),
            sub_invokes: &[],
        },
    }]);
    desk.open();

    // Non-admin calling strike_nav, approve, freeze, clawback all fail.
    env.mock_auths(&[MockAuth {
        address: &stranger,
        invoke: &MockAuthInvoke {
            contract: &desk_id,
            fn_name: "strike_nav",
            args: (&ONE,).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    assert!(desk.try_strike_nav(&ONE).is_err());

    env.mock_auths(&[MockAuth {
        address: &stranger,
        invoke: &MockAuthInvoke {
            contract: &desk_id,
            fn_name: "approve",
            args: (&investor,).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    assert!(desk.try_approve(&investor).is_err());

    env.mock_auths(&[MockAuth {
        address: &stranger,
        invoke: &MockAuthInvoke {
            contract: &desk_id,
            fn_name: "freeze",
            args: (&investor,).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    assert!(desk.try_freeze(&investor).is_err());

    env.mock_auths(&[MockAuth {
        address: &stranger,
        invoke: &MockAuthInvoke {
            contract: &desk_id,
            fn_name: "clawback",
            args: (&investor, &ONE).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    assert!(desk.try_clawback(&investor, &ONE).is_err());

    // Admin approves investor and mints cash to investor.
    env.mock_auths(&[MockAuth {
        address: &admin,
        invoke: &MockAuthInvoke {
            contract: &desk_id,
            fn_name: "approve",
            args: (&investor,).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    desk.approve(&investor);

    env.mock_auths(&[MockAuth {
        address: &cash_admin,
        invoke: &MockAuthInvoke {
            contract: &cash_sac.address(),
            fn_name: "mint",
            args: (&investor, &(20 * ONE)).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    cash_sac_client.mint(&investor, &(20 * ONE));

    // Wrong owner attempting to authorize investor's subscribe fails.
    env.mock_auths(&[MockAuth {
        address: &other_owner,
        invoke: &MockAuthInvoke {
            contract: &desk_id,
            fn_name: "subscribe",
            args: (&investor, &(10 * ONE)).into_val(&env),
            sub_invokes: &[MockAuthInvoke {
                contract: &cash_sac.address(),
                fn_name: "transfer",
                args: (&investor, &desk_id, &(10 * ONE)).into_val(&env),
                sub_invokes: &[],
            }],
        },
    }]);
    assert!(desk.try_subscribe(&investor, &(10 * ONE)).is_err());

    // Investor's own auth succeeds.
    env.mock_auths(&[MockAuth {
        address: &investor,
        invoke: &MockAuthInvoke {
            contract: &desk_id,
            fn_name: "subscribe",
            args: (&investor, &(10 * ONE)).into_val(&env),
            sub_invokes: &[MockAuthInvoke {
                contract: &cash_sac.address(),
                fn_name: "transfer",
                args: (&investor, &desk_id, &(10 * ONE)).into_val(&env),
                sub_invokes: &[],
            }],
        },
    }]);
    let sub = desk.subscribe(&investor, &(10 * ONE));

    // Admin strikes NAV.
    env.mock_auths(&[MockAuth {
        address: &admin,
        invoke: &MockAuthInvoke {
            contract: &desk_id,
            fn_name: "strike_nav",
            args: (&ONE,).into_val(&env),
            sub_invokes: &[],
        },
    }]);
    env.ledger().set_timestamp(cal.epoch + cal.cutoff_secs);
    desk.strike_nav(&ONE);

    // Settlement is permissionless (empty auths).
    env.set_auths(&[]);
    env.ledger().set_timestamp(sub.settles_at);
    let settled = desk.settle(&sub.id);
    assert_eq!(settled.status, OrderStatus::Settled);
    assert_eq!(settled.amount_out, 10 * ONE);

    // Wrong owner attempting to authorize investor's redeem fails.
    env.mock_auths(&[MockAuth {
        address: &other_owner,
        invoke: &MockAuthInvoke {
            contract: &desk_id,
            fn_name: "redeem",
            args: (&investor, &(5 * ONE)).into_val(&env),
            sub_invokes: &[MockAuthInvoke {
                contract: &share_sac.address(),
                fn_name: "transfer",
                args: (&investor, &desk_id, &(5 * ONE)).into_val(&env),
                sub_invokes: &[],
            }],
        },
    }]);
    assert!(desk.try_redeem(&investor, &(5 * ONE)).is_err());

    // Investor's own auth on redeem succeeds.
    env.mock_auths(&[MockAuth {
        address: &investor,
        invoke: &MockAuthInvoke {
            contract: &desk_id,
            fn_name: "redeem",
            args: (&investor, &(5 * ONE)).into_val(&env),
            sub_invokes: &[MockAuthInvoke {
                contract: &share_sac.address(),
                fn_name: "transfer",
                args: (&investor, &desk_id, &(5 * ONE)).into_val(&env),
                sub_invokes: &[],
            }],
        },
    }]);
    let red = desk.redeem(&investor, &(5 * ONE));
    assert_eq!(red.amount_in, 5 * ONE);
}

#[test]
fn multi_week_settlement_before_epoch_and_invalid_amounts() {
    // 5 open days per week (5,6 closed), settle_days = 7 (> 1 week).
    let cal = Calendar {
        epoch: 10_000,
        day_secs: 300,
        cutoff_secs: 180,
        settle_days: 7,
        closed_mask: (1 << 5) | (1 << 6),
    };
    let f = Fixture::new(cal.clone(), ONE);
    let desk = f.desk();
    let inv = f.setup_investor(10 * ONE);

    // Before epoch: strike_nav fails with BeforeEpoch; settlement_for/next_cutoff still work.
    f.env.ledger().set_timestamp(cal.epoch - 100);
    assert_eq!(desk.try_strike_nav(&ONE), Err(Ok(DeskError::BeforeEpoch)));
    assert_eq!(
        desk.next_cutoff(&(cal.epoch - 100)),
        cal.epoch + cal.cutoff_secs
    );
    // Dealing day 0; 7 open days after 0: 1,2,3,4, 7,8,9 -> day 9.
    assert_eq!(
        desk.settlement_for(&(cal.epoch - 100)),
        cal.epoch + 9 * cal.day_secs
    );

    // Zero / negative amounts rejected.
    f.env.ledger().set_timestamp(cal.epoch + 10);
    assert_eq!(
        desk.try_subscribe(&inv, &0),
        Err(Ok(DeskError::InvalidAmount))
    );
    assert_eq!(
        desk.try_subscribe(&inv, &-5),
        Err(Ok(DeskError::InvalidAmount))
    );
    assert_eq!(desk.try_redeem(&inv, &0), Err(Ok(DeskError::InvalidAmount)));
    assert_eq!(
        desk.try_clawback(&inv, &0),
        Err(Ok(DeskError::InvalidAmount))
    );
}

#[test]
fn a_missed_nav_can_be_struck_later() {
    let f = Fixture::new(default_calendar(), ONE);
    let investor = f.setup_investor(100 * ONE);
    let desk = f.desk();
    let order = desk.subscribe(&investor, &(100 * ONE));
    assert_eq!(
        desk.try_strike_missed(&0, &ONE),
        Err(Ok(DeskError::DayNotOver))
    );

    f.env.ledger().set_timestamp(order.settles_at + 900);
    strike(&f.env, &desk, &(2 * ONE));
    assert_eq!(
        desk.try_settle(&order.id).err().unwrap(),
        Ok(DeskError::NavNotStruck)
    );
    f.env.set_auths(&[]);
    assert!(desk.try_strike_missed(&0, &ONE).is_err());

    f.env.mock_all_auths();
    desk.strike_missed(&0, &ONE);
    assert_eq!(
        desk.try_strike_missed(&0, &ONE),
        Err(Ok(DeskError::NavAlreadyStruck))
    );
    assert_eq!(desk.settle(&order.id).amount_out, 100 * ONE);
    assert_eq!(desk.nav(), 2 * ONE);
}

#[test]
fn order_list_keeps_the_latest() {
    let f = Fixture::new(default_calendar(), ONE);
    let investor = f.setup_investor(100 * ONE);
    let mut last = 0;
    for _ in 0..45 {
        last = f.desk().subscribe(&investor, &ONE).id;
    }
    let listed = f.desk().orders_of(&investor);
    assert_eq!(listed.len(), 40);
    assert_eq!(listed.last().unwrap().id, last);
}
