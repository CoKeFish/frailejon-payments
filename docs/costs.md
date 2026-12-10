# Transaction cost analysis

All figures come from Stellar **testnet** and are in stroops (1 XLM = 10,000,000 stroops). Resource prices on
mainnet are set by the network and can differ, so read these as orders of magnitude, not a quote. Fees are paid in
XLM by whoever submits the transaction, never in the settlement asset.

## 1. Deploy: `ctg estimate` vs. what was actually charged

| | `ctg estimate deploy duplicata` | Real fee charged (Horizon) |
|---|---|---|
| v1, before the first deploy | **Did not run**: `Fee estimate unavailable` ([raw](evidence/estimate-deploy.txt)); a manual `stellar tx simulate` returned `Error(Storage, MissingValue)`, output not saved (friction #7) | — |
| v1 WASM upload | not estimated | 31,996,469 ([`9503cb46…`](https://stellar.expert/explorer/testnet/tx/9503cb46b7ea43164c6a4054bd54cdf4d88903af5c8338b155442d1aa788e8f9)) |
| v1 instantiate | 68,486, once the WASM was on-chain ([raw](evidence/estimate-deploy-after-upload.txt)) | 55,818 ([`36da8f68…`](https://stellar.expert/explorer/testnet/tx/36da8f686bf15991942c33c2f84f2e2ab03efae56bb8304645d82cae6a89bd91)) |
| v2 WASM upload (22,257 bytes) | not estimated | 36,940,315 ([`af4ddef4…`](https://stellar.expert/explorer/testnet/tx/af4ddef446e141a1952e1f4bc79c9532ed273365e0b3e8593d5d797dbfd49a11)) |
| v2 instantiate | 68,711 ([raw](evidence/estimate-deploy-v2.txt)) | 55,910 ([`3c403998…`](https://stellar.expert/explorer/testnet/tx/3c403998e4cfa37762742dfc272c499abbecf9fb9d833f0716bb22d6cb96df1d)) |
| **v2 total** | **68,711** | **36,996,225 (≈ 3.70 XLM)** |

The estimate covers the instantiate transaction and overshoots it by about 23%, which is safe. It leaves out the WASM
upload, which is **99.8%** of what a first deploy costs. Before the first upload it does not run at all. Both
problems are in the friction log (#7, #8) and relate to upstream issue
[#358](https://github.com/Dione-b/caatinga/issues/358). For budgeting, use the real figure: about **3.7 XLM per
deploy of this contract**.

Setting up the test asset outside Caatinga cost 100 stroops for the issuer flags
([`636bfeb3…`](https://stellar.expert/explorer/testnet/tx/636bfeb3cc1fd8a4ba8a9ff682280369af6c26271ec571f358f70628beb8dbe0)) and
116,386 for deploying the asset's SAC
([`01fe3926…`](https://stellar.expert/explorer/testnet/tx/01fe39267f11ea4a3df9e8fca6bd219b82663277eed166c4470d37283382cad4); [raw](evidence/test-asset-setup.txt)).

## 2. Each contract call, measured on testnet

`ctg estimate` only covers `deploy` and `verify`, so operation costs were measured instead. Each figure is the fee
actually charged for a call made by `scripts/e2e.mjs`, read from Horizon. Every transaction is linked in
`docs/evidence/e2e-*.md`.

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

Source: [`evidence/fees-all.md`](evidence/fees-all.md), written by the same run as `e2e-paid.md`, `e2e-default.md` and `e2e-failed.md`.

**Why `create` and `invest` dominate.** Each one creates new persistent entries (the receivable and its registry
lock, or the investor's position) and pays rent up front to keep them alive for about 120 days. The other calls only
update existing entries.

## 3. What one duplicata costs, start to finish

Below: one 50,000 TBRL duplicata (standing in for R$ 50,000), three investors, paid in two instalments. These are the
actual fees of every contract call in the *Paid* run, not averages. The issuer's freeze and unfreeze of `inv3` (100
stroops each) are part of the demo, not of servicing, and are left out.

| Step (from `e2e-paid.md`) | Paid by | Fee (stroops) |
|---|---|---|
| List a 50,000 TBRL duplicata for 48,500 TBRL, 10% reserve [afa07e94df…](https://stellar.expert/explorer/testnet/tx/afa07e94df05b035bf863c6cb7de5547dec7f2d6ffb8ff3036454adf30cd9354) | pyme | 3,621,643 |
| inv1 buys 25,000 of face value [4b5ea46dd6…](https://stellar.expert/explorer/testnet/tx/4b5ea46dd67c75641df40ff2ad1ffb38774cc3961a48a7da9ec8c75956c3b68b) | inv1 | 1,129,874 |
| inv2 buys 15,000 of face value [117f6b4552…](https://stellar.expert/explorer/testnet/tx/117f6b45526fcbea031db71f49053a38eeba6ee3620bba71dfcd89ebda37cdfa) | inv2 | 1,129,874 |
| inv3 buys the remaining 10,000 [b887bd7c99…](https://stellar.expert/explorer/testnet/tx/b887bd7c999f491cbb5db0ef304b48ad84b2edad03cc272a3715d3aa5477088e) | inv3 | 1,129,875 |
| Seller withdraws the funding minus the 4,850 reserve [6969232581…](https://stellar.expert/explorer/testnet/tx/6969232581b6933320883ffc81a2a5b541aff3c1b27c2f26d1e67b15452fbb88) | pyme | 8,915 |
| Debtor pays 20,000 (partial) [91986e0836…](https://stellar.expert/explorer/testnet/tx/91986e08366f656332d0a559141a2c151061998ede6b27e11a3c6ad4b94f9536) | sacado | 43,584 |
| inv1 claims its share of the partial payment [e784bd89ab…](https://stellar.expert/explorer/testnet/tx/e784bd89ab235aaa1720b8e620c068adda5753e76bac04d63721decdc80ea8f8) | inv1 | 9,039 |
| Debtor pays the remaining 30,000 [bef3b4ed3b…](https://stellar.expert/explorer/testnet/tx/bef3b4ed3b105c5704caad7befaadb88607767ec4cbfddd24997dc9173b08047) | sacado | 11,134 |
| inv2 claims: not blocked by inv3 [963375e84c…](https://stellar.expert/explorer/testnet/tx/963375e84ce3eff66654a1ca80d8e0c077f02f3361eefa57b39c2eb188a73a50) | inv2 | 9,036 |
| inv3 claims [9277814557…](https://stellar.expert/explorer/testnet/tx/927781455711b42743e7c519e30fd6859626e7c51fa48d9ff1b9bda39f57e853) | inv3 | 9,036 |
| inv1 claims the rest [2b099abb9d…](https://stellar.expert/explorer/testnet/tx/2b099abb9da5c20be84d95ceaac903b4d12aa047fc4d6974b0fdce4c0cd2d30c) | inv1 | 9,036 |
| Seller gets the reserve back (duplicata paid) [320120ecaf…](https://stellar.expert/explorer/testnet/tx/320120ecaf197b9ef71da7821dcbec420b65c75b7c678c9f5e07061a2541f059) | pyme | 8,816 |
| **Total** | | **7,119,862 (≈ 0.71 XLM)** |

By party: pyme 3,639,374 (0.364 XLM), inv1 1,147,949 (0.115 XLM), inv2 1,138,910 (0.114 XLM), inv3 1,138,911 (0.114 XLM), sacado 54,718 (0.005 XLM).

That is about **0.71 XLM in network fees to service a R$ 50,000 receivable**. The seller and the investors each pay
mostly a one-off ~0.11–0.36 XLM to open their position, and a few thousand stroops per later action.

The cost does not depend on the receivable's size, only on how many investors and payments there are. Each extra
investor adds about one `invest` plus one `claim` per payment they collect. A small duplicata split among many small
investors is therefore where fees matter most.

## 4. How to lower it

- **Shorter rent extensions.** The contract extends entries to about 120 days on every access. Extending to the due
  date plus a margin would cut the up-front rent in `create` and `invest`, at the cost of more restore operations if
  a duplicata sits untouched for longer.
- **Batching claims** is deliberately not done. Pull-based claims cost each investor about 0.001 XLM, and they are
  why one investor who cannot receive never blocks the others (see `e2e-paid.md`, steps 14–19).
- **Fee payer.** On mainnet a platform could sponsor its users' fees, for example with fee-bump transactions, so
  that investors and debtors never need XLM.
