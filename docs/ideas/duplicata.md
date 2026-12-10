# On-chain servicing of a fractioned *duplicata* (chosen idea)

Contract: `contracts/duplicata` · testnet `CCLVYQ6ZJDSFBUQPZSLV3SFRENLHPNZ6C7SK3JWV2PRVGFKMJGA4Z4A3` (v2; v1
`CDT5WHUA…OVRW` is kept in the artifact history) · settles in TBRL, a test-only BRL asset.

## The problem

In Brazil, a company that sells on credit issues a **duplicata**: a trade receivable with legal standing ("my buyer
owes me R$ 50,000 in 60 days"). SMEs sell these receivables at a discount to get cash now, usually to a FIDC
(receivables investment fund) or a factoring company.

Buying receivables is a solved, regulated, crowded market. Electronic duplicatas are moving to licensed registrars
(B3, CERC, Núclea), whose job includes preventing the same receivable from being sold twice; the registry started
was scheduled to start in assisted production with a small voluntary group in July 2026, and becomes mandatory in stages from June 2027 (large companies) to June 2028 (small ones). Tokenisers (Liqi,
VERT, GCB) already issue tokens for receivables, and Mercado Bitcoin
[announced](https://stellar.org/press/mercado-bitcoin-announces-usd200-million-rwa-issuance-on-stellar-network) a
US$ 200 million real-world-asset issuance on Stellar.

What is **still done by hand is the servicing after the sale**: collecting from the debtor (*sacado*), splitting
each collection pro rata among several holders, handling partial and late payments, declaring a default, and
enforcing the seller's recourse (*coobrigação*: the seller buys the receivable back if the debtor does not pay).
FIDCs crossed R$ 1 trillion in net assets in 2026, and integration between participants still relies on manual
processes (Capital Aberto, branded content published with a vendor; it gives no cost figure).

**Who feels it:** the fund administrator / servicer and the investors who hold fractions. Not primarily the SME,
whose main pain, the cost of credit, a contract cannot fix.

## Figures (with sources)

| Figure | Source | Checked |
|---|---|---|
| FIDCs above R$ 1 trillion in 2026; integration between participants still manual (branded content) | [Capital Aberto, 2026-12-01](https://capitalaberto.com.br/insights/black-101/2026/12/fid-cs-chegam-a-r-1-trilhao-e-testam-limite-da-automacao) | Opened by the reviewer |
| Credit cost indicator (ICC) for duplicata and receivables discounting, companies, non-earmarked: 18.81 / 18.71 / 18.54 % a year (Aug/Sep/Oct 2026). It is the average cost of the outstanding portfolio, not of new operations | [BCB SGS series 27649](https://api.bcb.gov.br/dados/serie/bcdata.sgs.27649/dados?formato=json&dataInicial=01/08/2026&dataFinal=01/10/2026) | Opened |
| Delinquency of bank duplicata discounting, companies: 1.00 / 0.80 / 0.89 % (Aug/Sep/Oct 2026) | [BCB SGS series 21087](https://api.bcb.gov.br/dados/serie/bcdata.sgs.21087/dados?formato=json&dataInicial=01/08/2026&dataFinal=01/10/2026) | Opened |
| Duplicata registry timeline (assisted production scheduled Jul–Dec 2026; mandatory from June 2027 for large companies to June 2028 for small ones); duplicatas move about R$ 10 trillion a year, per industry estimates | [MoneyTimes](https://www.moneytimes.com.br/as-vesperas-da-estreia-duplicata-escritural-ainda-engatinha-entre-empresas-fets/) | Opened by the reviewer |

## What the contract does

1. The seller lists a duplicata that is **already registered off-chain**; only a hash of the registration goes
   on-chain (no company data).
2. Investors buy fractions of the face value at a discount. If it is not fully funded by the deadline, each investor
   gets back exactly what they paid.
3. The seller withdraws the funding **minus a recourse reserve** (`reserve_bps`, e.g. 10 %) that stays locked in
   the contract.
4. The debtor pays in one go or in parts. Each investor **claims** their share of what has been collected (pull
   pattern), so an investor who cannot receive does not block the others.
5. Past the due date with a balance outstanding, anyone can mark it **defaulted** and **apply the reserve** to the
   shortfall, without the seller's cooperation. The seller can **repurchase** the rest (recourse); the reserve is used
   first. The debtor can still pay after a default.
6. The seller gets back what is left of the reserve only once the duplicata is paid or repurchased.

The same registrar reference cannot back two open listings, and a seller cannot list a duplicata drawn on itself.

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
| Rounding with non-exact shares | Exact pro-rata rounded down, no dust at the end | `rounding_never_leaves_dust_and_never_overpays` |
| Default, seller does nothing | Anyone applies the reserve; investors claim it; debtor pays the rest late | `reserve_covers_investors_after_default_without_the_seller` |
| Reserve larger than the shortfall | Covers it, status `Repurchased`, the rest goes back to the seller | `reserve_larger_than_the_shortfall_returns_the_rest_to_the_seller` |
| Same duplicata listed twice | Rejected (`AlreadyListed`) until the first listing's funding lapses | `the_same_registered_duplicata_cannot_be_listed_twice` |
| Seller draws on itself | Rejected (`InvalidParties`) | `invalid_inputs_are_rejected` |

## Competition and honest limits

- Registrars, FIDCs, Credix/CrediPay, Liqi, VERT, GCB, and Mercado Bitcoin's announced RWA issuance on Stellar.
  Open-source Soroban invoice-financing projects exist too (for example
  [Astera](https://github.com/kpassito/Astera), a pool with default marking). What we add is narrower: servicing
  **one** registered duplicata held by several investors, with pro-rata pull claims and a recourse reserve that
  anyone can apply after a default. The idea does **not** compete on registration or on credit.
- A tokenised receivable offered to investors is a security in Brazil (CVM); the offer would go through an
  authorised platform. Cross-border investors paying in USDC fall under BCB Resolution 521/2025 (FX rules).
- The contract trusts the registry hash and the seller's listing; it cannot prove the sale behind the duplicata.
