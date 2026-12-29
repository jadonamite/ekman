# Using Ekman from another product

This note is for a team that wants Ekman's treasury inside its own product: a payroll app, a marketplace paying sellers, a payments business holding float. It covers the contract calls, what could become a package or an API, what is missing, and how feasible this is today.

## The short answer

On testnet, a product can drive Ekman today by calling the treasury contract directly and running its own keeper. That takes days, not weeks. With real money it cannot be used yet: there is no adapter for a real fund, and none of the code is published as a package.

## What a product would call

Each customer gets their own treasury contract. Deploying one takes the owner's address, the cash token, the fund's share token, the fund desk's address and a policy:

```
__constructor(owner, cash, share, desk, policy { margin, lead_secs, min_sweep })
```

After that, the product makes these calls:

| Call | Who signs | What it does |
| --- | --- | --- |
| `add_payout(payee, amount, due) -> id` | Owner | Schedules a payment. Up to 50 payouts can be waiting at once |
| `cancel_payout(id)` | Owner | Removes a scheduled payout |
| `withdraw(to, amount)` | Owner | Takes cash out |
| `redeem_all()` | Owner | Asks the fund to turn every share back into cash, and turns investing off |
| `set_investing(bool)` | Owner | Lets spare cash move into the fund again, or keeps it in the treasury |
| `set_policy(policy)`, `set_paused(bool)` | Owner | Changes the margin, lead time and minimum sweep, or pauses the treasury |
| `sweep() -> Plan` | Anyone | Settles due orders, then moves cash into or out of the fund as the plan says |
| `settle()` | Anyone | Settles due orders without placing new ones, also while paused |
| `pay(id)` | Anyone | Pays a payout that is due. The money can only go to the stored payee |
| `plan()`, `payouts()`, `open_orders()`, `history()`, `policy()`, `paused()`, `investing()`, `config()` | Read only | Show the treasury's state. `plan()` names the first payout that would be short, and by how much |

Money comes in with an ordinary token transfer to the treasury's address. No call is needed.

Because `sweep` and `pay` are open to anyone, the product's keeper never holds the customer's key. It only needs a funded account to pay transaction fees. `scripts/lib/keeper.mjs` shows the timing: call `sweep` once between each settlement and the next cut-off, and call `pay` when a payout falls due.

## What could be reused

**The contracts, as they are.** `contracts/treasury` and `contracts/interfaces` are the product. A team could deploy the same WASM and never touch the rest of the repo.

**A TypeScript client package.** This does not exist yet, but most of it is written. `scripts/lib/tx.mjs` builds, simulates and sends calls. `scripts/lib/deploy.mjs` deploys a treasury. `web/lib/chain.ts` and `web/lib/decode.ts` read a treasury into one typed snapshot. Pulling these into a package such as `@ekman/client` with `deploy`, `addPayout`, `sweep`, `pay` and `read` would be a few days of work. Generated bindings from `stellar contract bindings typescript` would be a quicker start, but they would not include the snapshot reader.

**The keeper as a library.** `scripts/lib/keeper.mjs` is a class that watches one treasury, and the hosted service already runs one per treasury in a single process. It also prices the stand-in fund, so that part would come out before it could run inside another product's backend.

**The hosted service as an API.** `scripts/service.mjs` already answers HTTP: `POST /treasuries` opens a treasury for an owner, `GET /treasuries/:id` describes it, `POST /wake/:id` asks the keeper to look again, `/usdc` hands out test dollars, `/names` and `/alerts` take requests signed by the owner, and `/sponsor` pays fees for owners' signed actions. It works as a testnet API with rate limits on openings, test dollars, sponsored actions and emails. It has no API keys or accounts, and it creates its own stand-in fund. It is not a base for a production API without that work.

## What is missing

1. **A real fund adapter.** The treasury talks to a fund only through the `FundDesk` trait. Real tokenized money-market funds mostly take orders through a transfer agent off chain, so an adapter would need an operator that relays each order and marks it settled when the fund confirms. That operator becomes a trusted party. Until a fund offers on-chain orders on Stellar, this is the main blocker. [CONTRIBUTING.md](CONTRIBUTING.md) lists the steps.
2. **Issuer approval.** The fund's issuer has to approve each treasury contract address as a holder. This is the issuer's onboarding process, not code.
3. **An upgrade path.** The treasury has no upgrade function, and its cash, share and desk addresses are fixed at deployment. A fix means deploying a new treasury and moving the money.
4. **Owner keys in a product.** Every `add_payout` needs the owner's signature. A product would either hold a key for each customer, which makes it a custodian, or use a smart wallet or multisig as the owner. Neither is built.
5. **Limits.** One cash token and one fund per treasury, and at most 50 waiting payouts. A business with more payees would batch payouts or run several treasuries.
6. **A published package.** No npm package, no published contract IDs for mainnet, and no versioned API.

## Verdict

| Use | Feasible today? |
| --- | --- |
| A testnet prototype that deploys treasuries and runs its own keeper | Yes, with the code in this repo |
| A shared TypeScript client | Not yet, but most of the code exists |
| A hosted Ekman API for other products | Testnet only; needs auth and limits first |
| Real money with a real fund | No. It needs a fund adapter and issuer approval |

The treasury logic is ready to reuse. The parts around it are not: the fund connection, key handling and packaging. The fund connection is the hardest, because it depends on how a fund chooses to take orders.
