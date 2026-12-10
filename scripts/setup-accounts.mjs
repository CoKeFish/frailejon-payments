// Prepares the demo parties on testnet: one Stellar CLI identity each (funded by Friendbot),
// a TBRL trustline, and a TBRL balance minted by the test issuer.
//
// Everything here is classic-asset plumbing that Caatinga does not cover, so it uses the
// Stellar CLI directly (see docs/friction-log.md #14). Re-running it is safe: existing
// identities and trustlines are kept, and balances are only topped up.
//
//   node scripts/setup-accounts.mjs

import { PARTIES, ISSUER_ALIAS, NETWORK, UNIT, address, assetLine, balance, fmt, stellar, tokenId } from "./lib.mjs";

const TARGET = 200_000n * UNIT; // TBRL per party

function ensureIdentity(alias) {
  if (stellar(["keys", "address", alias]).ok) return;
  console.log(`creating identity ${alias}`);
  const r = stellar(["keys", "generate", alias, "--fund", "--network", NETWORK]);
  if (!r.ok) throw new Error(r.out);
}

ensureIdentity(ISSUER_ALIAS);
console.log(`asset ${assetLine()} · SAC ${tokenId()}`);

for (const alias of PARTIES) {
  ensureIdentity(alias);
  const current = balance(alias);
  if (current === null) {
    console.log(`${alias}: adding ${assetLine().split(":")[0]} trustline`);
    const t = stellar(["tx", "new", "change-trust", "--source-account", alias, "--line", assetLine(), "--network", NETWORK]);
    if (!t.ok) throw new Error(t.out);
  }
  const have = balance(alias) ?? 0n;
  if (have < TARGET) {
    const amount = TARGET - have;
    const m = stellar([
      "contract", "invoke", "--id", tokenId(), "--source-account", ISSUER_ALIAS, "--network", NETWORK,
      "--", "mint", "--to", address(alias), "--amount", amount.toString(),
    ]);
    if (!m.ok) throw new Error(m.out);
  }
  console.log(`${alias.padEnd(7)} ${address(alias)}  ${fmt(balance(alias))} TBRL`);
}
