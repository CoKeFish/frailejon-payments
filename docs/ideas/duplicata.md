# Prototype A — On-chain servicing of a fractioned *duplicata*

Contract: `contracts/duplicata` · testnet `CDT5WHUACSOE7JNLDFX25DOQ5L6D7F6LCT7TGMK3QXFKYLHMVT27OVRW`

## The problem

In Brazil, a company that sells on credit issues a **duplicata**: a trade receivable with legal standing ("my buyer
owes me R$ 50,000 in 60 days"). SMEs sell these receivables at a discount to get cash now, usually to a FIDC
(receivables investment fund) or a factoring company.

Buying receivables is a solved, regulated, crowded market. Since 2026, duplicatas are registered with licensed
registrars (B3, CERC, Núclea), which already prevent selling the same receivable twice, and tokenisers (Liqi, VERT,
GCB; Mercado Bitcoin on Stellar) issue tokens for them.

What is **still done by hand is the servicing after the sale**: collecting from the debtor (*sacado*), splitting
each collection pro rata among several holders, handling partial and late payments, declaring a default, and
enforcing the seller's recourse (*coobrigação*: the seller buys the receivable back if the debtor does not pay).
FIDCs crossed R$ 1 trillion in assets in 2026 and reconciliation "still runs into manual processes".

**Who feels it:** the fund administrator / servicer and the investors who hold fractions. Not primarily the SME,
whose main pain, the cost of credit, a contract cannot fix.

## Figures (with sources)

| Figure | Source | Checked |
|---|---|---|
| FIDCs above R$ 1 trillion in 2026; servicing and reconciliation still manual | [Capital Aberto, 2026-12-01](https://capitalaberto.com.br/insights/black-101/2026/12/fid-cs-chegam-a-r-1-trilhao-e-testam-limite-da-automacao) | Opened by the reviewer |
| Average cost of duplicata discounting for companies: 18.81 / 18.71 / 18.54 % a year (Aug/Sep/Oct 2026) | [BCB SGS series 27649](https://api.bcb.gov.br/dados/serie/bcdata.sgs.27649/dados/ultimos/3?formato=json) | Opened by the reviewer |
| Duplicata registry timeline (assisted production Jul–Dec 2026; mandatory 2027–2028) | [MoneyTimes](https://www.moneytimes.com.br/as-vesperas-da-estreia-duplicata-escritural-ainda-engatinha-entre-empresas-fets/) | Opened by the reviewer |

## What the contract does

1. The seller lists a duplicata that is **already registered off-chain**; only a hash of the registration goes
   on-chain (no company data).
2. Investors buy fractions of the face value at a discount. If it is not fully funded by the deadline, each investor
   gets back exactly what they paid.
3. The seller withdraws the funding.
4. The debtor pays in one go or in parts. Each investor **claims** their share of what has been collected (pull
   pattern), so an investor who cannot receive does not block the others.
5. Past the due date with a balance outstanding, anyone can mark it **defaulted**; the seller can **repurchase** the
   outstanding balance (recourse). The debtor can still pay after a default.

States: `Funding → FundingFailed | Active → PartiallyPaid → Paid | Defaulted → Paid | Repurchased`.

Rounding: pro-rata claims round down; once everything is collected each investor gets exactly their face value, so
no dust is left. Investor cost rounds up, so the seller never receives less than the agreed price.

## Failure and partial states (rule R3)

| Case | What happens | Test |
|---|---|---|
| Funding not completed in time | `FundingFailed`; each investor refunds their exact cost | `failed_funding_refunds_each_investor_exactly` |
| Debtor pays part | `PartiallyPaid`; each investor can claim their share now | `partial_payment_is_shared_pro_rata_then_completed` |
| Debtor pays more than owed | Rejected (`ExceedsRemaining`) | `overpayment_is_rejected` |
| Past due with balance | `Defaulted`, then seller repurchases | `default_then_repurchase_by_the_seller` |
| Investor cannot receive (trustline not authorised) | Their claim fails; others claim; theirs waits | `investor_who_cannot_receive_does_not_block_the_others` |
| Rounding with non-exact shares | Never overpays, no dust at the end | `rounding_never_leaves_dust_and_never_overpays` |

## Competition and honest limits

- Registrars, FIDCs, Credix/CrediPay, Liqi, VERT (XRPL), GCB; Mercado Bitcoin issues RWAs on Stellar. None of them
  publishes this servicing logic as an open contract on Stellar. The idea does **not** compete on registration or
  on credit.
- A tokenised receivable offered to investors is a security in Brazil (CVM); the offer would go through an
  authorised platform. Cross-border investors paying in USDC fall under BCB Resolution 521/2025 (FX rules).
- The contract trusts the registry hash and the seller's listing; it cannot prove the sale behind the duplicata.

Problem score estimated by the payments reviewer: ~16/25 after repositioning.
