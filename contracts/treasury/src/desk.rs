//! Calls to the fund desk.

use ekman_interfaces::{FundDeskClient, Order, OrderStatus, Side};
use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    vec, Address, Env, IntoVal, Symbol,
};

use crate::{
    storage,
    types::{Config, Kind},
};

/// Lets the desk pull exactly `amount` of `token` during the next call.
fn allow_transfer(env: &Env, token: &Address, desk: &Address, amount: i128) {
    let me = env.current_contract_address();
    env.authorize_as_current_contract(vec![
        env,
        InvokerContractAuthEntry::Contract(SubContractInvocation {
            context: ContractContext {
                contract: token.clone(),
                fn_name: Symbol::new(env, "transfer"),
                args: (me, desk.clone(), amount).into_val(env),
            },
            sub_invocations: vec![env],
        }),
    ]);
}

fn track(env: &Env, order: &Order) {
    let mut open = storage::orders(env);
    open.push_back(order.id);
    storage::set_orders(env, &open);
}

pub fn subscribe(env: &Env, config: &Config, cash: i128) -> Order {
    allow_transfer(env, &config.cash, &config.desk, cash);
    let order =
        FundDeskClient::new(env, &config.desk).subscribe(&env.current_contract_address(), &cash);
    track(env, &order);
    storage::log(env, Kind::Subscribed, cash, order.id);
    order
}

pub fn redeem(env: &Env, config: &Config, shares: i128) -> Order {
    allow_transfer(env, &config.share, &config.desk, shares);
    let order =
        FundDeskClient::new(env, &config.desk).redeem(&env.current_contract_address(), &shares);
    track(env, &order);
    storage::log(env, Kind::Redeemed, shares, order.id);
    order
}

/// Settles orders that are due. An order the desk cannot settle yet stays open.
pub fn settle_due(env: &Env, config: &Config) {
    let desk = FundDeskClient::new(env, &config.desk);
    let now = env.ledger().timestamp();
    let mut open = vec![env];
    for id in storage::orders(env).iter() {
        let mut order = desk.order(&id);
        if order.status == OrderStatus::Pending && now >= order.settles_at {
            if let Ok(Ok(settled)) = desk.try_settle(&id) {
                order = settled;
            }
        }
        let kind = match (order.status, order.side) {
            (OrderStatus::Pending, _) => {
                open.push_back(id);
                continue;
            }
            (OrderStatus::Refunded, _) => Kind::Refunded,
            (OrderStatus::Settled, Side::Subscribe) => Kind::SharesReceived,
            (OrderStatus::Settled, Side::Redeem) => Kind::CashReceived,
        };
        storage::log(env, kind, order.amount_out, id);
    }
    storage::set_orders(env, &open);
}
