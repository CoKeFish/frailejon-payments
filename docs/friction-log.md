# Caatinga friction log

Real friction found while building with Caatinga, written down as it happened. Each entry says what we ran, what we
saw, what we expected, how we worked around it, and whether it is Caatinga, Stellar CLI, docs, or our own mistake.

## Environment

- Caatinga: `@caatinga/cli` 3.14.1 and `@caatinga/core` 3.14.1 (pinned exactly in `package.json`)
- Stellar CLI: 28.0.0, installed with `winget install Stellar.StellarCLI --version 28.0.0`
- Rust 1.95.0, `soroban-sdk` 27.0.6, target `wasm32v1-none`
- Node 22.22.0, npm 10.9.4
- OS: Windows 11 Home, Git Bash and PowerShell

## Entries

| # | When (UTC) | Command / area | What happened | Expected | Workaround | Kind | Severity |
|---|---|---|---|---|---|---|---|
| 1 | 2026-12-09 23:40 | `ctg init` | `ctg init <projectName>` only creates a new folder. There is no way to initialise Caatinga inside an existing git repository. | `ctg init . --minimal` or an `--here` flag. | Scaffolded in a temp folder and copied `caatinga.config.ts`, `caatinga.artifacts.json` and `package.json` by hand. | Caatinga (UX) | Low |
| 2 | 2026-12-09 23:40 | `ctg init --minimal` output | The generated `package.json` scripts use POSIX shell syntax (`--source ${CAATINGA_SOURCE:-alice}`). npm runs scripts with `cmd.exe` on Windows, where that syntax is not expanded. | Cross-platform scripts, or an explicit `--source alice`. | Wrote our own scripts with an explicit `--source deployer`. Not yet reproduced end to end on Windows; to confirm. | Caatinga (template) | Medium on Windows |
| 3 | 2026-12-09 23:40 | `ctg init --minimal` output | The scaffold's `caatinga.config.ts` includes a `mainnet` network and the devDependencies use a caret range (`^3.14.1`), while the README asks to "pin an exact version". | Testnet-only scaffold; exact versions, as the docs recommend. | Removed `mainnet`, pinned `3.14.1`. | Caatinga (template) | Low |
| 4 | 2026-12-10 00:05 | Stellar CLI on Windows | `winget` installs Stellar CLI 28.0.0 to `C:\Program Files (x86)\Stellar CLI`. The running shell does not see it until restarted, and `ctg doctor` then reports it missing. | — | `export PATH="/c/Program Files (x86)/Stellar CLI:$PATH"`. | Environment (not Caatinga) | Low |
| 5 | 2026-12-10 00:06 | `ctg doctor` | With a Cargo workspace (`soroban-sdk = { workspace = true }` in each contract), the version matrix prints `soroban-sdk: (not found in contracts\duplicata\Cargo.toml)` for every contract. | Resolve the version from the workspace root `Cargo.toml` (`buildRoot`). | None needed; advisory only. | Caatinga (bug) | Low |
| 6 | 2026-12-10 00:06 | `ctg doctor` | Reports `@stellar/stellar-sdk 17.5.0 is newer than the last-tested 16.0.1`, but `npm ls @stellar/stellar-sdk` in the project is empty: the version comes from somewhere else (npx cache or a transitive install). | Say which installation it inspected. | None; advisory. | Caatinga (diagnostics) | Low |
| 7 | 2026-12-10 00:07 | `ctg estimate deploy <c>` **before the first deploy** | For all three contracts: `Fee estimate unavailable: Command failed: stellar tx simulate ...`. Running that simulation by hand gives `HostError: Error(Storage, MissingValue)`: the create-contract transaction references a WASM hash that is not on-chain yet. Raw output: `docs/evidence/estimate-deploy.txt`. | An estimate for a first deploy, including the WASM upload. | Deployed with `ctg deploy`, then re-ran the estimate (works once the WASM is uploaded: `docs/evidence/estimate-deploy-after-upload.txt`). Real costs taken from Horizon (`docs/evidence/deploy-transactions.txt`). | Caatinga (bug). Related upstream: [#358](https://github.com/Dione-b/caatinga/issues/358) (estimate omits the WASM upload). Our case adds that before the first upload the estimate does not run at all. | **High** for the bounty rule "document cost estimates with `ctg estimate`" |
| 8 | 2026-12-10 00:09 | `ctg estimate deploy` vs real cost | Once it runs, the estimate (~68,500 stroops) covers only the instantiate transaction. The real first deploy of `duplicata` cost 31,996,469 stroops for the upload plus 55,818 for the instantiate: the estimate is ~0.2% of the real cost. | Upload + instantiate, or a clear note that the upload is excluded. | Documented both numbers in the cost analysis. | Caatinga (same as #358) | High |
| 9 | 2026-12-10 00:09 | `ctg deploy` output | The deploy prints contract IDs but no transaction hashes, and `caatinga.artifacts.json` does not store them. To evidence cost and history we had to list the deployer's transactions on Horizon. | Print (and optionally store) the upload and create transaction hashes. | Horizon `accounts/<G...>/transactions`. | Caatinga (feature gap) | Medium |
| 10 | 2026-12-10 00:09 | Artifacts metadata | `metadata.gitCommit` records the last commit (`f751520`) although the contracts were uncommitted at deploy time. Nothing marks the tree as dirty. | A `dirty: true` flag, or a warning. | Commit before deploying: the v2 redeploy records `6e20c86`, which holds the deployed source. | Caatinga (feature gap) | Low |
| 11 | 2026-12-10 00:09 | `ctg smoke` expect DSL | `expect: "CBIEL..."` (plain string) failed for an `Address` return: stdout is the JSON string **with quotes** (`got: "CBIEL..."`). The docs say a plain string is an "exact stdout match" and only show numbers. | Docs that say string returns are JSON-quoted, or compare decoded values. | `{ matcher: "jsonEquals", value: JSON.stringify(id) }`. | Docs | Medium |
| 12 | 2026-12-10 00:10 | `ctg status` / bindings | Bindings live under a `frontend` config block, even for Node scripts that have no frontend. `ctg status` prints a multi-line warning per contract. | A neutral `bindings.output` field. | Set `frontend.bindingsOutput: "./bindings"` with no frontend; `ctg status --strict` then passes (`docs/evidence/smoke-status-v2.txt`). | Caatinga (naming) | Low |
| 13 | 2026-12-10 00:05 | Config: external contracts | Nothing in `docs/config.md` covers external contracts such as a token's SAC. We pass the USDC SAC address as a literal in `deployArgs`. It works, but `${contracts.*}` placeholders cannot reference it and `ctg status` does not show it. | A way to declare external contract IDs per network. | Literal constant in `caatinga.config.ts`. | Docs / feature gap | Low |
| 14 | 2026-12-10 03:24 | External asset setup | The settlement asset (TBRL, a test asset) needs an issuer account, the `AUTH_REVOCABLE` flag and a deployed SAC. None of that can be expressed or run from Caatinga: three Stellar CLI commands outside the tool (`docs/evidence/test-asset-setup.txt`). | A `postDeploy`-like "pre-deploy" step, or an `assets` block that deploys a SAC for a classic asset. | Stellar CLI, output saved as evidence, SAC ID as a literal in the config (see #13). | Feature gap | Medium |
| 15 | 2026-12-10 03:26 | `ctg deploy --upgrade` / artifacts | After removing `remesa` and `caucao` from `caatinga.config.ts`, their entries stay in `caatinga.artifacts.json`. `ctg status` no longer lists them, so nothing shows they are there. There is no command to retire a contract, and the artifacts file must not be edited by hand. | `ctg status` listing artifacts not in the config, and a `ctg retire <contract>` (or `prune`) that moves them to history. | Left them; the README says they are retired prototypes. | Feature gap | Low |
| 16 | 2026-12-10 03:26 | `ctg deploy` → auto `generate` | Generation pulls `@stellar/stellar-sdk` through npx at its latest version (17.5.0), then warns it is newer than the last-tested 16.0.1 and asks to pin it "in package.json", although the project never depends on it directly. The generated `bindings/duplicata/package.json` gets `"^17.5.0"`. | Use the last-tested SDK version for generation, or explain where to pin it. | None yet; noted. | Caatinga (versioning) | Low |
| 17 | 2026-12-10 03:26 | `ctg deploy` hint | After a deploy in a project with no frontend, the CLI suggests `Next: npm run dev`, a script that does not exist here. | Suggest `ctg smoke` / `ctg status`, or nothing. | Ignore. | Caatinga (UX) | Low |

## What worked well

- `buildRoot: "."` built the three contracts of the Cargo workspace in one `ctg build`.
- `ctg deploy` (full graph) uploaded, instantiated with constructor args and wrote `caatinga.artifacts.json` with
  WASM hash, rustc and Caatinga versions in one command, with no retries needed on testnet.
- `ctg smoke` with `jsonEquals` is a quick post-deploy check that each contract points at the right asset.
- Identity aliases (`--source deployer`) kept secret keys out of the repo with zero setup beyond `stellar keys`.
- `ctg deploy duplicata --upgrade` created a new instance and kept the old one in `history[]` with its WASM hash, git
  commit and `reason: "upgrade"`: an audit trail of which code held investors' money, with no admin key in the contract.
- With `frontend.bindingsOutput` set, the deploy generated bindings and `ctg status --strict` reported them `fresh`.
