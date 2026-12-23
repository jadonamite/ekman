use super::*;

/// Small deterministic generator, so a failing seed can be replayed.
struct Rng(u64);

impl Rng {
    fn below(&mut self, n: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % n
    }
}

/// Runs 20 fund days with random payouts and random extra sweeps. A payout stays on the
/// schedule only if it was payable when added, and must then be paid the second it is due.
fn run(seed: u64) -> u32 {
    let mut rng = Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1);
    let s = Setup::new(
        200_000,
        Policy {
            margin: ONE,
            lead_secs: rng.below(2) * 3_600,
            min_sweep: ONE,
        },
    );
    let mut paid = 0;
    for day in 0..20 {
        // A keeper calls after settlement and just before the cut-off.
        let mut calls = std::vec![0, CUTOFF - 1];
        for _ in 0..rng.below(4) {
            calls.push(rng.below(DAY));
        }
        calls.extend(
            s.treasury
                .payouts()
                .iter()
                .filter(|p| p.due >= time(day, 0) && p.due < time(day + 1, 0))
                .map(|p| p.due - time(day, 0)),
        );
        calls.sort();
        for secs in calls {
            s.at(day, secs);
            s.treasury.sweep();
            let now = time(day, secs);
            for p in s.treasury.payouts().iter().filter(|p| p.due <= now) {
                assert_eq!(p.due, now, "seed {seed}: payout {} was late", p.id);
                s.treasury.pay(&p.id);
                paid += 1;
            }
            assert_eq!(
                s.treasury.plan().short_payout,
                None,
                "seed {seed}: short on day {day}"
            );
            if rng.below(3) == 0 {
                let due = now + 1 + rng.below(6 * DAY);
                // Nothing may fall due between two calls on the day it is added.
                if due < time(day + 1, 0) {
                    continue;
                }
                let id = s.payout(1 + rng.below(40_000) as i128, due);
                if s.treasury.plan().short_payout.is_some() {
                    s.env.mock_all_auths();
                    s.treasury.cancel_payout(&id);
                    s.no_auth();
                }
                // Without this, a payout added just before the cut-off could miss it.
                s.treasury.sweep();
            }
        }
    }
    paid
}

fn run_seeds(seeds: core::ops::Range<u64>) {
    let paid: u32 = seeds.map(run).sum();
    assert!(paid > 100, "only {paid} payouts were exercised");
}

#[test]
fn payable_payouts_are_always_paid_on_time_a() {
    run_seeds(1..76);
}

#[test]
fn payable_payouts_are_always_paid_on_time_b() {
    run_seeds(76..151);
}

#[test]
fn payable_payouts_are_always_paid_on_time_c() {
    run_seeds(151..226);
}

#[test]
fn payable_payouts_are_always_paid_on_time_d() {
    run_seeds(226..301);
}
