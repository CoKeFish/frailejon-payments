# Prototype B — Cash-out guarantee for remittance payout agents (Brazil → Bolivia)

> **Explored alternative, not the submission.** It was prototyped, tested and deployed on testnet to compare
> ideas, then dropped in favour of the duplicata. Its contract source is in commit `b62cba7`.

Contract: `contracts/remesa` · testnet `CCKHIDQZMB4MQDGWTN2IK6MK4U7FH37FF6VGBQ4SJL3Z3D6SBEK7UD7X`

## The problem

Bolivian workers in São Paulo send money to families in La Paz and El Alto. Someone in Bolivia has to **hand over
the cash**: often a small exchange house or agent outside the Western Union / MoneyGram networks. That agent
usually pays out first and trusts that the sender (or a small remittance operator) will pay them afterwards. If
the money never arrives, the agent loses.

What is already solved, and we say so:

- **Cost and speed**: USDT P2P routes (El Dorado, Binance P2P, Airtm) deliver BRL → BOB in minutes for ~1 %.
  Banks and remittance companies charge ~5–6 % in this corridor.
- **Cash pickup with a code**: Western Union and MoneyGram have done it for decades, inside their own networks.
- **Exchange-rate pain**: Bolivia left its fixed rate in June 2026; by October the gap with the parallel dollar was
  about 2 % (it had been 30–40 %).
- **Escrow on Stellar**: Trustless Work offers non-custodial stablecoin escrow on Soroban mainnet.

What is left: a **guarantee for an independent payout agent**, with no custodian and no dispute desk. The funds are
locked before the agent pays out, the agent can collect in parts, and anything not collected returns to the sender
automatically after the deadline.

**Who feels it:** the independent payout agent. We have **no sourced figure** for how much these agents lose today.

## Figures (with sources)

| Figure | Source | Checked |
|---|---|---|
| BR→BO corridor total cost 6.32 % (3.90 % FX margin), Nov–Dec 2024 | [World Bank RPW](https://remittanceprices.worldbank.org/corridor/BR/BO) | Not opened (HTTP 403); search snippet only |
| El Dorado BR→BO: 1.23 % fee for 40–100 USDT | [El Dorado](https://eldorado.io/en/blog/how-to-send-money-brazil-bolivia) | Opened by the reviewer |
| Bolivian exchange-rate gap ~2 % since October 2026 | [Correo del Sur, 2026-11-24](https://correodelsur.com/economia/20261124/el-boliviano-es-la-moneda-mas-depreciada-del-mundo-frente-al-dolar-en-2026-segun-bloomberg.html) | Opened by the reviewer |

## What the contract does

1. The sender locks the amount for a named agent, with the **SHA-256 hash** of a one-time code and a deadline.
2. The family receives the cash and gives the agent the code.
3. The agent claims with the code: all, or part if they only had cash for part.
4. After the deadline, anyone can trigger the refund; the unclaimed rest always goes back to the sender.

States: `Locked → PartiallyClaimed → Claimed | Refunded`.

## Failure and partial states (rule R3)

| Case | What happens | Test |
|---|---|---|
| Wrong code | Rejected; funds stay locked | `wrong_code_is_rejected_and_funds_stay_locked` |
| Agent cannot receive (trustline not authorised) | Claim reverts; order stays `Locked`; retry works later | `agent_that_cannot_receive_fails_and_order_stays_locked` |
| Agent pays out 60 of 90 | `PartiallyClaimed`; after the deadline 30 return to the sender | `partial_claim_then_refund_of_the_rest_after_deadline` |
| Second refund | Rejected (`AlreadySettled`) | `second_refund_is_rejected` |
| Claim more than what is left | Rejected | `claim_over_remaining_is_rejected` |
| Sender without funds | Order is not created | `sender_without_funds_cannot_create` |

## Competition and honest limits

- No cost advantage over P2P. The value is the guarantee and the automatic refund, not the price.
- Trustless Work already provides escrow infrastructure on Stellar; this is a narrow product on the same idea.
- The code becomes visible on-chain after the first claim; only the named agent can use it (`require_auth`).
- Sending stablecoins abroad from Brazil is an FX operation under BCB Resolution 521/2025; the sender would go
  through an authorised provider, and the agent would need a licence in Bolivia.
