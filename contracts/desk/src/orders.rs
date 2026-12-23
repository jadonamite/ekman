use ekman_interfaces::{Order, OrderStatus, Side, NAV_SCALE};
use soroban_sdk::{
    token::{StellarAssetClient, TokenClient},
    Address, Env, Vec,
};

use crate::{calendar, error::DeskError, events, storage};

/// Returns whether `investor` is currently authorized on the share SAC.
pub fn is_allowed(env: &Env, investor: &Address) -> bool {
    let share = storage::share(env);
    StellarAssetClient::new(env, &share).authorized(investor)
}

/// Moves cash from `investor` to the desk and queues a subscription order.
pub fn subscribe(env: &Env, investor: Address, cash: i128) -> Result<Order, DeskError> {
    investor.require_auth();

    if cash <= 0 {
        return Err(DeskError::InvalidAmount);
    }
    if !is_allowed(env, &investor) {
        return Err(DeskError::NotAllowed);
    }

    let cal = storage::calendar(env);
    let now = env.ledger().timestamp();
    let dealing_day = calendar::dealing_day_at(&cal, now)?;
    let settles_at = calendar::settlement_at_for_dealing_day(&cal, dealing_day)?;

    let cash_token = storage::cash(env);
    TokenClient::new(env, &cash_token).transfer(&investor, env.current_contract_address(), &cash);

    let id = storage::allocate_order_id(env);
    let order = Order {
        id,
        investor: investor.clone(),
        side: Side::Subscribe,
        amount_in: cash,
        amount_out: 0,
        dealing_day,
        settles_at,
        status: OrderStatus::Pending,
    };

    storage::set_order(env, &order);
    storage::append_investor_order_id(env, &investor, id);

    events::OrderPlaced {
        order_id: id,
        investor,
        side: Side::Subscribe,
        amount_in: cash,
        dealing_day,
        settles_at,
    }
    .publish(env);

    Ok(order)
}

/// Moves shares from `investor` to the desk and queues a redemption order.
pub fn redeem(env: &Env, investor: Address, shares: i128) -> Result<Order, DeskError> {
    investor.require_auth();

    if shares <= 0 {
        return Err(DeskError::InvalidAmount);
    }
    if !is_allowed(env, &investor) {
        return Err(DeskError::NotAllowed);
    }

    let cal = storage::calendar(env);
    let now = env.ledger().timestamp();
    let dealing_day = calendar::dealing_day_at(&cal, now)?;
    let settles_at = calendar::settlement_at_for_dealing_day(&cal, dealing_day)?;

    let share_token = storage::share(env);
    TokenClient::new(env, &share_token).transfer(
        &investor,
        env.current_contract_address(),
        &shares,
    );

    let id = storage::allocate_order_id(env);
    let order = Order {
        id,
        investor: investor.clone(),
        side: Side::Redeem,
        amount_in: shares,
        amount_out: 0,
        dealing_day,
        settles_at,
        status: OrderStatus::Pending,
    };

    storage::set_order(env, &order);
    storage::append_investor_order_id(env, &investor, id);

    events::OrderPlaced {
        order_id: id,
        investor,
        side: Side::Redeem,
        amount_in: shares,
        dealing_day,
        settles_at,
    }
    .publish(env);

    Ok(order)
}

/// Settles a pending order once `now >= settles_at` and its dealing day NAV is struck.
pub fn settle(env: &Env, order_id: u64) -> Result<Order, DeskError> {
    let mut order = storage::get_order(env, order_id).ok_or(DeskError::OrderNotFound)?;
    if order.status != OrderStatus::Pending {
        return Err(DeskError::AlreadySettled);
    }
    if env.ledger().timestamp() < order.settles_at {
        return Err(DeskError::TooEarly);
    }

    let nav = storage::nav_for(env, order.dealing_day).ok_or(DeskError::NavNotStruck)?;
    let desk = env.current_contract_address();

    match order.side {
        Side::Subscribe => {
            if is_allowed(env, &order.investor) {
                let shares_out = order
                    .amount_in
                    .checked_mul(NAV_SCALE)
                    .ok_or(DeskError::Overflow)?
                    .checked_div(nav)
                    .ok_or(DeskError::Overflow)?;
                if shares_out > 0 {
                    let share_token = storage::share(env);
                    StellarAssetClient::new(env, &share_token).mint(&order.investor, &shares_out);
                }
                order.amount_out = shares_out;
                order.status = OrderStatus::Settled;
            } else {
                let cash_token = storage::cash(env);
                TokenClient::new(env, &cash_token).transfer(
                    &desk,
                    &order.investor,
                    &order.amount_in,
                );
                order.amount_out = order.amount_in;
                order.status = OrderStatus::Refunded;
            }
        }
        Side::Redeem => {
            let cash_out = order
                .amount_in
                .checked_mul(nav)
                .ok_or(DeskError::Overflow)?
                .checked_div(NAV_SCALE)
                .ok_or(DeskError::Overflow)?;
            let cash_token = storage::cash(env);
            let cash_client = TokenClient::new(env, &cash_token);
            if cash_out > 0 && cash_client.balance(&desk) < cash_out {
                return Err(DeskError::InsufficientCash);
            }

            let share_token = storage::share(env);
            StellarAssetClient::new(env, &share_token).burn(&desk, &order.amount_in);
            if cash_out > 0 {
                cash_client.transfer(&desk, &order.investor, &cash_out);
            }
            order.amount_out = cash_out;
            order.status = OrderStatus::Settled;
        }
    }

    storage::set_order(env, &order);

    events::OrderSettled {
        order_id: order.id,
        investor: order.investor.clone(),
        side: order.side,
        status: order.status,
        amount_out: order.amount_out,
        nav,
    }
    .publish(env);

    Ok(order)
}

pub fn order(env: &Env, order_id: u64) -> Result<Order, DeskError> {
    storage::get_order(env, order_id).ok_or(DeskError::OrderNotFound)
}

pub fn orders_of(env: &Env, investor: Address) -> Vec<Order> {
    let ids = storage::investor_order_ids(env, &investor);
    let mut out = Vec::new(env);
    for id in ids.iter() {
        if let Some(o) = storage::get_order(env, id) {
            out.push_back(o);
        }
    }
    out
}
