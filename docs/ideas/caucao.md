# Prototype C — Rental deposit (*caução*) whose return does not depend on the landlord

> **Explored alternative, not the submission.** It was prototyped, tested and deployed on testnet to compare
> ideas, then dropped in favour of the duplicata. Its contract source is in commit `b62cba7`.

Contract: `contracts/caucao` · testnet `CD7HNCC2YOOCRGG7C4JE7LGZY66N6ZQM5PWTLGOIWZ6JJJIOOREUOQ23`

## The problem

In Brazil a tenant often leaves a cash deposit (*caução*) of up to three months of rent (Lei 8.245/1991, art. 38
§2). It is the most used rental guarantee in São Paulo, Rio, BH and Porto Alegre (23 %, Loft/Offerwise survey,
April 2025).

**Leaving** the deposit is solved: the law says it goes to a savings account (*poupança*) whose returns are the
tenant's, and products such as Loft's Garantia Investe invest it in Treasury bonds.

What is still broken is **getting it back**. At the end of the lease the landlord delays or deducts too much
(repairs, bills that arrive later, early-exit fines computed in full), and the tenant goes to the small-claims court
to recover **all** of it, including the part nobody disputed. In practice the deposit is often handed straight to
the landlord instead of a savings account.

**Who feels it:** the tenant. We have **no sourced figure** for how many deposits are not returned or end in
dispute.

## Figures (with sources)

| Figure | Source | Checked |
|---|---|---|
| Deposit capped at 3 months of rent; must go to a savings account | [Lei 8.245/1991, art. 38 §2](https://www.planalto.gov.br/ccivil_03/leis/l8245.htm) | Opened by the reviewer |
| Caução is the most used guarantee (23 %) in four capitals, April 2025 | [Seu Dinheiro](https://www.seudinheiro.com/2025/financas-pessoais/sem-fiador-ou-caucao-garantias-de-aluguel-evoluem-e-novas-opcoes-prometem-seguranca-para-o-proprietario-e-retorno-ao-inquilino-mlim/) | Opened by the reviewer |
| Typical end-of-lease disputes (no inspection report, bills charged twice, fines in full) | [Ribeiro Cavalcante](https://www.ribeirocavalcante.com.br/brazil-rental-without-fiador-2026.md) | Opened by the reviewer (a law firm's marketing page) |

## What the contract does

1. The landlord registers the lease; the contract **rejects a deposit above three months of rent**.
2. The tenant deposits; the landlord never holds the money.
3. After the lease ends, within a review window, the landlord proposes **itemised deductions** with an evidence
   hash (inspection report, invoice).
4. The tenant accepts or disputes each one. Unanswered proposals count as accepted when the window closes.
5. When the review closes, **everything nobody disputes is released at once**: accepted deductions to the landlord,
   the rest to the tenant. Only disputed amounts stay held.
6. A dispute ends when the landlord offers a settlement the tenant accepts, drops the claim, or the dispute window
   expires (then it returns to the tenant; the landlord can still go to court).

States: `AwaitingDeposit → Active → Disputed → Settled`.

## Failure and partial states (rule R3)

| Case | What happens | Test |
|---|---|---|
| Deposit above 3 rents | Rejected (`DepositAboveLegalCap`) | `deposit_above_three_rents_is_rejected` |
| Tenant without funds | Lease stays `AwaitingDeposit` | `tenant_without_funds_cannot_deposit` |
| One deduction accepted, one disputed | Undisputed part released; 200 held; settled later for 80 | `undisputed_part_is_released_and_only_the_dispute_is_held` |
| Tenant does not answer | Counts as accepted at window close | `unanswered_proposal_counts_as_accepted_when_the_window_closes` |
| Dispute never resolved | Returns to the tenant after the dispute window | `unresolved_dispute_returns_to_tenant_after_dispute_window` |
| Tenant cannot receive (trustline not authorised) | Withdrawal fails; balance stays pending | `tenant_who_cannot_receive_keeps_her_balance_pending` |
| Deductions above the deposit | Rejected | `deductions_cannot_exceed_the_deposit` |

## Competition and honest limits

- A deposit in USDC earns nothing, while the savings account the law requires does; and the law speaks of a cash
  deposit in *poupança*. In Brazil this would need to be framed differently (e.g. a registered pledge) or settled
  in a BRL stablecoin through an anchor.
- Garantia Investe (Loft/Warren/B3), QuintoAndar, CredPago, insurance guarantees; Trustless Work lists "security
  deposits" as a use case on Stellar.
- No arbitration on-chain: an unresolved dispute returns to the tenant and the landlord's remedy is the court.
