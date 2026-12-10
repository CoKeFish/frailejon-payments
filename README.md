# Frailejón Payments: duplicata servicing on Stellar

A Soroban contract that collects a Brazilian trade receivable (*duplicata*), splits every payment among the
investors who funded it, and protects them when the debtor does not pay. It is deployed and operated with
[Caatinga](https://github.com/Dione-b/caatinga), and every flow below has run on Stellar testnet.

Submission of team **Frailejón** to the Caatinga Bounties *Payments & Real-World Assets* bounty (lane: payments and
real assets, Brazil).

## The problem

A Brazilian SME that sells on credit issues a **duplicata** ("my buyer owes me R$ 50,000 in 60 days") and sells it at
a discount to get cash now. Discounting duplicatas cost companies **18.5% a year** on average in October 2026
([BCB series 27649](https://api.bcb.gov.br/dados/serie/bcdata.sgs.27649/dados/ultimos/3?formato=json)).

Buying receivables is already a regulated, crowded market: registrars (B3, CERC, Núclea), receivables funds (FIDCs,
above R$ 1 trillion in 2026), and tokenisers. What is still largely manual is the **servicing after the sale**:

- collecting from the debtor (*sacado*);
- splitting each payment, including partial ones, among several holders;
- declaring a default;
- making the seller's recourse (*coobrigação*) real.

When the seller has already spent the money, an investor's protection is a lawsuit.

This contract does that servicing on-chain, for the platforms that fraction receivables among investors:

- **Pro-rata split of every payment**, partial or late. Each investor pulls their own share, so one investor who
  cannot receive never blocks the others.
- **A recourse reserve the seller cannot touch.** Part of the funding (10% in the demo) stays locked. After a
  default **anyone** can apply it to cover investors, without the seller's cooperation. The seller gets the rest
  back only once the duplicata is paid.
- **Exact refunds if funding fails**, and **one listing per registered duplicata**.

More on the problem, the alternatives and the sources: [`docs/ideas/duplicata.md`](docs/ideas/duplicata.md). On what
a real deployment would need (CVM, BCB, registrars, LGPD): [`docs/compliance-and-risk.md`](docs/compliance-and-risk.md).

## How it works

```
 seller (pyme)        investors (inv1..3)           debtor (sacado)
      │ create(face 50,000, price 48,500, reserve 10%)
      ├──────────────────────────▶ invest ──▶ Active
      │ withdraw_funding: 43,650 (4,850 stays as reserve)
      │                                             pay(20,000) ──▶ PartiallyPaid
      │                      claim (pro rata) ◀──── pay(30,000) ──▶ Paid
      │ release_reserve: 4,850
      │
      │  if unpaid after the due date:
      │    mark_default (anyone) ─▶ apply_reserve (anyone) ─▶ investors claim
      │    repurchase (seller pays what the reserve did not cover) ─▶ Repurchased
      │  if not fully funded by the deadline:
      │    refund_investment (anyone) ─▶ FundingFailed, every investor refunded exactly
```

States: `Funding → Active → PartiallyPaid → Paid`, plus `FundingFailed`, `Defaulted` and `Repurchased`. Source:
[`contracts/duplicata/src/lib.rs`](contracts/duplicata/src/lib.rs) (14 unit tests in
[`test.rs`](contracts/duplicata/src/test.rs)).

## Live on testnet

| | |
|---|---|
| Contract `duplicata` (v2) | [`CCLVYQ6ZJDSFBUQPZSLV3SFRENLHPNZ6C7SK3JWV2PRVGFKMJGA4Z4A3`](https://stellar.expert/explorer/testnet/contract/CCLVYQ6ZJDSFBUQPZSLV3SFRENLHPNZ6C7SK3JWV2PRVGFKMJGA4Z4A3) |
| Previous instance (v1, in `history[]`) | `CDT5WHUACSOE7JNLDFX25DOQ5L6D7F6LCT7TGMK3QXFKYLHMVT27OVRW` |
| Settlement asset | TBRL SAC [`CBZKFLM76F7WXTM4KUNBNUXPK556XR2AMP2HHLAAH4WAUWU5E32KH2IG`](https://stellar.expert/explorer/testnet/contract/CBZKFLM76F7WXTM4KUNBNUXPK556XR2AMP2HHLAAH4WAUWU5E32KH2IG): a test-only BRL asset issued by this project, with no value |
| Source of truth | [`caatinga.artifacts.json`](caatinga.artifacts.json), written by `ctg deploy` |

### End-to-end runs (every transaction linked)

| Run | What it shows | Evidence |
|---|---|---|
| Paid | Funding by three investors, partial payment and claim, overpayment rejected, an investor frozen by the issuer who cannot claim while the others can, full payment, reserve released | [`e2e-paid.md`](docs/evidence/e2e-paid.md) |
| Default | Partial payment, early default rejected, default, reserve applied by an investor, seller repurchase, everyone made whole | [`e2e-default.md`](docs/evidence/e2e-default.md) |
| Failed funding | Deadline missed, late investment rejected, seller cannot withdraw, third-party refund, double refund rejected | [`e2e-failed.md`](docs/evidence/e2e-failed.md) |

Each file lists every step, who signed it, the result or the contract error, the stellar.expert link and the fee
charged, plus balances before and after.

## Bounty requirements → where they are met

| Requirement | Where |
|---|---|
| R1 Integrate a Stellar asset with a Soroban contract | The contract moves TBRL through its Stellar Asset Contract (`token::TokenClient`, `lib.rs`); `deployArgs.token` in [`caatinga.config.ts`](caatinga.config.ts) |
| R2 End-to-end financial transaction on testnet | [`docs/evidence/e2e-paid.md`](docs/evidence/e2e-paid.md): investors pay in, the seller is paid, the debtor pays, investors are paid out (hashes linked) |
| R3 Failed payments and partial states | Partial payment (`PartiallyPaid`), frozen investor, overpayment, failed funding, default and repurchase: [`e2e-*.md`](docs/evidence/) and the unit tests |
| R4 Cost estimates with `ctg estimate` | [`docs/costs.md`](docs/costs.md), with raw output in [`estimate-deploy*.txt`](docs/evidence/) and estimates compared with real fees |
| R5 Caatinga for deployment and operation | `ctg build`, `ctg deploy` (and `--upgrade`), `ctg smoke`, `ctg status --strict`; every contract call in the scripts goes through `ctg invoke` / `ctg read` ([`scripts/lib.mjs`](scripts/lib.mjs)) |
| R6 No real funds | Testnet only (`caatinga.config.ts` has no mainnet), a test asset, keys as Stellar CLI identities outside the repo |
| D1 Public GitHub repository | This repository |
| D2 Reproducible deploy and payment scripts | `package.json` scripts and [`scripts/`](scripts/) (see *Run it yourself*) |
| D3 Testnet contract IDs and deployment artifacts | [`caatinga.artifacts.json`](caatinga.artifacts.json) and the table above |
| D4 Transaction cost analysis | [`docs/costs.md`](docs/costs.md) |
| D5 Compliance and risk assumptions | [`docs/compliance-and-risk.md`](docs/compliance-and-risk.md) |
| D6 Demo video (≤ 3 min) | *link added at submission* |
| D7 Caatinga friction log | [`docs/friction-log.md`](docs/friction-log.md) (20 entries, with raw evidence) |

## Run it yourself

Prerequisites: Node 22, Rust with the `wasm32v1-none` target, and
[Stellar CLI](https://developers.stellar.org/docs/tools/cli) 28 on `PATH`.

```bash
npm install                                   # pins @caatinga/cli 3.14.1
stellar keys generate deployer --fund --network testnet
npm run doctor                                # ctg doctor
npm test                                      # 14 contract unit tests
npm run build                                 # ctg build
npm run estimate                              # ctg estimate deploy duplicata
npm run deploy                                # ctg deploy (writes caatinga.artifacts.json, generates ./bindings)
npm run smoke && npm run status               # ctg smoke, ctg status --strict
npm run setup                                 # demo identities, TBRL trustlines and balances
npm run e2e                                   # the three runs, ~5 min; rewrites docs/evidence/e2e-*.md
```

To use your own copy of the asset instead of ours, create an issuer as in
[`docs/evidence/test-asset-setup.txt`](docs/evidence/test-asset-setup.txt) and put its SAC ID in
`caatinga.config.ts`. `npm run setup` mints only if the `tbrl-issuer` identity holds the issuer key, so with our
asset you need your own issuer.

## How Caatinga is used

- **`caatinga.config.ts`**: the contract, constructor args (`deployArgs`), testnet only, `buildRoot` for the Cargo
  workspace, bindings output and smoke reads.
- **`ctg deploy duplicata --upgrade`**: v2 is a new instance, and v1 stays in `history[]` with its WASM hash and
  git commit. The contract has no admin key, so this is how fixes ship.
- **`ctg invoke` / `ctg read`**: every contract call in the e2e scripts, each signed by a Stellar CLI identity alias.
  No secret key is read or stored.
- **`ctg smoke` and `ctg status --strict`**: post-deploy checks, with output in
  [`docs/evidence/smoke-status-v2.txt`](docs/evidence/smoke-status-v2.txt).

Where Caatinga fell short and what we did about it is in the [friction log](docs/friction-log.md). The most
significant entries:

- **#18:** amounts and hashes are mistaken for identity aliases.
- **#7–#8:** `ctg estimate` cannot run before the first deploy and leaves out the WASM upload.
- **#19:** `--source` does not mean "the only signer".

## Repository layout

```
contracts/duplicata/   Soroban contract and unit tests
scripts/               setup-accounts.mjs, e2e.mjs, lib.mjs (ctg invoke/read helpers)
bindings/duplicata/    TypeScript bindings generated by ctg (not edited)
docs/                  costs, compliance-and-risk, friction-log, ideas/, evidence/ (raw outputs)
```

## Explored alternatives

Before choosing the duplicata, we prototyped and deployed two other ideas and compared all three. They are kept for
the record in [`docs/ideas/`](docs/ideas/), with their source in commit `2041a73`:

- a cash-out guarantee for remittance payout agents (Brazil → Bolivia);
- a rental-deposit (*caução*) escrow.

Their old entries remain in `caatinga.artifacts.json` (see friction log #15).
