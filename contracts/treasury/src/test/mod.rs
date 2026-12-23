mod access;
mod mock_desk;
mod simulation;
mod sweeps;

use ekman_interfaces::{Calendar, NAV_SCALE};
use soroban_sdk::{
    testutils::{Address as _, EnvTestConfig, IssuerFlags, Ledger},
    token::{StellarAssetClient, TokenClient},
    Address, Env,
};

use crate::{Policy, Treasury, TreasuryClient};
use mock_desk::{MockDesk, MockDeskClient};

/// One unit of cash or shares.
pub const ONE: i128 = 10_000_000;
pub const DAY: u64 = 86_400;
pub const CUTOFF: u64 = 15 * 3_600;
pub const EPOCH: u64 = 1_000 * DAY;

pub struct Setup {
    pub env: Env,
    pub owner: Address,
    pub payee: Address,
    pub cash: Address,
    pub share: Address,
    pub desk: MockDeskClient<'static>,
    pub treasury: TreasuryClient<'static>,
}

pub fn default_policy() -> Policy {
    Policy {
        margin: 5_000 * ONE,
        lead_secs: 0,
        min_sweep: 100 * ONE,
    }
}

impl Setup {
    /// A treasury approved by the fund, holding `cash` units, at the start of fund day 0.
    pub fn new(cash: i128, policy: Policy) -> Self {
        let env = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        env.cost_estimate().budget().reset_unlimited();
        env.mock_all_auths();
        env.ledger().set_timestamp(EPOCH);
        let owner = Address::generate(&env);
        let payee = Address::generate(&env);

        let cash_sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
        let share_sac = env.register_stellar_asset_contract_v2(Address::generate(&env));
        for flag in [
            IssuerFlags::RequiredFlag,
            IssuerFlags::RevocableFlag,
            IssuerFlags::ClawbackEnabledFlag,
        ] {
            share_sac.issuer().set_flag(flag);
        }
        let calendar = Calendar {
            epoch: EPOCH,
            day_secs: DAY,
            cutoff_secs: CUTOFF,
            settle_days: 1,
            closed_mask: 0,
        };
        let desk_id = env.register(
            MockDesk,
            (cash_sac.address(), share_sac.address(), calendar, NAV_SCALE),
        );
        let desk = MockDeskClient::new(&env, &desk_id);
        StellarAssetClient::new(&env, &share_sac.address()).set_admin(&desk_id);
        desk.allow(&desk_id, &true);

        let id = env.register(
            Treasury,
            (
                &owner,
                cash_sac.address(),
                share_sac.address(),
                &desk_id,
                policy,
            ),
        );
        desk.allow(&id, &true);
        let minter = StellarAssetClient::new(&env, &cash_sac.address());
        minter.mint(&id, &(cash * ONE));
        minter.mint(&desk_id, &(1_000_000 * ONE));
        Setup {
            treasury: TreasuryClient::new(&env, &id),
            cash: cash_sac.address(),
            share: share_sac.address(),
            env,
            owner,
            payee,
            desk,
        }
    }

    /// Moves to `secs` into fund day `day`.
    pub fn at(&self, day: u64, secs: u64) {
        self.env.ledger().set_timestamp(time(day, secs));
    }

    pub fn cash_of(&self, who: &Address) -> i128 {
        TokenClient::new(&self.env, &self.cash).balance(who)
    }

    pub fn cash(&self) -> i128 {
        self.cash_of(&self.treasury.address)
    }

    pub fn shares(&self) -> i128 {
        TokenClient::new(&self.env, &self.share).balance(&self.treasury.address)
    }

    /// Adds a payout of `units` as the owner.
    pub fn payout(&self, units: i128, due: u64) -> u64 {
        self.env.mock_all_auths();
        let id = self.treasury.add_payout(&self.payee, &(units * ONE), &due);
        self.env.set_auths(&[]);
        id
    }

    /// Drops every mocked signature, so later calls carry no approval at all.
    pub fn no_auth(&self) {
        self.env.set_auths(&[]);
    }
}

pub fn time(day: u64, secs: u64) -> u64 {
    EPOCH + day * DAY + secs
}
