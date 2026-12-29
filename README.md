# Ekman

**Live on Stellar testnet: [ekman.namite.xyz](https://ekman.namite.xyz)**

Ekman is a treasury contract on Stellar for businesses that hold USDC to pay other people. It keeps the cash that upcoming payouts need and moves the rest into a tokenized money-market fund. Orders are timed around the fund's daily cut-off and settlement delay, so the cash is back before a payout is due.

It is for payroll companies, marketplaces and payment businesses whose balance sits idle between pay dates.

It runs on Stellar testnet at [ekman.namite.xyz](https://ekman.namite.xyz/treasury), where you can open a treasury of your own, with or without a wallet. There is also [an example](https://ekman.namite.xyz/example) from the recorded run.

![The treasury dashboard](docs/dashboard.png)

## Why it exists

Tokenized money-market funds are restricted assets. The issuer approves each holder, can freeze or take back shares, takes orders until a daily cut-off, and settles them a day or more later. RedStone checked holders on chain on 16 October 2026 and found [none of the gated funds from Spiko, Franklin Templeton, Realiz or WisdomTree sitting in a smart contract](https://www.redstone.finance/research/next-phase-rwa-stellar-2026/).

Vault contracts usually assume that a deposit can be withdrawn at any time. A restricted fund does not work that way, so Ekman plans around the fund's rules.

## What is real and what is a stand-in

Everything runs on Stellar testnet. Real funds only accept approved investors, so this repo includes a **stand-in fund**: a share token with approval, freeze and clawback switched on, and a fund desk contract that sets a daily price, enforces a cut-off and settles orders after a delay. The dollar is a **test dollar** issued by the deploy script. Neither has any value.

The treasury talks to the desk through [one interface](contracts/interfaces/src/lib.rs). Connecting a real fund means writing an adapter for that fund behind the same interface, and getting the treasury's address approved by the issuer.

## How a sweep is decided

`sweep()` can be called by anyone. It settles orders that are due, then does one of three things.

**Move cash into the fund.** Cash sent now becomes shares at the next settlement, and those shares need another settlement to become cash again. Ekman asks the desk when that round trip would end, adds up every payout due before then, adds the safety margin, and only sends what is left.

**Bring cash back.** Ekman works out when a redemption would arrive if it missed the next cut-off. If a payout is due before that, it redeems now. It does not redeem earlier than it has to.

**Hold.** The reason is returned with the plan: payouts are covered, the excess is too small, shares are still settling, or the fund has not approved the treasury.

Three details matter in practice:

- Balances are read from the tokens each time, so a clawback changes the plan immediately. Frozen shares count as zero.
- `plan()` names the first payout that cannot be met on its due date, and by how much.
- `lead_secs` asks for cash earlier than strictly needed. With one fund day of lead time, `sweep()` can be missed for a whole day and payouts are still made on time.

## Taking money out

`withdraw` sends cash that is already in the treasury. To get back what is in the fund, the owner calls `redeem_all`. It redeems the shares and turns investing off, so the next sweep does not put the cash back. Scheduled payouts are still paid, and `set_investing(true)` starts investing again.

A redemption takes until the fund's next settlement. `settle()` collects it, anyone can call it, and it works while the treasury is paused.

### What it does not do

Someone has to call `sweep()` once between each settlement and the next cut-off. If nobody does for longer than the lead time, a payout can be late. A payout added too late for the fund to respond, a freeze, or a price fall larger than the margin can also leave a payout short. In each case the shortage shows in `plan()` and on the dashboard.

## Who can do what

| Caller | Can do |
| --- | --- |
| Anyone | `sweep`, `settle`, and `pay` for a payout that is due. Money can only go to the fund desk or to the payee stored for that payout |
| Owner | Add and cancel payouts, change the policy, pause, withdraw, redeem everything, turn investing on or off |
| Fund admin | Approve, freeze and claw back holders, set the daily price once the day's cut-off has passed |

The addresses of the cash, share and desk contracts cannot change after deployment.

## How to run it

You need Node 22.18+, pnpm, Rust 1.91+ with the `wasm32v1-none` target, and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli/install-cli). If one is missing, the demo tells you the command that installs it. The demo needs no environment variables and no wallet.

```bash
git clone https://github.com/jadonamite/ekman && cd ekman
pnpm install
pnpm demo
```

`pnpm demo` compiles the contracts, creates test accounts, deploys a new treasury and fund to testnet, schedules six payouts, and starts the keeper and the dashboard at http://localhost:4310. A fund day lasts five minutes in the demo, so the first shares arrive within about five minutes and the first redemption goes out within about fifteen. Stop it with Ctrl+C, and continue the same deployment with `pnpm demo --resume`.

In the demo you can add a payout, sweep and pay from the dashboard.

To run the hosted version on your machine instead, start the service and the web app in two terminals:

```bash
EKMAN_SEED=$(openssl rand -hex 32) pnpm service
NEXT_PUBLIC_EKMAN_SERVICE_URL=http://localhost:4311 pnpm dev
```

The service creates its own fund on testnet the first time, which takes two to three minutes. Then open a treasury at http://localhost:4310/treasury.

| Command | What it does |
| --- | --- |
| `pnpm verify` | Checks every contract and transaction in `deployments/testnet.json` on chain. Needs no keys |
| `pnpm test` | Runs the contract tests |
| `pnpm test:scripts` | Runs the service tests |
| `pnpm --filter @ekman/web test` | Runs the dashboard tests |
| `pnpm dev` | Starts only the dashboard, reading the recorded testnet deployment unless you have a local one |
| `pnpm keeper` | Runs only the keeper |
| `pnpm service` | Runs the hosted service |

## The hosted version

On [the hosted site](https://ekman.namite.xyz/treasury) each visitor opens their own treasury, which starts empty. **Get test USDC** puts 250,000 test dollars in the visitor's wallet, and **Add money** moves any amount of them into the treasury with an ordinary token transfer. The visitor is the owner: they add and cancel payouts, sweep and withdraw. They can also take everything out of the fund, pause the treasury and change its rules. They sign with the Varial wallet, or with a test key that is created in the browser and never leaves it.

Ekman pays the network fee for an owner's actions on their own treasury, so the wallet needs no XLM for them. An owner can give the treasury a payment name such as `acme*ekman.namite.xyz`, and can ask for an email when money is added, a sweep runs or a payout goes out. Both requests are signed by the owner, and alerts start only after the address is confirmed.

`scripts/service.mjs` does the rest. It deploys the treasury with the visitor as owner, has the stand-in fund approve it, prices the fund, and calls `sweep` and `pay` when they are due. Those two calls are open to anyone, so the service never needs an owner's key. It also hands out the test dollars, once a day per owner.

The service has no database. Its testnet keys are derived from one seed, and the list of treasuries is stored as data entries on a Stellar account, so it can restart anywhere and carry on.

| Setting | Used by | Purpose |
| --- | --- | --- |
| `EKMAN_SEED` | service | Random text of 32 characters or more. Render generates it from [`render.yaml`](render.yaml) |
| `EKMAN_CASH_ISSUER` | service | Issuer of the USDC that treasuries hold. If it is not set, the fund issues its own test dollar and hands it out through **Get test USDC** |
| `RESEND_API_KEY` | service | Key for sending alert emails through Resend. Without it, alerts are off |
| `EKMAN_MAIL_FROM` | service | Sender of alert emails |
| `EKMAN_SITE_URL` | service | Address of the site, for links in alert emails |
| `PORT` | service | Port to listen on, 4311 by default |
| `STELLAR_RPC_URL`, `STELLAR_HORIZON_URL` | service, scripts | Other testnet servers to use |
| `NEXT_PUBLIC_EKMAN_SERVICE_URL` | web | Address of the service. Without it `/treasury` shows your local deployment, or the recorded run |
| `NEXT_PUBLIC_EKMAN_NETWORK` | web | `testnet` by default. `mainnet` points the site at the public network and Circle's USDC, without **Get test USDC**. The service only runs on testnet, so mainnet also needs an adapter for a real fund |
| `NEXT_PUBLIC_SITE_URL` | web | Address of the site, for link previews and the sitemap |

## Proof on testnet

<!-- proof:start -->
Recorded on 29 December 2026 with a five-minute fund day. The treasury started with 250,000 test dollars and moved 146,350 of them into the stand-in fund on its first sweep. All seven payouts were paid within 11 seconds of falling due.

| Contract | Address |
| --- | --- |
| Treasury | [`CCSUZJPBOYAB7NK3IDXP4MFLGUKPQFERVXG2MZYQSVZMXZIX6BEJSFSC`](https://stellar.expert/explorer/testnet/contract/CCSUZJPBOYAB7NK3IDXP4MFLGUKPQFERVXG2MZYQSVZMXZIX6BEJSFSC) |
| Fund desk | [`CABQ7QUP4CJRBFE6HRL7UTCEQK7H6WX4VBMIHXXD7BDXSOCCTYNIO5UC`](https://stellar.expert/explorer/testnet/contract/CABQ7QUP4CJRBFE6HRL7UTCEQK7H6WX4VBMIHXXD7BDXSOCCTYNIO5UC) |
| Test dollar | [`CCGQUJKY2OYNPICJWWGRIJROW5DHVGFINQYUCZ3RFQQJFGWZCMICKPKQ`](https://stellar.expert/explorer/testnet/contract/CCGQUJKY2OYNPICJWWGRIJROW5DHVGFINQYUCZ3RFQQJFGWZCMICKPKQ) |
| Fund share | [`CDFJZYMFQCNKAE44OVBPOFPPXCJUBKGDE7OC2Y76VJLR2DGUHVBCLKKJ`](https://stellar.expert/explorer/testnet/contract/CDFJZYMFQCNKAE44OVBPOFPPXCJUBKGDE7OC2Y76VJLR2DGUHVBCLKKJ) |

| Payout | Amount | Due (UTC) | Paid after | Transaction |
| --- | --- | --- | --- | --- |
| 1 | 12,400 | 12:01:00 | 6 s | [93a34871](https://stellar.expert/explorer/testnet/tx/93a34871cd625321916213dd53834efcc215ae6d755a27d8d40894df0866e38c) |
| 2 | 86,250 | 12:05:30 | 11 s | [ca2e97a6](https://stellar.expert/explorer/testnet/tx/ca2e97a69ac73562df02420c7dbbf8af4e858e3acc03d128b6f73ca948086815) |
| 3 | 9,800 | 12:15:30 | 11 s | [bc0822c1](https://stellar.expert/explorer/testnet/tx/bc0822c17ea7a0c6a3bb44ec75ca3b89457677c316f8d3fde7380a2cf9c1241b) |
| 4 | 41,500 | 12:25:30 | 6 s | [9d10be07](https://stellar.expert/explorer/testnet/tx/9d10be07d06a5a26a16e873b16672fb5a92bbd8cb382565e0171b2461415dd2e) |
| 5 | 27,300 | 12:40:30 | 11 s | [30042adc](https://stellar.expert/explorer/testnet/tx/30042adcddec1da7e1e9cddee85e0cae35b8dd29e4acf8ca7ed62ca3489b5d33) |
| 6 | 38,000 | 12:55:30 | 11 s | [b7866cf6](https://stellar.expert/explorer/testnet/tx/b7866cf60858b6ebaef6890e284ee417625832954d6e4788fcd5709140fccd27) |
| 7 | 19,000 | 13:17:21 | 5 s | [5b731d75](https://stellar.expert/explorer/testnet/tx/5b731d75bf6c43d28f1b6a4758e9d05ea7453dd5ca2b1815a4ec2df99478dacc) |

After payout 6, the fund froze the treasury ([b3a4c07b](https://stellar.expert/explorer/testnet/tx/b3a4c07b116fefc09ea9e72f1dbd8b2bd151f5d2b71cea990a38d6c3f008372c)) while payout 7 still needed fund shares. `plan()` stopped ordering and reported payout 7 as short by 13,994.80. The fund approved the treasury again ([d3e99f13](https://stellar.expert/explorer/testnet/tx/d3e99f13b20d87a78ec8560eefb2f28251c3ba528a57e5b27b737620a356d923)), and the next sweeps redeemed the shares and paid it.

`pnpm verify` checks every contract and transaction in [`deployments/testnet.json`](deployments/testnet.json). The run of 23 December, made with the contracts before the last fixes, is kept in [`deployments/testnet-2026-12-23.json`](deployments/testnet-2026-12-23.json).
<!-- proof:end -->

## Tests

The contract tests include simulations of random payout schedules against the real fund desk, with next-day, two-day and three-day settlement, weekends, and days when nobody calls `sweep()`. Each one checks that every payout that could be met when it was added is paid the second it falls due. Sweeps in those tests run without any mocked signatures.

## Layout

```
contracts/treasury     the treasury: payout schedule, buffer rule, orders
contracts/desk         the stand-in fund desk
contracts/interfaces   types and client shared by both
scripts                deploy, demo, keeper, hosted service and verify
web                    landing page and dashboard (Next.js)
deployments            recorded testnet deployment
```

## More

- [docs/LIMITATIONS.md](docs/LIMITATIONS.md): what is not handled yet
- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md): who is trusted, and what each key can do
- [CONTRIBUTING.md](CONTRIBUTING.md): setup, how the parts fit, tests, and where a real fund plugs in
- [INTEGRATION.md](INTEGRATION.md): how another product could use Ekman, and what is missing

## Licence

[MIT](LICENSE)
