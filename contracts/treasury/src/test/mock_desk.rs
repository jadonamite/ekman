//! A small desk with an open calendar, for testing the treasury alone.

use ekman_interfaces::{Calendar, FundDesk, Order, OrderStatus, Side, NAV_SCALE};
use soroban_sdk::{
    contract, contractimpl, contracttype,
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

#[contracttype]
enum Key {
    Cash,
    Share,
    Calendar,
    Nav,
    Broken,
    Count,
    Order(u64),
}

#[contract]
pub struct MockDesk;

fn get<T: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, key: Key) -> T {
    env.storage().instance().get(&key).unwrap()
}

fn dealing_day(c: &Calendar, at: u64) -> u64 {
    let t = at - c.epoch;
    t / c.day_secs + u64::from(t % c.day_secs >= c.cutoff_secs)
}

fn place(env: &Env, investor: Address, side: Side, amount: i128, token: Address) -> Order {
    investor.require_auth();
    TokenClient::new(env, &token).transfer(&investor, env.current_contract_address(), &amount);
    let c: Calendar = get(env, Key::Calendar);
    let id: u64 = env.storage().instance().get(&Key::Count).unwrap_or(0) + 1;
    let day = dealing_day(&c, env.ledger().timestamp());
    let order = Order {
        id,
        investor,
        side,
        amount_in: amount,
        amount_out: 0,
        dealing_day: day,
        settles_at: c.epoch + (day + u64::from(c.settle_days)) * c.day_secs,
        status: OrderStatus::Pending,
    };
    env.storage().instance().set(&Key::Count, &id);
    env.storage().instance().set(&Key::Order(id), &order);
    order
}

#[contractimpl]
impl MockDesk {
    pub fn __constructor(env: Env, cash: Address, share: Address, calendar: Calendar, nav: i128) {
        let s = env.storage().instance();
        s.set(&Key::Cash, &cash);
        s.set(&Key::Share, &share);
        s.set(&Key::Calendar, &calendar);
        s.set(&Key::Nav, &nav);
        s.set(&Key::Broken, &false);
    }

    pub fn allow(env: Env, who: Address, allowed: bool) {
        StellarAssetClient::new(&env, &get(&env, Key::Share)).set_authorized(&who, &allowed);
    }

    pub fn claw(env: Env, who: Address, shares: i128) {
        StellarAssetClient::new(&env, &get(&env, Key::Share)).clawback(&who, &shares);
    }

    pub fn set_nav(env: Env, nav: i128) {
        env.storage().instance().set(&Key::Nav, &nav);
    }

    pub fn set_broken(env: Env, broken: bool) {
        env.storage().instance().set(&Key::Broken, &broken);
    }
}

#[contractimpl]
impl FundDesk for MockDesk {
    fn subscribe(env: Env, investor: Address, cash: i128) -> Order {
        let token = get(&env, Key::Cash);
        place(&env, investor, Side::Subscribe, cash, token)
    }

    fn redeem(env: Env, investor: Address, shares: i128) -> Order {
        let token = get(&env, Key::Share);
        place(&env, investor, Side::Redeem, shares, token)
    }

    fn settle(env: Env, order_id: u64) -> Order {
        assert!(!get::<bool>(&env, Key::Broken), "desk offline");
        let mut o: Order = get(&env, Key::Order(order_id));
        assert!(o.status == OrderStatus::Pending);
        assert!(env.ledger().timestamp() >= o.settles_at);
        let nav: i128 = get(&env, Key::Nav);
        let me = env.current_contract_address();
        let cash = TokenClient::new(&env, &get(&env, Key::Cash));
        let share = StellarAssetClient::new(&env, &get(&env, Key::Share));
        o.status = OrderStatus::Settled;
        match o.side {
            Side::Subscribe if !share.authorized(&o.investor) => {
                o.status = OrderStatus::Refunded;
                o.amount_out = o.amount_in;
                cash.transfer(&me, &o.investor, &o.amount_out);
            }
            Side::Subscribe => {
                o.amount_out = o.amount_in * NAV_SCALE / nav;
                share.mint(&o.investor, &o.amount_out);
            }
            Side::Redeem => {
                o.amount_out = o.amount_in * nav / NAV_SCALE;
                cash.transfer(&me, &o.investor, &o.amount_out);
            }
        }
        env.storage().instance().set(&Key::Order(order_id), &o);
        o
    }

    fn order(env: Env, order_id: u64) -> Order {
        get(&env, Key::Order(order_id))
    }

    fn settlement_for(env: Env, at: u64) -> u64 {
        let c: Calendar = get(&env, Key::Calendar);
        c.epoch + (dealing_day(&c, at) + u64::from(c.settle_days)) * c.day_secs
    }

    fn next_cutoff(env: Env, at: u64) -> u64 {
        let c: Calendar = get(&env, Key::Calendar);
        let day = dealing_day(&c, at);
        c.epoch + day * c.day_secs + c.cutoff_secs
    }

    fn nav(env: Env) -> i128 {
        get(&env, Key::Nav)
    }

    fn nav_for(_env: Env, _day: u64) -> Option<i128> {
        None
    }

    fn calendar(env: Env) -> Calendar {
        get(&env, Key::Calendar)
    }

    fn is_allowed(env: Env, investor: Address) -> bool {
        StellarAssetClient::new(&env, &get(&env, Key::Share)).authorized(&investor)
    }
}
