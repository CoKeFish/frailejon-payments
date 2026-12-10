# Fees charged per contract call (testnet)

Run at 2026-12-10T03:55:12.337Z, scenarios: paid, default, failed. Source: `fee_charged` on Horizon for each transaction in `docs/evidence/e2e-*.md`. 1 XLM = 10,000,000 stroops.

| Method | Calls | Min (stroops) | Avg | Max |
|---|---|---|---|---|
| `create` | 3 | 3,621,643 | 3,621,643 | 3,621,643 |
| `invest` | 7 | 1,129,874 | 1,130,005 | 1,130,794 |
| `withdraw_funding` | 2 | 8,915 | 8,915 | 8,915 |
| `pay` | 3 | 11,134 | 32,767 | 43,584 |
| `claim` | 8 | 9,036 | 9,037 | 9,039 |
| `release_reserve` | 1 | 8,816 | 8,816 | 8,816 |
| `mark_default` | 1 | 5,440 | 5,440 | 5,440 |
| `apply_reserve` | 1 | 5,636 | 5,636 | 5,636 |
| `repurchase` | 1 | 10,831 | 10,831 | 10,831 |
| `refund_investment` | 1 | 43,232 | 43,232 | 43,232 |
