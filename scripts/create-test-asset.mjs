// Creates your own copy of the TBRL test asset, so you can reproduce everything without our keys:
// a funded issuer identity, the AUTH_REVOCABLE flag (to demo a frozen investor) and the asset's
// Stellar Asset Contract. Then it writes the new SAC ID into caatinga.config.ts.
//
//   node scripts/create-test-asset.mjs
//   npm run deploy:new      # ctg deploy duplicata --upgrade: a new instance using your asset
//
// Caatinga cannot create or declare an external asset (docs/friction-log.md #13, #14), so this
// uses the Stellar CLI. Testnet only; the asset has no value.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ASSET_CODE, ISSUER_ALIAS, NETWORK, ROOT, address, stellar } from "./lib.mjs";

function must(r, what) {
  if (!r.ok) throw new Error(`${what} failed:\n${r.out}`);
  return r.out;
}

if (!stellar(["keys", "address", ISSUER_ALIAS]).ok) {
  must(stellar(["keys", "generate", ISSUER_ALIAS, "--fund", "--network", NETWORK]), "issuer identity");
}
const issuer = address(ISSUER_ALIAS);
console.log(`issuer ${ISSUER_ALIAS}: ${issuer}`);

must(
  stellar(["tx", "new", "set-options", "--source-account", ISSUER_ALIAS, "--set-revocable", "--network", NETWORK]),
  "set AUTH_REVOCABLE",
);

const asset = `${ASSET_CODE}:${issuer}`;
let sac = stellar(["contract", "id", "asset", "--asset", asset, "--network", NETWORK]).out.trim().split(/\s+/).pop();
const deployed = stellar(["contract", "asset", "deploy", "--asset", asset, "--source", ISSUER_ALIAS, "--network", NETWORK]);
if (!deployed.ok && !/already exists|ExistingValue/i.test(deployed.out)) must(deployed, "SAC deploy");
console.log(`asset ${asset}\nSAC   ${sac}`);

const cfgPath = join(ROOT, "caatinga.config.ts");
const cfg = readFileSync(cfgPath, "utf8");
const next = cfg.replace(/const TBRL_SAC_TESTNET = "C[A-Z2-7]{55}";/, `const TBRL_SAC_TESTNET = "${sac}";`);
if (next === cfg && !cfg.includes(sac)) throw new Error("Could not find TBRL_SAC_TESTNET in caatinga.config.ts");
writeFileSync(cfgPath, next);
console.log(`\ncaatinga.config.ts now settles in ${sac}.\nNext: npm run deploy:new && npm run setup && npm run e2e`);
