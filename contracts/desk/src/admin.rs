use ekman_interfaces::Calendar;
use soroban_sdk::{
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

use crate::{calendar, error::DeskError, events, storage};

/// Initializes desk configuration and validates calendar and initial NAV.
pub fn init(
    env: &Env,
    admin: Address,
    cash: Address,
    share: Address,
    cal: Calendar,
    first_nav: i128,
) -> Result<(), DeskError> {
    calendar::validate_calendar(&cal)?;
    if first_nav <= 0 {
        return Err(DeskError::InvalidNav);
    }

    storage::set_config(env, &admin, &cash, &share, &cal, first_nav);
    events::DeskInitialized {
        admin,
        cash,
        share,
        first_nav,
    }
    .publish(env);
    Ok(())
}

/// Authorizes the desk contract itself to hold and burn share tokens.
/// Must be called once by the admin after moving share SAC admin to the desk.
pub fn open(env: &Env) -> Result<(), DeskError> {
    let admin = storage::admin(env);
    admin.require_auth();

    if storage::is_opened(env) {
        return Err(DeskError::AlreadyOpen);
    }

    let desk = env.current_contract_address();
    let share = storage::share(env);
    StellarAssetClient::new(env, &share).set_authorized(&desk, &true);
    storage::set_opened(env, true);

    events::DeskOpened { desk }.publish(env);
    Ok(())
}

/// Records the NAV for the current open fund day, once per day.
pub fn strike_nav(env: &Env, nav: i128) -> Result<(), DeskError> {
    let admin = storage::admin(env);
    admin.require_auth();

    if nav <= 0 {
        return Err(DeskError::InvalidNav);
    }

    let cal = storage::calendar(env);
    let now = env.ledger().timestamp();
    let day = calendar::current_day(&cal, now)?;
    if !calendar::is_open_day(&cal, day) {
        return Err(DeskError::ClosedDay);
    }
    // Orders for the day must all be in before it is priced.
    if now < calendar::day_start(&cal, day)? + cal.cutoff_secs {
        return Err(DeskError::BeforeCutoff);
    }
    if storage::nav_for(env, day).is_some() {
        return Err(DeskError::NavAlreadyStruck);
    }

    storage::set_nav_for(env, day, nav);
    storage::set_latest_nav(env, nav);

    events::NavStruck { day, nav }.publish(env);
    Ok(())
}

/// Records the NAV for a past open day that was missed, so its orders can settle.
pub fn strike_missed(env: &Env, day: u64, nav: i128) -> Result<(), DeskError> {
    let admin = storage::admin(env);
    admin.require_auth();

    if nav <= 0 {
        return Err(DeskError::InvalidNav);
    }
    let cal = storage::calendar(env);
    if day >= calendar::current_day(&cal, env.ledger().timestamp())? {
        return Err(DeskError::DayNotOver);
    }
    if !calendar::is_open_day(&cal, day) {
        return Err(DeskError::ClosedDay);
    }
    if storage::nav_for(env, day).is_some() {
        return Err(DeskError::NavAlreadyStruck);
    }

    storage::set_nav_for(env, day, nav);
    events::NavStruck { day, nav }.publish(env);
    Ok(())
}

/// Authorizes an investor to hold and transfer fund shares.
pub fn approve(env: &Env, investor: Address) -> Result<(), DeskError> {
    let admin = storage::admin(env);
    admin.require_auth();

    let share = storage::share(env);
    StellarAssetClient::new(env, &share).set_authorized(&investor, &true);

    events::InvestorApproved { investor }.publish(env);
    Ok(())
}

/// Revokes an investor's authorization on the share token.
pub fn freeze(env: &Env, investor: Address) -> Result<(), DeskError> {
    let admin = storage::admin(env);
    admin.require_auth();

    let share = storage::share(env);
    StellarAssetClient::new(env, &share).set_authorized(&investor, &false);

    events::InvestorFrozen { investor }.publish(env);
    Ok(())
}

/// Claws back `shares` from `investor` via the share SAC.
pub fn clawback(env: &Env, investor: Address, shares: i128) -> Result<(), DeskError> {
    let admin = storage::admin(env);
    admin.require_auth();

    if shares <= 0 {
        return Err(DeskError::InvalidAmount);
    }

    let share = storage::share(env);
    if TokenClient::new(env, &share).balance(&investor) < shares {
        return Err(DeskError::InsufficientShares);
    }

    StellarAssetClient::new(env, &share).clawback(&investor, &shares);

    events::SharesClawedBack { investor, shares }.publish(env);
    Ok(())
}
