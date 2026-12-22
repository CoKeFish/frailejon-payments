# Frailejón Payments: duplicata servicing on Stellar

A Soroban contract that collects a Brazilian trade receivable (*duplicata*), splits every payment among the
investors who funded it, and holds a locked reserve that partly covers them when the debtor does not pay. It is
deployed and operated with [Caatinga](https://github.com/Dione-b/caatinga), and every flow below has run on Stellar
testnet.

**Live page: [frailejon-payments.vercel.app](https://frailejon-payments.vercel.app)**: replay of the testnet runs and live reads of the contract.

Submission of team **Frailejón** to the Caatinga Bounties *Payments & Real-World Assets* bounty (lane: payments and
real assets, Brazil).

## The problem

A Brazilian SME that sells on credit issues a **duplicata** ("my buyer owes me R$ 50,000 in 60 days") and sells it
at a discount to get cash now: for example R$ 48,500, a 3% discount. Over 60 days that is in line with the
**18.5% a year** that duplicata and receivables discounting cost companies on average (BCB credit cost indicator,
[series 27649](https://api.bcb.gov.br/dados/serie/bcdata.sgs.27649/dados?formato=json&dataInicial=01/08/2026&dataFinal=01/10/2026),
October 2026). Duplicatas move about R$ 10 trillion a year in Brazil (industry estimates), and their electronic registration
becomes mandatory in stages, from June 2027 for large companies to June 2028 for small ones
([MoneyTimes, 2026-07-13](https://www.moneytimes.com.br/as-vesperas-da-estreia-duplicata-escritural-ainda-engatinha-entre-empresas-fets/)).

The hard part is not buying the receivable but **servicing it once several investors have funded it**, through a
receivables fund (FIDC, where they hold shares of the fund that owns it) or an investment platform (where they buy
fractions of it). That servicing covers:

- collecting from the debtor (*sacado*);
- splitting each payment, including partial ones, pro rata;
- declaring a default;
- making the seller's recourse (*coobrigação*) real.

Integration between participants in that market still relies on manual processes (Capital Aberto, branded content,
no cost figure).

When one bank discounts a duplicata, delinquency is low: 0.89% in October 2026
([series 21087](https://api.bcb.gov.br/dados/serie/bcdata.sgs.21087/dados?formato=json&dataInicial=01/08/2026&dataFinal=01/10/2026)).
Our reading is that the bank's recourse is against a client it already holds accounts with. A group of investors who
bought fractions has no such lever: beyond what was collected, their remedy is a claim against the seller in court.

This contract gives them that lever on-chain:

- **Pro-rata split of every payment**, partial or late. Each investor pulls their own share, so one investor who
  cannot receive never blocks the others.
- **A recourse reserve the seller cannot touch.** Part of the funding (10% in the demo) stays locked. After a
  default **anyone** can apply it to the shortfall, without the seller's cooperation. It covers investors only up to
  the reserve; the seller gets back whatever is left once the duplicata is paid or repurchased.
- **Exact refunds if funding fails**, and **one open listing per registered duplicata**.

More on the problem, the alternatives and the sources: [`docs/ideas/duplicata.md`](docs/ideas/duplicata.md). On what
a real deployment would need (CVM, BCB, registrars, LGPD) and the risks:
[`docs/compliance-and-risk.md`](docs/compliance-and-risk.md).

### Why Stellar

- **The issuer controls who can hold the settlement asset.** A Stellar asset's issuer can require and revoke
  authorisation per holder (`AUTH_REQUIRED` / `AUTH_REVOCABLE`). That is how a regulated BRL token enforces KYC.
- **The contract uses the asset unchanged.** Its Stellar Asset Contract exposes it to Soroban as it is. The demo
  freezes an investor and shows the contract coping ([`e2e-paid.md`](docs/evidence/e2e-paid.md), steps 14–19).
- **Fees are small next to the receivable.** Servicing one R$ 50,000 duplicata among three investors cost 0.71 XLM in
  network fees ([`docs/costs.md`](docs/costs.md)).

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
[`contracts/duplicata/src/lib.rs`](contracts/duplicata/src/lib.rs), with 14 unit tests in
[`test.rs`](contracts/duplicata/src/test.rs).

## Live on testnet

| | |
|---|---|
| Contract `duplicata` (v2) | [`CCLVYQ6ZJDSFBUQPZSLV3SFRENLHPNZ6C7SK3JWV2PRVGFKMJGA4Z4A3`](https://stellar.expert/explorer/testnet/contract/CCLVYQ6ZJDSFBUQPZSLV3SFRENLHPNZ6C7SK3JWV2PRVGFKMJGA4Z4A3) |
| Previous instance (v1, in `history[]`) | `CDT5WHUACSOE7JNLDFX25DOQ5L6D7F6LCT7TGMK3QXFKYLHMVT27OVRW` |
| Settlement asset | TBRL SAC [`CBZKFLM76F7WXTM4KUNBNUXPK556XR2AMP2HHLAAH4WAUWU5E32KH2IG`](https://stellar.expert/explorer/testnet/contract/CBZKFLM76F7WXTM4KUNBNUXPK556XR2AMP2HHLAAH4WAUWU5E32KH2IG): a test-only BRL asset issued by this project, with no value |
| Deployer | [`GAS563JGZCRRXIWFUXZA33UDA5FBAUCMLFLCE74U3TTONZAEB5HPQ6UA`](https://stellar.expert/explorer/testnet/account/GAS563JGZCRRXIWFUXZA33UDA5FBAUCMLFLCE74U3TTONZAEB5HPQ6UA) |
| Source of truth | [`caatinga.artifacts.json`](caatinga.artifacts.json), written by `ctg deploy` |
| Commit hashes | The artifacts record pre-publication hashes; [`docs/git-history.md`](docs/git-history.md) maps them to published commits with identical contract code |

### End-to-end runs (every transaction linked)

| Run | What it shows | Evidence |
|---|---|---|
| Paid (listing #6) | Funding by three investors, partial payment and claim, overpayment rejected, an investor frozen by the issuer who cannot claim while the others can, full payment, reserve released | [`e2e-paid.md`](docs/evidence/e2e-paid.md) |
| Default (#7) | Partial payment, early default rejected, default, reserve applied by an investor, seller repurchase, everyone made whole | [`e2e-default.md`](docs/evidence/e2e-default.md) |
| Failed funding (#8) | Deadline missed, late investment rejected, seller cannot withdraw, third-party refund, double refund rejected | [`e2e-failed.md`](docs/evidence/e2e-failed.md) |

Each file lists every step, who signed it, the result or the contract error, the stellar.expert link and the fee
charged, plus balances before and after. The rejected steps fail in simulation and are never submitted, so they have
no hash. Their output is in the file.

Listings #1–#4 are an earlier run of the same scripts, which is why balances do not start at the 200,000 TBRL that
`setup` mints. Listings #0 and #5 are manual probes.

## Bounty requirements → where they are met

| Requirement | Where |
|---|---|
| R1 Integrate a Stellar asset with a Soroban contract | The contract moves TBRL through its Stellar Asset Contract (`token::TokenClient` in `lib.rs`); `deployArgs.token` in [`caatinga.config.ts`](caatinga.config.ts) |
| R2 End-to-end financial transaction on testnet | [`docs/evidence/e2e-paid.md`](docs/evidence/e2e-paid.md): investors pay in, the seller is paid, the debtor pays, investors are paid out (hashes linked) |
| R3 Failed payments and partial states | Partial payment (`PartiallyPaid`), frozen investor, overpayment, failed funding, default and repurchase: [`e2e-*.md`](docs/evidence/) and the unit tests |
| R4 Cost estimates with `ctg estimate` | [`docs/costs.md`](docs/costs.md): raw `ctg estimate deploy` output ([`estimate-deploy*.txt`](docs/evidence/)) compared with the fees actually charged, plus per-call fees measured on testnet |
| R5 Caatinga for deployment and operation | `ctg build`, `ctg deploy` (and `--upgrade`), `ctg smoke`, `ctg status --strict`, `ctg doctor`, `ctg inspect`. Every call to the `duplicata` contract in the scripts goes through `ctg invoke` / `ctg read` ([`scripts/lib.mjs`](scripts/lib.mjs)), and `npm run verify` reads it with `@caatinga/client` and the generated bindings. Calls to the asset's SAC (balances, minting) use the Stellar CLI, because Caatinga cannot address external contracts (friction #13) |
| R6 No real funds | Testnet only (`caatinga.config.ts` has no mainnet), a test asset, keys as Stellar CLI identities outside the repo |
| D1 Public GitHub repository | [github.com/CoKeFish/frailejon-payments](https://github.com/CoKeFish/frailejon-payments) |
| D2 Reproducible deploy and payment scripts | `package.json` scripts and [`scripts/`](scripts/) (see *Reproduce it*) |
| D3 Testnet contract IDs and deployment artifacts | [`caatinga.artifacts.json`](caatinga.artifacts.json) and the table above |
| D4 Transaction cost analysis | [`docs/costs.md`](docs/costs.md) |
| D5 Compliance and risk assumptions | [`docs/compliance-and-risk.md`](docs/compliance-and-risk.md) |
| D6 Demo video (≤ 3 min) | [youtu.be/iQRlUwdm9X8](https://youtu.be/iQRlUwdm9X8) (1:42, English narration and subtitles; it opens a real transaction and the contract on stellar.expert); same file at [frailejon-payments.vercel.app/demo.mp4](https://frailejon-payments.vercel.app/demo.mp4) |
| D7 Caatinga friction log | [`docs/friction-log.md`](docs/friction-log.md): 20 entries, with raw evidence and links to upstream issues |

## Web page

Hosted at [frailejon-payments.vercel.app](https://frailejon-payments.vercel.app) on Vercel,
published on every change by [`publish-site.yml`](.github/workflows/publish-site.yml). `npm run web` opens the same page locally (Vite, in [`web/`](web/)) that explains the problem, replays the three recorded runs step by
step, with the duplicata's state and the link to every transaction, and reads every listing live from testnet with
`@caatinga/client` and the generated bindings. It needs no wallet and signs nothing. `npm run web:build` writes a
static copy to `web/dist`. The replay data comes from `docs/evidence/e2e-*.md` via
[`scripts/web-data.mjs`](scripts/web-data.mjs).

## Verify it in one minute (no keys)

```bash
npm install
npm run verify        # @caatinga/client + generated bindings: every listing's state on testnet, no wallet
npm run status        # ctg status --strict: contract, WASM hash, bindings freshness
```

Then open any hash in `docs/evidence/e2e-*.md` on stellar.expert.

## Reproduce it

Prerequisites: Node 22, Rust 1.95 with the `wasm32v1-none` target (pinned in `rust-toolchain.toml`), and
[Stellar CLI](https://developers.stellar.org/docs/tools/cli) 28 on `PATH`. You need your own copy of the test asset,
because only its issuer can mint it.

```bash
npm install                                   # pins @caatinga/cli 3.14.1
stellar keys generate deployer --fund --network testnet
npm run doctor                                # ctg doctor
npm test                                      # 14 contract unit tests
npm run build                                 # ctg build
npm run asset                                 # your own TBRL issuer + SAC; writes its ID into caatinga.config.ts
npm run deploy:new                            # ctg deploy duplicata --upgrade: a new instance on your asset
npm run estimate                              # ctg estimate deploy (works once the WASM is on-chain: friction #7)
npm run smoke && npm run status               # ctg smoke, ctg status --strict
npm run setup                                 # demo identities, TBRL trustlines and balances
npm run e2e                                   # the three runs, ~6 min; rewrites docs/evidence/e2e-*.md
```

`npm run deploy:new` is needed because the repository's `caatinga.artifacts.json` already records our instance, so a
plain `npm run deploy` prints `[skipped]`.

This path was run from a clean clone with a new issuer and a new instance:
[`docs/evidence/reproduce-clean-clone.txt`](docs/evidence/reproduce-clean-clone.txt).

## How Caatinga is used, and why it matters

| Need | Caatinga feature | Where |
|---|---|---|
| Settle in an existing asset | `deployArgs` passes the SAC to the constructor; there is no external-contract entry, so it is a literal | `caatinga.config.ts`, friction #13 |
| Ship a fix with no admin key in a contract holding investors' money | `ctg deploy duplicata --upgrade`: a new instance, with v1 kept in `history[]` (WASM hash, git commit) | `caatinga.artifacts.json`, [`deploy-v2.txt`](docs/evidence/deploy-v2.txt) |
| Check a deploy | `ctg smoke` (`jsonEquals` on the asset), `ctg status --strict`, `ctg inspect` (local WASM matches the artifact) | [`smoke-status-v2.txt`](docs/evidence/smoke-status-v2.txt), [`inspect.txt`](docs/evidence/inspect.txt) |
| Operate as several parties without keys in the repo | `ctg invoke --source <alias>` for seller, debtor and investors | [`scripts/lib.mjs`](scripts/lib.mjs) |
| Read state from TypeScript | `ctg generate` bindings and `@caatinga/client` `read()` without a wallet | [`scripts/verify.ts`](scripts/verify.ts) |

The [friction log](docs/friction-log.md) records where Caatinga fell short and what we did about it. The main
entries:

- **#18:** amounts and hashes are mistaken for identity aliases. This confirms upstream #356.
- **#7–#8:** `ctg estimate` cannot run before the first deploy and leaves out the WASM upload (upstream #358).
- **#19:** `--source` picks the fee payer, but it is not the only signer.
- **#9:** `ctg invoke` prints no transaction hash.

We reported the new ones upstream: [#385](https://github.com/Dione-b/caatinga/issues/385) (no hash from
`invoke`), [#386](https://github.com/Dione-b/caatinga/issues/386) (external contracts and assets),
[#387](https://github.com/Dione-b/caatinga/issues/387) (retiring a contract) and
[#388](https://github.com/Dione-b/caatinga/issues/388) (`--source` and auth signing).

## Repository layout

```
contracts/duplicata/   Soroban contract and unit tests
scripts/               e2e.mjs, setup-accounts.mjs, create-test-asset.mjs, verify.ts, web-data.mjs, lib.mjs
web/                   the web page (Vite): replay of the runs and live reads
bindings/duplicata/    TypeScript bindings generated by ctg (not edited)
docs/                  costs, compliance-and-risk, friction-log, ideas/, evidence/ (raw outputs)
```

## Explored alternatives

We also prototyped two other ideas before choosing this one: a remittance payout guarantee and a rental-deposit
escrow. They are in [`docs/ideas/`](docs/ideas/), with source code in commit `b62cba7`. Their old entries remain in
`caatinga.artifacts.json` (friction #15).
