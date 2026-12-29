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
Recorded on 23 December 2026 with a five-minute fund day. The treasury started with 250,000 test dollars and moved 146,350 of them into the stand-in fund on its first sweep.

| Contract | Address |
| --- | --- |
| Treasury | [`CBHKNV3HZF5B3O6YOHKPZS4IHUSB3X5BQH2EN63H2U7WYZIFVIDRCE7I`](https://stellar.expert/explorer/testnet/contract/CBHKNV3HZF5B3O6YOHKPZS4IHUSB3X5BQH2EN63H2U7WYZIFVIDRCE7I) |
| Fund desk | [`CDRGIWQHCUGE3N6EQFQGHC3LWV2B636SQIEQD4Z44CJOW3CX2I624I7M`](https://stellar.expert/explorer/testnet/contract/CDRGIWQHCUGE3N6EQFQGHC3LWV2B636SQIEQD4Z44CJOW3CX2I624I7M) |
| Test dollar | [`CBRK5NSROMHK6SSPP2FBPJ74HATKHUNQJC73CALM5AVMNCCWHNSIWONQ`](https://stellar.expert/explorer/testnet/contract/CBRK5NSROMHK6SSPP2FBPJ74HATKHUNQJC73CALM5AVMNCCWHNSIWONQ) |
| Fund share | [`CADDC6B7YN3BEO75CMMK7RZRJZ3SL6PMALJGGDECUNCRJSSE4GWVP256`](https://stellar.expert/explorer/testnet/contract/CADDC6B7YN3BEO75CMMK7RZRJZ3SL6PMALJGGDECUNCRJSSE4GWVP256) |

| Payout | Amount | Due (UTC) | Paid after | Transaction |
| --- | --- | --- | --- | --- |
| 1 | 12,400 | 06:13:00 | 8 s | [254cf25b](https://stellar.expert/explorer/testnet/tx/254cf25b25923f44b91740806ee8e8b2cd97ccc75630f589dc9f2a86d0d44956) |
| 2 | 86,250 | 06:17:30 | 13 s | [b07f5cd3](https://stellar.expert/explorer/testnet/tx/b07f5cd3eabb49751659b4787aabfe858129018abd5cac52113e73b491d1eab8) |
| 3 | 9,800 | 06:27:30 | 8 s | [7b74a009](https://stellar.expert/explorer/testnet/tx/7b74a0092bd0c7dd728abb5db8efe3fa8d683cf6a385506a678da8e27adfe4e8) |
| 4 | 41,500 | 06:37:30 | 13 s | [4fc7d1aa](https://stellar.expert/explorer/testnet/tx/4fc7d1aa79aa14d42e3bccb3684c977460685a07492c23f3ef3cb9db7f945fa3) |
| 5 | 27,300 | 06:52:30 | 8 min 33 s | [f0e5c946](https://stellar.expert/explorer/testnet/tx/f0e5c946cdd4ea6d03cc3bb3360ee64d5aa12d28f66bcc501ebb495b932410c7) |
| 6 | 38,000 | 07:07:30 | 13 s | [571bfbd4](https://stellar.expert/explorer/testnet/tx/571bfbd4fccbce996acf25f744bfd773c6ccb6e05b25daef348b60ab7f2ba984) |
| 7 | 19,000 | 07:27:48 | 10 s | [776a3ac7](https://stellar.expert/explorer/testnet/tx/776a3ac7d5dbbd1971591ebe05edea149487636ad9218d4d4f424ef8a2649e29) |

Payout 5 was late because the machine running the keeper lost its internet connection for about twelve minutes. Its cash was already in the treasury. The same outage delayed the redemption for payout 6 past the usual cut-off, and the lead time absorbed the delay.

After payout 6, the fund froze the treasury ([67983415](https://stellar.expert/explorer/testnet/tx/679834158e73b7b5b9f1ddca171ee6e6b87d2c83a5b1fdd078cd5ab7c1b7dee0)) while payout 7 still needed fund shares. `plan()` stopped ordering and reported payout 7 as short by 13,994.80. The fund approved the treasury again ([8df6f3ce](https://stellar.expert/explorer/testnet/tx/8df6f3ce4b9271f8c75ffaa6911b4b92d3d9ea54a02db4521ee5a802490fe32e)), and the next sweeps redeemed the shares and paid it.

`pnpm verify` checks every contract and transaction in [`deployments/testnet.json`](deployments/testnet.json).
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
