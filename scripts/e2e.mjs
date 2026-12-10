// End-to-end payment flows on Stellar testnet, through Caatinga (`ctg invoke` / `ctg read`).
//
//   node scripts/e2e.mjs            # all scenarios (~5 minutes: two of them wait for deadlines)
//   node scripts/e2e.mjs paid       # funding, partial payment, frozen investor, full payment
//   node scripts/e2e.mjs default    # default, reserve applied by an investor, seller repurchase
//   node scripts/e2e.mjs failed     # funding not completed, refunds
//
// Signers: each step names the identity that signs it (`--source`). The Stellar CLI also signs any
// authorization entry whose key is in the local keystore, so with every demo party on one machine a
// "wrong signer" cannot be shown here; that check is a unit test (money_movements_require_the_right_signer).
//
// Prerequisites: `npm run deploy` (writes caatinga.artifacts.json) and
// `node scripts/setup-accounts.mjs` (identities, TBRL trustlines and balances).
// Each run writes docs/evidence/e2e-<scenario>.md with every transaction hash and fee.

import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  Evidence, ISSUER_ALIAS, NETWORK, ROOT, UNIT, address, assetLine, fmt, nowS, sleep, snapshot, stellar,
} from "./lib.mjs";

const T = (n) => (BigInt(n) * UNIT).toString(); // whole TBRL → base units
const FACE = 50_000;
const PRICE = 48_500; // 3% discount
const RESERVE_BPS = 1_000; // 10% of the funding held as recourse reserve
const SHARES = { inv1: 25_000, inv2: 15_000, inv3: 10_000 };
const PARTIES = ["pyme", "sacado", "inv1", "inv2", "inv3"];
// Error codes of the Stellar Asset Contract that matter here.
const SAC_ERRORS = { 11: "BalanceDeauthorizedError (asset contract: trustline frozen)", 13: "TrustlineMissingError (asset contract)" };

/** Stand-in for the registrar's identifier: only its hash goes on-chain. */
const registryRef = (label) =>
  createHash("sha256").update(`demo-duplicata:${label}:${Date.now()}`).digest("hex");

async function waitUntil(ts, why) {
  const s = ts - nowS() + 8; // margin for ledger close time
  if (s > 0) {
    console.log(`     waiting ${s}s ${why}`);
    await sleep(s);
  }
}

async function listing(e, label, { fundingIn, dueIn }) {
  const ref = registryRef(label);
  const now = nowS();
  const r = await e.call(
    `List a ${FACE.toLocaleString("en-US")} TBRL duplicata for ${PRICE.toLocaleString("en-US")} TBRL, 10% reserve`,
    "pyme", "create",
    {
      cedente: "pyme", sacado: "sacado", registry_ref: ref, face_value: T(FACE), price: T(PRICE),
      reserve_bps: RESERVE_BPS, funding_deadline: now + fundingIn, due_date: now + dueIn,
    },
  );
  if (!r.ok) throw new Error("create failed; see output above");
  return { id: Number(r.value), ref, fundingDeadline: now + fundingIn, due: now + dueIn };
}

async function fund(e, id) {
  for (const [inv, face] of Object.entries(SHARES)) {
    await e.call(`${inv} buys ${face.toLocaleString("en-US")} of face value`, inv, "invest", {
      id, investor: inv, face: T(face),
    });
  }
}

const freeze = (alias, on) =>
  stellar([
    "tx", "new", "set-trustline-flags", "--source-account", ISSUER_ALIAS, "--trustor", address(alias),
    "--asset", assetLine(), on ? "--clear-authorize" : "--set-authorize", "--network", NETWORK,
  ]);

// ---------------------------------------------------------------------------------------------

