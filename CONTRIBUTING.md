# Contributing to Ekman

This guide covers setting up the repo, how its parts connect, how to run the tests, and where a real fund would replace the stand-in one.

## Setup

You need:

- Node 22.13 or later, and pnpm
- Rust 1.91 or later, with the `wasm32v1-none` target (`rustup target add wasm32v1-none`)
- The [Stellar CLI](https://developers.stellar.org/docs/tools/cli/install-cli)

```bash
git clone https://github.com/jadonamite/ekman && cd ekman
pnpm install
pnpm demo
```

`pnpm demo` builds the contracts, makes test accounts with Friendbot (the testnet faucet), deploys a treasury and a stand-in fund to testnet, and starts the keeper and the dashboard at http://localhost:4310. It needs no keys or environment variables. If a tool is missing, it prints the command that installs it.

To work only on the dashboard, `pnpm dev` starts it against your last local deployment, or against the recorded testnet run if you have none.

## How the parts fit

```
contracts/interfaces   FundDesk trait and the Order and Calendar types both contracts share
contracts/treasury     the treasury contract: payout schedule, buffer rule, sweep, pay
contracts/desk         the stand-in fund desk: daily price, cut-off, delayed settlement, approve and freeze
scripts                deploy, demo, keeper, hosted service, verify (Node, plain ES modules)
web                    landing page and dashboard (Next.js 15, React 19)
deployments            the recorded testnet deployment that `pnpm verify` checks
```

**Contracts.** The treasury holds two tokens: cash (USDC or a test dollar) and fund shares. It never talks to a fund directly. Every fund call goes through the `FundDesk` trait in `contracts/interfaces/src/lib.rs`, and `contracts/treasury/src/desk.rs` is the only file that calls it. `planner.rs` decides each sweep and has no storage or token calls, so it can be tested on its own.

**Scripts.** `scripts/lib/tx.mjs` builds, simulates and sends transactions. `scripts/lib/deploy.mjs` deploys a treasury and a fund. `scripts/lib/keeper.mjs` calls `sweep` and `pay` on time. `scripts/service.mjs` is the hosted service behind ekman.namite.xyz: it opens one treasury per visitor, runs the keeper for all of them and hands out test dollars. Its keys come from one seed (`EKMAN_SEED`), and the list of treasuries is kept as data entries on a Stellar account, so it needs no database.

**Web.** `web/lib/chain.ts` reads a treasury over Stellar RPC into one `TreasurySnapshot` (`web/lib/types.ts`). The API route `web/app/api/treasury` serves that snapshot and the dashboard polls it. Signing happens in the browser (`web/lib/owner.ts` and `web/lib/wallet.ts`), with the Varial wallet or a test key that never leaves the browser.

The dashboard lives in `web/components/treasury`:

| File | What it holds |
| --- | --- |
| `treasury-dashboard.tsx` | The page: which sections show on the dashboard and on the balance page, and the money forms |
| `dashboard/use-treasury.ts` | The live snapshot: polling, stale reads, the owner's wallet balance |
| `dashboard/use-actions.ts` | Sending actions, the pop-up receipt, retries |
| `dashboard/action-text.ts` | What the receipt says for each action |
| `dashboard/headings.tsx` | The page headings: next move, balance, example note |
| `dashboard/overview-grid.tsx` | The cards and the cash and fund graph |
| `dashboard/payouts-section.tsx` | Upcoming payouts with Add, Pay and Cancel |
| `dashboard/balance-sections.tsx` | Open orders and history |
| `dashboard/tables.tsx` | The payout, order and history tables |
| `dashboard/states.tsx` | Warnings: frozen shares, a short payout, a pause |
| `cards/` | The four dashboard cards |
| `opening/` | Opening a treasury, and the action pop-up |

## Running the tests

| Command | What it covers |
| --- | --- |
| `pnpm test` | Contract tests (`cargo test --workspace`), including random payout schedules against the real desk with one-, two- and three-day settlement |
| `pnpm test:scripts` | Service, keeper, faucet and transaction tests |
| `pnpm --filter @ekman/web test` | Dashboard logic: cash split, graphs, receipt barcode, error messages |
| `pnpm --filter @ekman/web typecheck` | TypeScript across the web app |
| `pnpm --filter @ekman/web build` | Production build, which also runs the linter |
| `pnpm verify` | Checks every contract and transaction in `deployments/testnet.json` on chain. Needs network access, no keys |

Run the first four before opening a pull request. The contract tests take a few minutes because of the simulations.

## Where a real fund plugs in

The stand-in desk exists because real tokenized money-market funds only accept approved investors. To use a real one:

1. **Write an adapter contract that implements `FundDesk`** (`contracts/interfaces/src/lib.rs`). The treasury needs `subscribe`, `redeem`, `settle` and `order` to place and finish orders; `next_cutoff`, `settlement_for` and `calendar` to time them; `nav` and `nav_for` to price shares; and `is_allowed` to know whether the fund has approved it. `contracts/desk` is a working example of every method.
2. **Keep the token pull the same.** On `subscribe` and `redeem`, the treasury authorizes the desk to take exactly the order amount of cash or shares in that call (`allow_transfer` in `contracts/treasury/src/desk.rs`). The adapter must pull the tokens itself, from the treasury to the adapter, in the same call.
3. **Deploy the treasury with the adapter's address** as `desk` and the fund's share token as `share`. These cannot change after deployment.
4. **Get the treasury's contract address approved by the fund's issuer**, the same way a person would be onboarded. Until it is, `plan()` returns the reason `NotAllowed` and cash stays in the treasury.
5. **Point the scripts and site at it.** `scripts/lib/fund.mjs` creates and runs the stand-in fund, and is the piece to replace. `NEXT_PUBLIC_EKMAN_NETWORK=mainnet` switches the site to the public network and Circle's USDC.

The hard part is step 1. Most real funds take orders through a transfer agent off chain, so an adapter would need an operator that relays each order and settles it once the fund confirms. See [INTEGRATION.md](INTEGRATION.md) for what that means in practice.

## Conventions

- Keep code comments short and about what the code does.
- Plans, notes, experiments and one-off scripts go in `workbench/`, which git ignores.
- Every setting the README lists is one the code reads. Remove a setting from the README when the code stops reading it.
