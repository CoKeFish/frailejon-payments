// Turns the recorded testnet runs (docs/evidence/e2e-*.md, written by scripts/e2e.mjs) and the
// deploy artifacts into the static data the web page replays. Nothing here talks to the network.
//
//   node scripts/web-data.mjs      # writes web/src/data.json

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const num = (s) => Number((String(s).match(/-?[\d,]+/)?.[0] ?? "NaN").replace(/,/g, ""));

const artifacts = JSON.parse(read("caatinga.artifacts.json"));
const duplicata = artifacts.networks.testnet.contracts.duplicata;

// Public testnet addresses of the demo parties, as recorded by `npm run setup`.
const parties = {};
for (const line of read("docs/evidence/setup-accounts.txt").split("\n")) {
  const m = line.match(/^(pyme|sacado|inv[123])\s+(G[A-Z2-7]{55})/);
  if (m) parties[m[1]] = m[2];
}

const RUNS = [
  { key: "paid", file: "e2e-paid.md", title: "The debtor pays" },
  { key: "default", file: "e2e-default.md", title: "The debtor defaults" },
  { key: "failed", file: "e2e-failed.md", title: "Funding falls short" },
];

function cells(line) {
  return line.split("|").slice(1, -1).map((c) => c.trim());
}

function parseRun({ key, file, title }) {
  const md = read(`docs/evidence/${file}`);
  const lines = md.split("\n");
  const summary = lines.find((l, i) => i > 1 && l.trim() && !l.startsWith("#") && !l.startsWith("-"))?.trim().replace(/`/g, "") ?? "";
  const ranAt = md.match(/Run at: (\S+)/)?.[1] ?? null;

  const steps = [];
  for (const line of lines) {
    if (!/^\| \d+ \|/.test(line)) continue;
    const [n, text, signer, result, tx, fee] = cells(line);
    const hash = tx.match(/tx\/([0-9a-f]{64})/)?.[1] ?? null;
    const err = result.match(/Error\((?:Contract), #(\d+)\) (\w+)(?: \(([^)]*)\))?/);
    steps.push({
      n: Number(n),
      text,
      signer: signer === "—" ? null : signer,
      result,
      kind: result.startsWith("Rejected") ? "rejected" : hash ? "tx" : tx.startsWith("read") ? "read" : "info",
      hash,
      fee: fee ? num(fee) : null,
      error: err ? { code: Number(err[1]), name: err[2], note: err[3] ?? null } : null,
    });
  }

  const balances = [];
  const bStart = lines.findIndex((l) => l.startsWith("### Balances"));
  for (const line of lines.slice(bStart)) {
    if (!/^\| (pyme|sacado|inv\d) \|/.test(line)) continue;
    const [party, before, after, change] = cells(line);
    balances.push({ party, before: num(before), after: num(after), change: num(change.replace("+", "")) });
  }
  const expected = md.match(/^Expected: (.*)$/m)?.[1] ?? "";

  // Replay the contract state step by step, so the page can show the duplicata at any point.
  const FACE = 50_000;
  const PRICE = 48_500;
  const state = {
    id: null,
    status: "Funding",
    face: FACE,
    price: PRICE,
    sold: 0,
    raised: 0,
    collected: 0,
    reserve: 0,
    reserveUsed: 0,
    withdrawn: 0,
    reserveReleased: false,
    holders: { inv1: { face: 0, claimed: 0, refunded: false, frozen: false }, inv2: { face: 0, claimed: 0, refunded: false, frozen: false }, inv3: { face: 0, claimed: 0, refunded: false, frozen: false } },
  };
  for (const s of steps) {
    const t = s.text;
    const ok = s.kind !== "rejected";
    if (ok) {
      if (s.n === 1) state.id = num(s.result);
      let m;
      if ((m = t.match(/^(inv\d) buys (?:the remaining )?([\d,]+)/))) {
        const face = num(m[2]);
        state.holders[m[1]].face += face;
        state.sold += face;
        state.raised += num(s.result);
        if (state.sold === FACE) {
          state.status = "Active";
          state.reserve = (state.raised * 1000) / 10000;
        }
      } else if (/withdraws/.test(t)) {
        state.withdrawn = num(s.result);
      } else if ((m = t.match(/^(inv\d) claims/)) && s.kind === "tx") {
        state.holders[m[1]].claimed += num(s.result);
      } else if (/unfreezes (inv\d)/.test(t)) {
        state.holders[t.match(/unfreezes (inv\d)/)[1]].frozen = false;
      } else if (/freezes (inv\d)/.test(t)) {
        state.holders[t.match(/freezes (inv\d)/)[1]].frozen = true;
      } else if ((m = t.match(/triggers (inv\d)'s refund/))) {
        state.holders[m[1]].refunded = true;
        state.status = "FundingFailed";
      } else if (/reserve back/.test(t) && s.kind === "tx") {
        state.reserveReleased = true;
      }
      const snap = s.result.match(/status (\w+); sold ([\d,]+); collected ([\d,]+); reserve ([\d,]+) \(used ([\d,]+)\)/);
      if (snap) {
        state.status = snap[1];
        state.sold = num(snap[2]);
        state.collected = num(snap[3]);
        state.reserve = num(snap[4]);
        state.reserveUsed = num(snap[5]);
      }
      if (state.status === "FundingFailed") state.reserve = 0;
    }
    s.state = structuredClone(state);
  }

  return { key, title, summary, ranAt, file: `docs/evidence/${file}`, steps, balances, expected };
}

const data = {
  network: "testnet",
  contractId: duplicata.contractId,
  wasmHash: duplicata.wasmHash,
  deployedAt: duplicata.deployedAt,
  previous: (duplicata.history ?? []).map((h) => ({ contractId: h.contractId, wasmHash: h.wasmHash, reason: h.reason })),
  token: duplicata.resolvedDeployArgs?.token,
  // The deploying identity is not stored in the artifacts; this is the address in the README.
  deployer: "GAS563JGZCRRXIWFUXZA33UDA5FBAUCMLFLCE74U3TTONZAEB5HPQ6UA",
  parties,
  runs: RUNS.map(parseRun),
};

const out = join(ROOT, "web/src/data.json");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(data, null, 2) + "\n");
console.log(`web/src/data.json: ${data.runs.map((r) => `${r.key} ${r.steps.length} steps`).join(", ")}`);