async function paid() {
  const e = new Evidence(
    "paid",
    "E2E 1 — Funding, partial payment, an investor who cannot receive, full payment",
    "A seller (`pyme`) lists a registered duplicata; three investors fund it; the debtor (`sacado`) pays in two parts. " +
      "In between, the asset issuer freezes `inv3`'s trustline (as a compliance freeze or a broken wallet would): " +
      "`inv3` cannot claim, the others are not blocked, and `inv3` claims once unfrozen.",
  );
  const before = snapshot(PARTIES);
  const d = await listing(e, "paid", { fundingIn: 900, dueIn: 3_600 });
  const { id } = d;
  await e.call("List the same registered duplicata again", "pyme", "create", {
    cedente: "pyme", sacado: "sacado", registry_ref: d.ref, face_value: T(FACE), price: T(PRICE),
    reserve_bps: RESERVE_BPS, funding_deadline: d.fundingDeadline, due_date: d.due,
  }, { expectFail: true });
  await e.call("inv1 buys 25,000 of face value", "inv1", "invest", { id, investor: "inv1", face: T(25_000) });
  await e.call("inv2 buys 15,000 of face value", "inv2", "invest", { id, investor: "inv2", face: T(15_000) });
  await e.call("inv3 tries to buy 15,000 (only 10,000 left)", "inv3", "invest", { id, investor: "inv3", face: T(15_000) }, { expectFail: true });
  await e.call("inv3 buys the remaining 10,000", "inv3", "invest", { id, investor: "inv3", face: T(10_000) });
  e.check("Status after funding", "get", { id });
  await e.call("Seller withdraws the funding minus the 4,850 reserve", "pyme", "withdraw_funding", { id });
  await e.call("Debtor pays 20,000 (partial)", "sacado", "pay", { id, payer: "sacado", amount: T(20_000) });
  e.check("inv1 can claim now (25,000 / 50,000 of 20,000)", "claimable", { id, investor: "inv1" });
  await e.call("inv1 claims its share of the partial payment", "inv1", "claim", { id, investor: "inv1" });
  await e.call("Debtor tries to pay 30,001 (more than owed)", "sacado", "pay", { id, payer: "sacado", amount: T(30_001) }, { expectFail: true });
  await e.call("Debtor pays the remaining 30,000", "sacado", "pay", { id, payer: "sacado", amount: T(30_000) });
  await e.external("Issuer freezes inv3's TBRL trustline (Stellar CLI)", ISSUER_ALIAS, freeze("inv3", true));
  await e.call("inv3 tries to claim while frozen", "inv3", "claim", { id, investor: "inv3" }, { expectFail: true, codes: SAC_ERRORS });
  await e.call("inv2 claims: not blocked by inv3", "inv2", "claim", { id, investor: "inv2" });
  e.check("inv3's 10,000 waits in the contract", "claimable", { id, investor: "inv3" });
  await e.external("Issuer unfreezes inv3 (Stellar CLI)", ISSUER_ALIAS, freeze("inv3", false));
  await e.call("inv3 claims", "inv3", "claim", { id, investor: "inv3" });
  await e.call("inv1 claims the rest", "inv1", "claim", { id, investor: "inv1" });
  await e.call("Seller gets the reserve back (duplicata paid)", "pyme", "release_reserve", { id });
  e.check("Final status", "get", { id });
  e.balances("Balances", PARTIES, before);
  e.text(
    "Expected: the seller nets 48,500 (43,650 at withdrawal + 4,850 reserve); the debtor pays 50,000; " +
      "inv1/inv2/inv3 earn 750 / 450 / 300 (the 3% discount, pro rata).",
  );
  return e.save();
}

async function defaulted() {
  const e = new Evidence(
    "default",
    "E2E 2 — Default: the reserve covers investors without the seller, then the seller repurchases",
    "The debtor pays 10,000 of 50,000 and stops. After the due date an investor marks the duplicata defaulted and " +
      "applies the 4,850 recourse reserve; investors claim it straight away. The seller then repurchases the rest.",
  );
  const before = snapshot(PARTIES);
  const d = await listing(e, "default", { fundingIn: 100, dueIn: 160 });
  const { id } = d;
  await fund(e, id);
  await e.call("Seller withdraws the funding minus the reserve", "pyme", "withdraw_funding", { id });
  await e.call("Debtor pays 10,000 (partial)", "sacado", "pay", { id, payer: "sacado", amount: T(10_000) });
  await e.call("inv2 tries to mark it defaulted before the due date", "inv2", "mark_default", { id }, { expectFail: true });
  await waitUntil(d.due, "for the due date");
  await e.call("inv2 marks it defaulted (anyone can)", "inv2", "mark_default", { id });
  await e.call("inv1 applies the reserve (no seller signature)", "inv1", "apply_reserve", { id });
  await e.call("inv1 claims: half of 14,850", "inv1", "claim", { id, investor: "inv1" });
  await e.call("Seller repurchases: pays 35,150, the reserve covered the rest", "pyme", "repurchase", { id });
  await e.call("inv1 claims the rest", "inv1", "claim", { id, investor: "inv1" });
  await e.call("inv2 claims", "inv2", "claim", { id, investor: "inv2" });
  await e.call("inv3 claims", "inv3", "claim", { id, investor: "inv3" });
  await e.call("Seller tries to get the (used) reserve back", "pyme", "release_reserve", { id }, { expectFail: true });
  e.check("Final status", "get", { id });
  e.balances("Balances", PARTIES, before);
  e.text(
    "Expected: investors are made whole (750 / 450 / 300 gain); the seller nets 48,500 − 40,000 = 8,500; " +
      "the debtor paid 10,000 and still owes the seller 40,000 off-chain (the seller now holds the claim).",
  );
  return e.save();
}

