use super::*;
use crate::Error;

#[test]
fn strangers_cannot_use_owner_calls() {
    let s = Setup::new(100_000, default_policy());
    let id = s.payout(10, time(5, 0));
    let t = &s.treasury;
    let thief = Address::generate(&s.env);
    assert!(t.try_add_payout(&thief, &ONE, &time(5, 0)).is_err());
    assert!(t.try_cancel_payout(&id).is_err());
    assert!(t.try_set_policy(&default_policy()).is_err());
    assert!(t.try_set_paused(&true).is_err());
    assert!(t.try_withdraw(&thief, &ONE).is_err());
    assert!(t.try_redeem_all().is_err());
    assert_eq!(s.cash(), 100_000 * ONE);
    assert_eq!(t.payouts().len(), 1);
    assert!(!t.paused());
}

#[test]
fn anyone_can_sweep_but_repeating_it_changes_nothing() {
    let s = Setup::new(100_000, default_policy());
    s.no_auth();
    s.treasury.sweep();
    for _ in 0..5 {
        s.treasury.sweep();
    }
    assert_eq!(s.treasury.open_orders().len(), 1);
    assert_eq!(s.cash(), 5_000 * ONE);
}

#[test]
fn payouts_go_out_once_on_time_to_the_stored_payee() {
    let s = Setup::new(100_000, default_policy());
    let id = s.payout(1_000, time(1, 0));
    s.at(0, DAY - 1);
    assert_eq!(s.treasury.try_pay(&id), Err(Ok(Error::NotDue.into())));
    s.at(1, 0);
    s.treasury.pay(&id);
    assert_eq!(s.cash_of(&s.payee), 1_000 * ONE);
    assert_eq!(
        s.treasury.try_pay(&id),
        Err(Ok(Error::PayoutNotFound.into()))
    );
}

#[test]
fn cancelled_payouts_cannot_be_paid() {
    let s = Setup::new(100_000, default_policy());
    let id = s.payout(1_000, time(1, 0));
    s.env.mock_all_auths();
    s.treasury.cancel_payout(&id);
    s.at(1, 0);
    assert_eq!(
        s.treasury.try_pay(&id),
        Err(Ok(Error::PayoutNotFound.into()))
    );
}

#[test]
fn pausing_stops_sweeps_and_payouts() {
    let s = Setup::new(100_000, default_policy());
    let id = s.payout(1_000, time(1, 0));
    s.env.mock_all_auths();
    s.treasury.set_paused(&true);
    s.at(1, 0);
    assert_eq!(s.treasury.try_sweep(), Err(Ok(Error::Paused.into())));
    assert_eq!(s.treasury.try_pay(&id), Err(Ok(Error::Paused.into())));
    s.treasury.withdraw(&s.owner, &ONE);
}

#[test]
fn bad_input_is_refused() {
    let s = Setup::new(1_000, default_policy());
    let t = &s.treasury;
    let due = time(1, 0);
    let refused = |r, e: Error| assert_eq!(r, Err(Ok(e.into())));
    refused(t.try_add_payout(&s.payee, &0, &due), Error::InvalidAmount);
    refused(t.try_add_payout(&s.payee, &ONE, &EPOCH), Error::DueInPast);
    refused(
        t.try_add_payout(&t.address, &ONE, &due),
        Error::InvalidPayee,
    );
    let bad = Policy {
        margin: -1,
        ..default_policy()
    };
    assert_eq!(t.try_set_policy(&bad), Err(Ok(Error::InvalidPolicy.into())));
    assert_eq!(
        t.try_withdraw(&s.owner, &-1),
        Err(Ok(Error::InvalidAmount.into()))
    );
    for _ in 0..50 {
        t.add_payout(&s.payee, &ONE, &due);
    }
    refused(
        t.try_add_payout(&s.payee, &ONE, &due),
        Error::TooManyPayouts,
    );
}
