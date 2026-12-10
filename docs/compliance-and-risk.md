# Compliance assumptions and risks

This is a testnet demo, not a product and not legal advice. It settles in **TBRL**, a test asset with no value issued
by this project. Below: what we assume a real deployment in Brazil would need, what the contract enforces by itself,
and what it does not.

## Who is who

| Role | In the demo | In a real deployment |
|---|---|---|
| Seller (*cedente*) | `pyme` | An SME that sold on credit and issued the duplicata |
| Debtor (*sacado*) | `sacado` | The buyer who owes the duplicata |
| Investors | `inv1`, `inv2`, `inv3` | Clients of an authorised platform or fund |
| Registrar | — (a hash stands in) | B3, CERC or Núclea, which keep the duplicata's ownership record |
| Settlement asset issuer | `tbrl-issuer` | A regulated issuer of a BRL token, or an anchor |
| Servicer / platform | the scripts | The authorised platform that lists duplicatas and collects from debtors |

## Regulatory assumptions (Brazil)

1. **The duplicata lives at the registrar, not on-chain.** The *duplicata* is defined by
   [Law 5.474/1968](https://www.planalto.gov.br/ccivil_03/leis/l5474.htm), and
   [Law 13.775/2018](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13775.htm) created the electronic
   duplicata. Electronic duplicatas are registered with authorised registrars,
   and the registrar's record decides who owns the receivable. The contract stores only a SHA-256 hash of the
   registrar's identifier. Selling fractions would also need the assignment registered at the registrar. The contract
   does not replace that step.
2. **Selling fractions to investors is a securities offering.** We assume it runs through a crowdfunding platform
   authorised under CVM Resolution 88/2022, or inside a receivables fund (FIDC, CVM Resolution 175/2022). In both
   cases the contract is the platform's **servicing logic**: it collects, splits each payment pro rata, and handles
   default and recourse. It is not an offer, and this repository offers nothing to anyone.
3. **Settlement in a BRL token.** TBRL stands in for a BRL-denominated token from a regulated issuer or an anchor.
   As we understand it, [Law 14.478/2022](https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2022/lei/l14478.htm) and
   BCB Resolutions 519–521/2025 regulate the platform and any custody of
   virtual assets, and they treat international payments with virtual assets as foreign exchange. Investors from
   abroad paying in USD stablecoins would therefore be an FX operation.
4. **KYC and AML** belong to the platform and the asset issuer. On Stellar the issuer can require authorisation for
   every trustline (`AUTH_REQUIRED`), which limits holding the asset to verified accounts. The demo shows the related
   power to freeze a trustline (`AUTH_REVOCABLE`) in `docs/evidence/e2e-paid.md`.
5. **LGPD.** No personal or commercial data goes on-chain: no company names, tax IDs or invoice contents. Accounts are
   pseudonymous addresses, and the duplicata is a hash.
6. **Out of scope:** taxes on investor gains (IR, IOF), the platform's own fees, and late-payment interest and fines
   (*juros de mora*, *multa*).

## What the contract enforces, and what it assumes

| Concern | Enforced on-chain | Assumed off-chain |
|---|---|---|
| The duplicata exists and is genuine | — | The registrar's record, checked by the platform before listing |
| Same duplicata sold twice | No second open listing for the same registry reference in this contract (`AlreadyListed`) | Across platforms: the registrar |
| Seller drawing on itself ("cold" duplicata) | `cedente != sacado` (`InvalidParties`) | Related-party checks (different accounts, same owner) |
| Investors' money if funding fails | Exact refund to each investor, which anyone can trigger | — |
| Splitting collections | Pro rata, rounded down, with no dust at the end; pull-based, so one investor who cannot receive does not block the others | — |
| Seller recourse (*coobrigação*) | A reserve (`reserve_bps`) locked at funding and applicable by anyone after a default; repurchase uses it first | Recourse beyond the reserve is the seller's legal obligation, enforced in court |
| Debtor pays | Partial payments, payments after default, overpayment rejected | In practice the debtor pays by Pix or boleto in BRL, and the servicer converts that to the token and calls `pay` |
| Who signs what | `require_auth` on the seller, debtor and investor for their own money movements (unit test `money_movements_require_the_right_signer`) | Key custody of each party |

## Risks and limits

- **Credit risk stays with investors beyond the reserve.** A 10% reserve covers a 10% shortfall: in the demo default it
  covered 4,850 of a 40,000 shortfall, and investors were made whole only because the seller repurchased the rest. If the debtor pays
  nothing and the seller does not repurchase, investors recover the reserve plus whatever the debtor pays late. The
  status then stays `Defaulted`, with no write-off state.
- **Listing squatting.** Anyone can list a registry reference, and while that listing is open nobody else can list
  the same one. Someone who knows a duplicata's identifier could block it with a listing whose funding deadline is
  far away. In production, listing goes through the platform after it checks the registrar, for example by allowing
  only an authorised lister. That is not implemented here; capping the funding window would only shorten the block.
- **Reserve size is a commercial choice.** It is fixed per listing and is visible before anyone invests (`get`).
  Investors should treat it like the subordination of a FIDC.
- **The debtor's debt after the reserve is used.** The reserve is the seller's money. When it covers part of a
  default, the debtor still owes that part to the seller off-chain. The contract records only what it collected.
- **Issuer power.** The settlement asset's issuer can freeze any holder. A frozen investor cannot claim, and their
  share waits in the contract (shown on testnet). This is a compliance feature and a centralisation risk at the same
  time.
- **No admin and no in-place upgrade.** The contract has no owner key. A fix ships as a new instance with
  `ctg deploy duplicata --upgrade`, as already done once (v1 → v2, recorded in `caatinga.artifacts.json` `history`).
  Listings on the old instance keep running on the old code. That is the trade-off for no one being able to change
  the rules under investors' money.
- **State expiry (TTL).** Entries are extended to about 120 days on every access. A duplicata that nobody touches for
  longer than that is archived and must be restored before use. The data is not lost.
- **Local signing in the demo.** All demo identities live in one Stellar CLI keystore, and the CLI signs any
  authorisation entry it holds a key for (`docs/friction-log.md` #19). In production each party signs with its own
  wallet.
- **Testnet only.** The fee figures in `docs/costs.md` were measured on testnet and are indicative, not a quote.