async function failed() {
  const e = new Evidence(
    "failed",
    "E2E 3 — Funding not completed: every investor gets back exactly what they paid",
    "Only 20,000 of 50,000 is bought before the funding deadline. Nobody can invest afterwards, the seller cannot " +
      "withdraw, and anyone can trigger each investor's refund.",
  );
  const before = snapshot(PARTIES);
  const d = await listing(e, "failed", { fundingIn: 45, dueIn: 600 });
  const { id } = d;
  await e.call("inv1 buys 20,000 of face value", "inv1", "invest", { id, investor: "inv1", face: T(20_000) });
  await e.call("Refund requested while funding is still open", "inv2", "refund_investment", { id, investor: "inv1" }, { expectFail: true });
  await waitUntil(d.fundingDeadline, "for the funding deadline");
  await e.call("inv3 tries to invest after the deadline", "inv3", "invest", { id, investor: "inv3", face: T(30_000) }, { expectFail: true });
  await e.call("Seller tries to withdraw an unfunded duplicata", "pyme", "withdraw_funding", { id }, { expectFail: true });
  await e.call("A third party (deployer) triggers inv1's refund", "deployer", "refund_investment", { id, investor: "inv1" });
  await e.call("Second refund for the same investor", "deployer", "refund_investment", { id, investor: "inv1" }, { expectFail: true });
  e.check("Final status", "get", { id });
  e.balances("Balances", PARTIES, before);
  e.text("Expected: every balance back where it started.");
  return e.save();
}

const SCENARIOS = { paid, default: defaulted, failed };
const pick = process.argv[2];
const names = pick ? [pick] : Object.keys(SCENARIOS);
const allFees = [];
for (const n of names) {
  if (!SCENARIOS[n]) throw new Error(`Unknown scenario "${n}". Use: ${Object.keys(SCENARIOS).join(", ")}`);
  console.log(`\n=== ${n} ===`);
  allFees.push(...(await SCENARIOS[n]()));
}

// Fee per contract method, from the transactions above (fee actually charged, from Horizon).
const by = {};
for (const { method, fee } of allFees) (by[method] ??= []).push(fee);
const rows = Object.entries(by).map(([m, fees]) => {
  const sorted = [...fees].sort((a, b) => (a < b ? -1 : 1));
  const avg = fees.reduce((a, b) => a + b, 0n) / BigInt(fees.length);
  return `| \`${m}\` | ${fees.length} | ${sorted[0].toLocaleString("en-US")} | ${avg.toLocaleString("en-US")} | ${sorted.at(-1).toLocaleString("en-US")} |`;
});
const out = [
  `# Fees charged per contract call (testnet)`,
  "",
  `Run at ${new Date().toISOString()}, scenarios: ${names.join(", ")}. Source: \`fee_charged\` on Horizon for each transaction in \`docs/evidence/e2e-*.md\`. 1 XLM = 10,000,000 stroops.`,
  "",
  "| Method | Calls | Min (stroops) | Avg | Max |",
  "|---|---|---|---|---|",
  ...rows,
  "",
];
writeFileSync(join(ROOT, "docs", "evidence", `fees-${names.length > 1 ? "all" : names[0]}.md`), out.join("\n"));
console.log("\n" + out.join("\n"));
