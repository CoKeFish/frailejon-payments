# Note on commit hashes

Before publishing, the history was rewritten once to drop internal working notes and to scrub local file paths from
raw evidence. Commit hashes changed; the code did not. `caatinga.artifacts.json` and the headers of some raw evidence
files keep the hashes that existed at the time, and must not be edited by hand. This table maps them:

| Recorded hash | Published commit | Same `contracts/` tree and `Cargo.lock` |
|---|---|---|
| `f751520` (v1 deploy metadata, bootstrap) | `70726cd` | no contracts yet (see friction #10) |
| `2041a73` (three prototypes) | `b62cba7` | yes, tree `27e4d07a` |
| `6e20c86` (v2 deploy metadata, `gitCommit`) | `5c7722e` | yes, tree `9872a850` |
| `878a5e5` | `62cd60c` | yes, tree `9872a850` |
| `3a89e27` | `b7430a7` | yes |
| `cd02cb6` | `7df5fce` | yes |

Check: `git rev-parse 5c7722e:contracts` prints `9872a85005d5bdc6cf45538223772c90e86877de`, and `npx ctg inspect
duplicata --network testnet` reports that the local WASM matches the deployed hash `87900d5a…`.
