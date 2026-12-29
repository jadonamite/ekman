# Threat model

## Who is trusted

The **owner** of a treasury is the only account that can add or cancel payouts, withdraw, redeem, pause or change the rules. Whoever holds that key controls the money in the treasury. A test key made on the site is stored in the browser, so anyone with access to that browser has it.

The **fund admin** can approve, freeze and claw back holders and sets the daily price. It can stop a treasury from redeeming and can take its shares, as the issuer of a restricted fund can. The contract refuses a price before the day's cut-off and does not limit what the price is.

**Anyone** can call `sweep`, `settle` and `pay`. These only move money between the treasury and the fund, or to the payee stored for a payout that is due.

## The hosted service

Every service key is derived from one seed, `EKMAN_SEED`. Someone who has it can act as the fund admin and the test dollar issuer, spend the fee account, read the stored alert email addresses and make valid email links. They cannot sign as an owner.

Alert email addresses are stored encrypted (AES-256-GCM) in data entries on a public Stellar account. The ciphertext is visible to everyone and stays in the ledger's history after alerts are stopped.

Opening a treasury needs no signature, so anyone can use up the hourly limit on openings. The fee account only pays for a single action on the sender's own treasury, signed by that sender, up to 3 XLM and 60 times an hour.

## Not defended

- A stolen owner key. There is no second signature or delay.
- A dishonest or mistaken fund admin.
- A flood of requests from many addresses.
