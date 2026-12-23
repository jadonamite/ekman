use ekman_interfaces::Calendar;

use crate::error::DeskError;

const WEEK_MASK: u32 = 0x7f;

/// Validates calendar invariants required for dealing and settlement math.
pub fn validate_calendar(cal: &Calendar) -> Result<(), DeskError> {
    if cal.day_secs == 0
        || cal.cutoff_secs == 0
        || cal.cutoff_secs >= cal.day_secs
        || cal.settle_days == 0
        || (cal.closed_mask & WEEK_MASK) == WEEK_MASK
    {
        return Err(DeskError::InvalidCalendar);
    }
    Ok(())
}

/// Returns whether `day` is an open dealing day under `cal`.
pub fn is_open_day(cal: &Calendar, day: u64) -> bool {
    let weekday = (day % 7) as u32;
    (cal.closed_mask & (1u32 << weekday)) == 0
}

/// Returns the fund day index at timestamp `at` (requires `at >= cal.epoch`).
pub fn current_day(cal: &Calendar, at: u64) -> Result<u64, DeskError> {
    let elapsed = at.checked_sub(cal.epoch).ok_or(DeskError::BeforeEpoch)?;
    Ok(elapsed / cal.day_secs)
}

/// Returns the first open day `>= start_day`.
pub fn first_open_day_from(cal: &Calendar, start_day: u64) -> Result<u64, DeskError> {
    let mut day = start_day;
    for _ in 0..7 {
        if is_open_day(cal, day) {
            return Ok(day);
        }
        day = day.checked_add(1).ok_or(DeskError::Overflow)?;
    }
    Err(DeskError::InvalidCalendar)
}

/// Returns the open day that is `open_days` open days strictly after `start_day`.
pub fn add_open_days(cal: &Calendar, start_day: u64, open_days: u32) -> Result<u64, DeskError> {
    if open_days == 0 {
        return Ok(start_day);
    }

    let open_per_week = 7 - (cal.closed_mask & WEEK_MASK).count_ones();
    if open_per_week == 0 {
        return Err(DeskError::InvalidCalendar);
    }

    let mut cursor = start_day.checked_add(1).ok_or(DeskError::Overflow)?;
    let mut remaining = open_days;

    if remaining > open_per_week {
        let full_weeks = (remaining - 1) / open_per_week;
        let skip_days = u64::from(full_weeks)
            .checked_mul(7)
            .ok_or(DeskError::Overflow)?;
        cursor = cursor.checked_add(skip_days).ok_or(DeskError::Overflow)?;
        remaining -= full_weeks * open_per_week;
    }

    loop {
        if is_open_day(cal, cursor) {
            remaining -= 1;
            if remaining == 0 {
                return Ok(cursor);
            }
        }
        cursor = cursor.checked_add(1).ok_or(DeskError::Overflow)?;
    }
}

/// Returns the start timestamp of `day`.
pub fn day_start(cal: &Calendar, day: u64) -> Result<u64, DeskError> {
    let offset = day.checked_mul(cal.day_secs).ok_or(DeskError::Overflow)?;
    cal.epoch.checked_add(offset).ok_or(DeskError::Overflow)
}

/// Returns the dealing day for an order placed at timestamp `at`.
pub fn dealing_day_at(cal: &Calendar, at: u64) -> Result<u64, DeskError> {
    if at < cal.epoch {
        return first_open_day_from(cal, 0);
    }
    let elapsed = at - cal.epoch;
    let day = elapsed / cal.day_secs;
    let offset = elapsed % cal.day_secs;
    if is_open_day(cal, day) && offset < cal.cutoff_secs {
        Ok(day)
    } else {
        let next = day.checked_add(1).ok_or(DeskError::Overflow)?;
        first_open_day_from(cal, next)
    }
}

/// Returns the settlement timestamp for orders dealing on `dealing_day`.
pub fn settlement_at_for_dealing_day(cal: &Calendar, dealing_day: u64) -> Result<u64, DeskError> {
    let settle_day = add_open_days(cal, dealing_day, cal.settle_days)?;
    day_start(cal, settle_day)
}

/// Returns the settlement timestamp for an order placed at `at`.
pub fn settlement_for(cal: &Calendar, at: u64) -> Result<u64, DeskError> {
    let dealing_day = dealing_day_at(cal, at)?;
    settlement_at_for_dealing_day(cal, dealing_day)
}

/// Returns the first cut-off timestamp strictly after `at` on an open day.
pub fn next_cutoff(cal: &Calendar, at: u64) -> Result<u64, DeskError> {
    let dealing_day = dealing_day_at(cal, at)?;
    day_start(cal, dealing_day)?
        .checked_add(cal.cutoff_secs)
        .ok_or(DeskError::Overflow)
}
