# Limitations

What Ekman does not handle yet.

## The fund and the money

- The fund and the dollar are stand-ins on Stellar testnet. A real fund needs an adapter and the issuer's approval of each treasury address.
- One treasury holds one cash token and trades with one fund. It takes at most 50 waiting payouts.
- The contracts cannot be upgraded. A fix means a new treasury and moving the money.
- A payout can be late if nobody calls `sweep` for longer than the lead time, if the fund freezes the treasury, or if the share price falls by more than the safety margin.

## The hosted service

- It runs on one free instance, and an uptime check keeps it awake. While it is down, anyone can still call `sweep` and `pay`.
- It keeps its limits in memory, so they reset when it restarts.
- Payment names resolve to a contract address. A wallet that only sends classic Stellar payments cannot pay one. Payment by name has not been tried with third-party wallets.
- An alert that Resend refuses is logged and not sent again.
