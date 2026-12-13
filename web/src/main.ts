import "@fontsource/alfa-slab-one";
import "@fontsource-variable/archivo/wdth.css";
import "./style.css";
import data from "./data.json";
import type { Listing } from "./live";

// The Stellar SDK is large; load it after the page is on screen.
const live = () => import("./live");

type Run = (typeof data.runs)[number];
type Step = Run["steps"][number];
type State = Step["state"];

const REPO = "https://github.com/CoKeFish/frailejon-payments";
const EXPLORER = "https://stellar.expert/explorer/testnet";
const ISSUES = "https://github.com/Dione-b/caatinga/issues";
const WALLETS = ["pyme", "sacado", "inv1", "inv2", "inv3"] as const;
const INVESTORS = ["inv1", "inv2", "inv3"] as const;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- words ----------

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const signed = (n: number) => (Math.round(n) > 0 ? `+${fmt(n)}` : Math.round(n) < 0 ? `−${fmt(-n)}` : "0");
const xlm = (stroops: number) => `${(stroops / 1e7).toLocaleString("en-US", { maximumFractionDigits: stroops < 1e5 ? 4 : 2 })} XLM`;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

const PARTY: Record<string, string> = {
  // The market's own words; the page glosses them once in the hero and on the stage.
  pyme: "Cedente",
  sacado: "Sacado",
  inv1: "Investor 1",
  inv2: "Investor 2",
  inv3: "Investor 3",
  "tbrl-issuer": "Asset issuer",
  deployer: "Anyone",
};

const STATUS: Record<string, { label: string; word: string; tone: "open" | "good" | "bad" | "void" }> = {
  Funding: { label: "open for funding", word: "Funding", tone: "open" },
  Active: { label: "fully funded, waiting for the debtor", word: "Funded", tone: "open" },
  PartiallyPaid: { label: "partly paid by the debtor", word: "Part paid", tone: "open" },
  Paid: { label: "paid in full", word: "Paid", tone: "good" },
  Defaulted: { label: "in default after the due date", word: "Default", tone: "bad" },
  Repurchased: { label: "bought back by the seller", word: "Bought back", tone: "good" },
  FundingFailed: { label: "not funded in time; investors refunded", word: "Not funded", tone: "void" },
};
const status = (s: string) => STATUS[s] ?? { label: s, word: s, tone: "open" as const };

// Contract errors, in the words of the person who hit them.
const REASON: Record<string, string> = {
  AlreadyListed: "this registered duplicata is already listed",
  ExceedsRemaining: "that is more than what is left",
  BalanceDeauthorizedError: "the asset issuer froze this investor's TBRL, so the transfer cannot land",
  NotOverdue: "the due date has not passed yet",
  NoReserve: "the reserve was already used for investors",
  FundingStillOpen: "funding is still open",
  FundingClosed: "the funding deadline has passed",
  WrongStatus: "the duplicata was never fully funded",
  NothingToClaim: "this investor was already refunded",
};

const human = (t: string) =>
  t
    .replace(/ \((pyme|sacado)\)/g, "")
    .replace(/\(deployer\) /, "")
    .replace(/ ?\(Stellar CLI\)/, "")
    .replace(/\binv(\d)'s\b/g, "Investor $1's")
    .replace(/\binv(\d)\b/g, "Investor $1")
    .replace(/\bA seller\b/g, "A cedente")
    .replace(/\bSeller\b/g, "Cedente")
    .replace(/\bseller\b/g, "cedente")
    .replace(/\bDebtor\b/g, "Sacado")
    .replace(/\bdebtor\b/g, "sacado")
    .trim();

function outcome(s: Step): string {
  if (s.kind === "rejected") return `Refused: ${REASON[s.error?.name ?? ""] ?? s.error?.name ?? "rejected"}.`;
  const snap = s.result.match(/^status (\w+)/);
  if (snap) {
    const collected = s.result.match(/collected ([\d,]+)/)?.[1];
    return `Now ${status(snap[1]).label}${collected && collected !== "0" ? `, ${collected} TBRL collected` : ""}.`;
  }
  if (/^\d+$/.test(s.result)) return `Listed as duplicata Nº ${s.result}.`;
  if (s.result === "done") return "Done.";
  if (/^[\d,]+ TBRL$/.test(s.result)) {
    const verb = s.kind === "read" ? "Waiting to be claimed:" : /buys/.test(s.text) ? "Paid" : /refund/.test(s.text) ? "Refunded" : "Received";
    return `${verb} ${s.result}.`;
  }
  return s.result;
}

const actor = (signer: string | null) =>
  `<span class="actor c-${signer ? signer.replace(/[^a-z0-9]/g, "") : "read"}">${esc(signer ? (PARTY[signer] ?? signer) : "Contract read")}</span>`;

// ---------- artwork: a frailejón and a mandacaru under the sertão sun ----------

function art() {
  const rays = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2;
    const p = (r: number, da: number) => `${(262 + Math.cos(a + da) * r).toFixed(1)},${(86 + Math.sin(a + da) * r).toFixed(1)}`;
    return `<polygon points="${p(52, -0.13)} ${p(84, 0)} ${p(52, 0.13)}"/>`;
  }).join("");
  const fan = (shape: string) => Array.from({ length: 13 }, (_, i) => shape.replace("DEG", String(-96 + i * 16))).join("");
  const leaves = fan(`<ellipse cx="108" cy="150" rx="9.5" ry="54" transform="rotate(DEG 108 200)"/>`);
  const veins = fan(`<line x1="108" y1="118" x2="108" y2="184" transform="rotate(DEG 108 200)"/>`);
  const bark = Array.from({ length: 7 }, (_, i) => `<line x1="96" y1="${214 + i * 12}" x2="120" y2="${210 + i * 12}"/>`).join("");
  return `<svg class="art" viewBox="0 0 420 330" role="img" aria-label="Woodcut of a frailejón and a mandacaru cactus under the sun">
    <g filter="url(#ink)">
      <g class="ink"><circle cx="262" cy="86" r="42"/>${rays}</g>
      <circle class="carve-fill" cx="262" cy="86" r="24"/><circle class="ink" cx="262" cy="86" r="12"/>
      <g class="ink">
        <rect x="92" y="200" width="32" height="104"/>
        ${leaves}
        <rect x="330" y="150" width="32" height="154" rx="16"/>
        <rect x="292" y="214" width="46" height="24"/><rect x="292" y="176" width="26" height="62" rx="13"/>
        <rect x="356" y="196" width="46" height="24"/><rect x="378" y="146" width="26" height="74" rx="13"/>
      </g>
      <g class="carve">${veins}${bark}
        <line x1="346" y1="166" x2="346" y2="296" stroke-dasharray="14 7"/>
        <line x1="305" y1="188" x2="305" y2="226" stroke-dasharray="10 6"/>
        <line x1="391" y1="158" x2="391" y2="208" stroke-dasharray="10 6"/>
      </g>
      <g class="stalk"><path d="M108 196 L84 112"/><path d="M108 196 L110 96"/><path d="M108 196 L138 114"/></g>
      ${[
        [84, 108],
        [110, 92],
        [138, 110],
      ]
        .map(
          ([cx, cy]) =>
            `<g class="petals">${Array.from({ length: 9 }, (_, i) => {
              const a = (i / 9) * Math.PI * 2;
              return `<line x1="${cx}" y1="${cy}" x2="${(cx + Math.cos(a) * 15).toFixed(1)}" y2="${(cy + Math.sin(a) * 15).toFixed(1)}"/>`;
            }).join("")}</g><circle class="flower" cx="${cx}" cy="${cy}" r="5"/>`,
        )
        .join("")}
      <g class="stalk"><path d="M8 304 Q 110 294 210 304 T 412 304"/><path d="M150 46 q11 -11 22 0 q11 -11 22 0"/><path d="M40 70 q9 -9 18 0 q9 -9 18 0"/></g>
      <g class="hatch"><path d="M30 316h34M96 320h44M176 316h30M236 320h52M318 316h36M378 320h26"/></g>
    </g>
  </svg>`;
}

// ---------- page ----------

function page() {
  return `
  <header class="top">
    <div class="wrap top-in">
      <a class="brand" href="#top">Frailejón</a>
      <nav aria-label="Sections">
        <a href="#replay">Watch the money</a>
        <a href="#ledger">Live contract</a>
        <a href="#caatinga">Caatinga</a>
        <a href="#verify">Check it yourself</a>
        <a href="${REPO}">Source code</a>
      </nav>
      <span class="net">Stellar testnet</span>
    </div>
  </header>

  <main id="top">
    <section class="hero">
      <div class="wrap hero-in">
        <div class="hero-copy">
          <h1>Collect once. Pay every investor their share.</h1>
          <p class="lede">A <b>duplicata</b>, Brazil's trade receivable, is now often funded by several investors at once, through a FIDC or an investment platform. The hard part comes after the sale: collecting from the <b>sacado</b> (the debtor), splitting every payment, and enforcing recourse against the <b>cedente</b> (the seller).</p>
          <p class="lede">This Soroban contract does that servicing. It settles in a BRL test asset through its SAC, splits every payment pro rata with pull-based claims, and locks 10% of the sale as a recourse reserve that anyone can apply after a default, without the cedente's signature. Deployed and operated with Caatinga.</p>
          <div class="actions">
            <a class="btn primary" href="#replay">Watch the money move</a>
            <a class="btn" href="#ledger">See the live contract</a>
          </div>
          <p class="live-line" id="live-line" aria-live="polite">Reading the contract on Stellar testnet…</p>
        </div>
        ${art()}
      </div>
    </section>

    <section class="replay" id="replay" aria-labelledby="replay-title">
      <div class="wrap">
        <div class="section-head">
          <h2 id="replay-title">Follow the money, step by step</h2>
          <p>Three runs recorded on testnet with <code>npm run e2e</code>. Press play, or step through. Every transfer is a real transaction you can open on stellar.expert, and each step shows the <code>ctg</code> call behind it. Refused steps failed in simulation and were never submitted.</p>
        </div>
        <div class="tabs" role="tablist" aria-label="Scenario">
          ${data.runs
            .map(
              (r, i) => `<button role="tab" id="tab-${r.key}" aria-controls="panel" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">
                <span class="tab-title">${esc(r.title)}</span>
                <span class="tab-sub">${r.steps.length} steps on duplicata Nº ${r.steps[0].state.id}</span>
              </button>`,
            )
            .join("")}
        </div>
        <div class="panel" id="panel" role="tabpanel"></div>
      </div>
    </section>

    <section class="ledger" id="ledger" aria-labelledby="ledger-title">
      <div class="wrap">
        <div class="section-head">
          <h2 id="ledger-title">Every duplicata on the contract, read live</h2>
          <p>Read in your browser with <code>@caatinga/client</code> and the TypeScript bindings Caatinga generated. No wallet; nothing is signed.</p>
        </div>
        <div id="ledger-body" aria-live="polite"><p>Reading testnet…</p></div>
      </div>
    </section>

    <section class="caatinga" id="caatinga" aria-labelledby="caatinga-title">
      <div class="wrap">
        <div class="section-head">
          <h2 id="caatinga-title">What Caatinga did here, and what we sent back</h2>
          <p>Deployed and operated with <code>@caatinga/cli</code> 3.14.1 on testnet. The <a href="${REPO}#bounty-requirements--where-they-are-met">README maps every bounty rule</a> to a file, a command or a transaction.</p>
        </div>
        <div class="two">
          <div>
            <h3>What we used</h3>
            <ul class="facts">
              <li><code>caatinga.artifacts.json</code> is the only source of contract IDs. The scripts, this page and the README all read it; no ID is copied by hand.</li>
              <li><code>deployArgs</code> passes the asset's SAC to the constructor.</li>
              <li><code>ctg deploy --upgrade</code> shipped v2 as a new instance. v1 stays in <code>history[]</code> with its WASM hash; the contract has no admin key.</li>
              <li><code>ctg smoke</code>, <code>ctg status --strict</code> and <code>ctg inspect</code> check the deploy after every change.</li>
              <li><code>ctg invoke</code> and <code>ctg read</code> make every contract call in the e2e runs, signed by Stellar CLI identities kept outside the repo.</li>
              <li><code>ctg generate</code> and <code>@caatinga/client</code> let this page and <code>npm run verify</code> read the contract with no wallet.</li>
            </ul>
          </div>
          <div>
            <h3>What we sent back</h3>
            <ul class="facts">
              <li>A <a href="${REPO}/blob/main/docs/friction-log.md">friction log with 20 entries</a>: what we ran, what happened, what we expected and how we got around it, with raw output where we saved it.</li>
              <li>Four new issues: <a href="${ISSUES}/385">#385</a> <code>ctg invoke</code> prints no transaction hash, <a href="${ISSUES}/386">#386</a> no way to declare an external contract such as an asset's SAC, <a href="${ISSUES}/387">#387</a> no way to retire a contract, <a href="${ISSUES}/388">#388</a> <code>--source</code> is not the only signer.</li>
              <li>Two open issues confirmed with our own evidence: <a href="${ISSUES}/356">#356</a> amounts and hashes resolved as identity aliases, <a href="${ISSUES}/358">#358</a> <code>ctg estimate deploy</code> leaves out the WASM upload.</li>
              <li>Where we had to leave Caatinga: balance reads, minting and the trustline freeze on the asset's SAC go through the Stellar CLI, because of #386.</li>
            </ul>
          </div>
        </div>
      </div>
    </section>

    <section class="verify" id="verify" aria-labelledby="verify-title">
      <div class="wrap">
        <div class="section-head">
          <h2 id="verify-title">Check it yourself</h2>
          <p>Everything above comes from these addresses. TBRL is a test asset issued by this project; it has no value.</p>
        </div>
        <dl class="ids">
          ${idRow("Contract", data.contractId, `${EXPLORER}/contract/${data.contractId}`, "Version 2, deployed with Caatinga")}
          ${idRow("Settlement asset, TBRL", data.token!, `${EXPLORER}/contract/${data.token}`, "Stellar Asset Contract of a test BRL")}
          ${idRow("Deployer", data.deployer, `${EXPLORER}/account/${data.deployer}`, "Testnet account")}
          ${data.previous.map((p) => idRow("Previous version", p.contractId, `${EXPLORER}/contract/${p.contractId}`, "Kept in Caatinga's deploy history")).join("")}
        </dl>
        <div class="verify-grid">
          <div>
            <h3>From a terminal, no keys needed</h3>
            <pre><code>git clone ${REPO}
cd frailejon-payments
npm install
npm run verify   # every listing, read live
npm run status   # ctg status --strict</code></pre>
          </div>
          <div>
            <h3>What it costs on Stellar</h3>
            <ul class="costs">
              <li><strong>0.71 XLM</strong> in network fees to service one duplicata end to end, for all five parties.</li>
              <li><strong>3.70 XLM</strong> to deploy the contract, 99.8% of it the one-time WASM upload.</li>
              <li><strong>0.007 XLM</strong> is what <code>ctg estimate deploy</code> reports (68,711 stroops): it covers the instantiate transaction only.</li>
            </ul>
            <p>Measured on testnet. See <a href="${REPO}/blob/main/docs/costs.md">the cost analysis</a>.</p>
          </div>
        </div>
      </div>
    </section>
  </main>

  <footer class="foot">
    <div class="wrap foot-in">
      <p>Frailejón, a submission to Caatinga Bounties: Payments &amp; Real-World Assets. Testnet only, no real funds.</p>
      <p>
        <a href="${REPO}#readme">README</a>
        <a href="${REPO}/blob/main/docs/compliance-and-risk.md">Compliance and risk</a>
        <a href="${REPO}/blob/main/docs/friction-log.md">Caatinga friction log</a>
      </p>
    </div>
  </footer>`;
}

function idRow(label: string, value: string, href: string, note: string) {
  return `<div class="id-row">
    <dt>${esc(label)}</dt>
    <dd>
      <a class="id" href="${href}">${esc(value)}</a>
      <span class="id-note">${esc(note)}</span>
      <button class="copy" type="button" data-copy="${esc(value)}">Copy</button>
    </dd>
  </div>`;
}

// ---------- the stage ----------

function walletNode(k: string, sub: string) {
  return `<div class="node c-${k}" data-node="${k}">
    <span class="node-role">${PARTY[k]}</span>
    <span class="node-sub">${sub}</span>
    <strong class="node-num" data-v="0">0</strong>
    <span class="node-line"></span>
  </div>`;
}

function panelHtml(run: Run) {
  return `
    <div class="stage" id="stage">
      <svg class="wires" aria-hidden="true"></svg>
      <div class="col col-left">
        ${walletNode("pyme", "Seller: the company that sold its duplicata")}
        ${walletNode("sacado", "Debtor: the buyer that owes the 50,000")}
      </div>
      <div class="vault" data-node="contract">
        <div class="vault-top">
          <span class="vault-name">The contract, duplicata Nº <span class="v-id"></span></span>
          <strong class="vault-status"></strong>
        </div>
        <div class="vault-part">
          <span class="vault-label">Who owns its 50,000 TBRL</span>
          <div class="own-strip">
            ${INVESTORS.map((k, i) => `<span class="own c-${k}" data-own="${k}">${i + 1}</span>`).join("")}
            <span class="own unsold" data-own="unsold">unsold</span>
          </div>
        </div>
        <div class="vault-part">
          <span class="vault-label">Collected for investors: <b class="v-collected"></b></span>
          <div class="meter"><span class="meter-a"></span><span class="meter-b"></span></div>
        </div>
        <dl class="pockets">
          <div class="pocket" data-pocket="sale"><dt>Investors' payment, held for the cedente</dt><dd data-v="0">0</dd></div>
          <div class="pocket" data-pocket="reserve"><dt>Reserve the cedente cannot touch</dt><dd data-v="0">0</dd></div>
          <div class="pocket" data-pocket="forInvestors"><dt>Collected, waiting to be claimed</dt><dd data-v="0">0</dd></div>
        </dl>
      </div>
      <div class="col col-right">
        <div class="issuer" data-node="issuer">Asset issuer <span>can freeze a trustline</span></div>
        ${INVESTORS.map((k) => walletNode(k, "")).join("")}
      </div>
    </div>
    <p class="legend">Big numbers are each wallet's change in TBRL since the run began.</p>

    <div class="deck">
      <div class="caption" aria-live="polite"></div>
      <div class="transport" role="group" aria-label="Replay controls">
        <button type="button" class="ctl" data-ctl="prev">Back</button>
        <button type="button" class="ctl play" data-ctl="play">Play</button>
        <button type="button" class="ctl" data-ctl="next">Next</button>
        <div class="dots" role="group" aria-label="Steps">
          ${run.steps.map((s, i) => `<button type="button" class="dot k-${s.kind}" data-i="${i}" aria-label="Step ${s.n}: ${esc(human(s.text))}">${s.n}</button>`).join("")}
        </div>
      </div>
    </div>

    <p class="run-summary"><b>What this run shows.</b> ${esc(human(run.summary))}</p>
    <details class="log">
      <summary>All ${run.steps.length} steps with their transactions</summary>
      <div class="table-wrap"><table class="log-table">
        <thead><tr><th scope="col">Step</th><th scope="col">Who</th><th scope="col">What happened</th><th scope="col">Transaction</th><th scope="col" class="r">Fee</th></tr></thead>
        <tbody>
          ${run.steps
            .map(
              (s, i) => `<tr data-i="${i}" class="k-${s.kind}">
                <th scope="row"><button type="button" class="row-go" data-i="${i}" aria-label="Show step ${s.n}">${s.n}</button></th>
                <td>${actor(s.signer)}</td>
                <td><b>${esc(human(s.text))}</b><br /><span class="${s.kind === "rejected" ? "refused" : ""}">${esc(outcome(s))}</span><br /><code>${esc(s.via ?? "")}</code></td>
                <td>${s.hash ? `<a href="${EXPLORER}/tx/${s.hash}">${s.hash.slice(0, 10)}…</a>` : s.kind === "rejected" ? "Not submitted" : "Read only"}</td>
                <td class="r">${s.fee ? xlm(s.fee) : ""}</td>
              </tr>`,
            )
            .join("")}
        </tbody>
      </table></div>
      <p><a href="${REPO}/blob/main/${run.file}">Raw evidence for this run</a></p>
    </details>`;
}

let runIndex = 0;
let stepIndex = 0;
let seq = 0;
let timer: number | undefined;
let wiresObserver: ResizeObserver | undefined;
const $ = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const nodeEl = (k: string) => $(`#stage [data-node="${k}"]`);

function setNum(el: HTMLElement, to: number, format: (n: number) => string, instant: boolean) {
  const from = Number(el.dataset.v ?? 0);
  el.dataset.v = String(to);
  const stamp = String(performance.now());
  el.dataset.t = stamp;
  if (instant || reduceMotion || from === to) return void (el.textContent = format(to));
  const t0 = performance.now();
  const tick = (now: number) => {
    if (el.dataset.t !== stamp) return;
    const p = Math.min(1, (now - t0) / 520);
    el.textContent = format(from + (to - from) * (1 - Math.pow(1 - p, 4)));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function paint(st: State, instant = false) {
  for (const k of WALLETS) {
    const d = (st.delta as Record<string, number>)[k];
    const num = nodeEl(k).querySelector<HTMLElement>(".node-num")!;
    setNum(num, d, signed, instant);
    num.classList.toggle("up", d > 0);
    num.classList.toggle("down", d < 0);
  }
  const withdrawn = Number(st.withdrawn) || 0;
  nodeEl("pyme").querySelector(".node-line")!.textContent =
    st.status === "FundingFailed"
      ? "The sale did not complete"
      : st.status === "Repurchased"
        ? "Bought the duplicata back from investors"
        : st.reserveReleased
          ? "Sale money in, and the reserve came back"
          : withdrawn
            ? `Got ${fmt(withdrawn)} now; ${fmt(st.reserve)} stays in reserve`
            : "Waiting for investors to fund it";
  nodeEl("sacado").querySelector(".node-line")!.textContent =
    st.status === "Defaulted" || st.status === "Repurchased"
      ? `Paid ${fmt(st.paidByDebtor)}, then stopped`
      : st.paidByDebtor
        ? `Paid ${fmt(st.paidByDebtor)} of ${fmt(st.face)}`
        : `Owes ${fmt(st.face)} at the due date`;
  INVESTORS.forEach((k) => {
    const h = st.holders[k];
    const el = nodeEl(k);
    el.classList.toggle("frozen", h.frozen);
    el.classList.toggle("idle", h.face === 0);
    el.querySelector(".node-sub")!.textContent = h.face ? `Owns ${fmt(h.face)} of it, ${Math.round((h.face / st.face) * 100)}%` : "Has not bought in";
    el.querySelector(".node-line")!.textContent = h.frozen ? "Frozen by the asset issuer" : h.refunded ? "Refunded in full" : h.face ? `Received ${fmt(h.claimed)} so far` : "";
    const own = $(`#stage [data-own="${k}"]`);
    own.style.flexGrow = String(h.face);
    own.hidden = h.face === 0;
  });
  const unsold = st.face - st.sold;
  const u = $(`#stage [data-own="unsold"]`);
  u.style.flexGrow = String(unsold);
  u.hidden = unsold === 0;

  const s = status(st.status);
  $("#stage .v-id").textContent = String(st.id ?? "");
  const vs = $("#stage .vault-status");
  vs.textContent = s.word;
  vs.className = `vault-status tone-${s.tone}`;
  $("#stage .v-collected").textContent = `${fmt(st.collected)} of ${fmt(st.face)}${st.reserveUsed ? `, ${fmt(st.reserveUsed)} of it from the reserve` : ""}`;
  const a = (st.collected - st.reserveUsed) / st.face;
  $("#stage .meter-a").style.transform = `scaleX(${a})`;
  const mb = $("#stage .meter-b");
  mb.style.left = `${a * 100}%`;
  mb.style.transform = `scaleX(${st.reserveUsed / st.face})`;
  for (const [key, v] of Object.entries(st.pockets)) {
    const row = document.querySelector<HTMLElement>(`#stage [data-pocket="${key}"]`);
    if (!row) continue;
    row.classList.toggle("empty", v === 0);
    setNum(row.querySelector<HTMLElement>("dd")!, v as number, fmt, instant);
  }
}

function center(k: string) {
  const s = $("#stage").getBoundingClientRect();
  const r = nodeEl(k).getBoundingClientRect();
  return { x: r.left - s.left + r.width / 2, y: r.top - s.top + r.height / 2 };
}

function drawWires() {
  const stage = document.getElementById("stage");
  if (!stage) return;
  const r = stage.getBoundingClientRect();
  const svg = stage.querySelector("svg")!;
  svg.setAttribute("viewBox", `0 0 ${r.width} ${r.height}`);
  const c = center("contract");
  svg.innerHTML = WALLETS.map((k) => {
    const p = center(k);
    return `<line x1="${p.x}" y1="${p.y}" x2="${c.x}" y2="${c.y}"/>`;
  }).join("");
}

function clearTokens() {
  document.querySelectorAll(".token").forEach((t) => {
    t.getAnimations().forEach((a) => a.cancel());
    t.remove();
  });
}

function fly(step: Step): Promise<void> {
  const m = step.move;
  if (!m || reduceMotion) return Promise.resolve();
  const a = center(m.from);
  const b = center(m.to);
  const el = document.createElement("div");
  el.className = `token c-${m.from}${m.blocked ? " blocked" : ""}`;
  el.textContent = m.amount ? `${fmt(m.amount)} TBRL` : m.label;
  $("#stage").appendChild(el);
  const at = (t: number, extra = "") => `translate(calc(${a.x + (b.x - a.x) * t}px - 50%), calc(${a.y + (b.y - a.y) * t}px - 50%)) ${extra}`;
  const frames: Keyframe[] = m.blocked
    ? [
        { transform: at(0, "scale(0.7)"), opacity: 0 },
        { transform: at(0), opacity: 1, offset: 0.12 },
        { transform: at(0.5), offset: 0.45 },
        { transform: at(0.47, "rotate(-5deg)"), offset: 0.55 },
        { transform: at(0.5, "rotate(5deg)"), offset: 0.65 },
        { transform: at(0.47), opacity: 1, offset: 0.75 },
        { transform: at(0, "scale(0.7)"), opacity: 0 },
      ]
    : [
        { transform: at(0, "scale(0.7)"), opacity: 0 },
        { transform: at(0), opacity: 1, offset: 0.15 },
        { transform: at(1), opacity: 1, offset: 0.85 },
        { transform: at(1, "scale(0.7)"), opacity: 0 },
      ];
  const anim = el.animate(frames, { duration: m.blocked ? 1300 : 1000, easing: "cubic-bezier(0.45, 0, 0.2, 1)" });
  return anim.finished.then(
    () => el.remove(),
    () => el.remove(),
  );
}

async function showStep(i: number, animate = true) {
  const run = data.runs[runIndex];
  stepIndex = Math.max(0, Math.min(run.steps.length - 1, i));
  const s = run.steps[stepIndex];
  const my = ++seq;
  const last = stepIndex === run.steps.length - 1;
  clearTokens();

  const cap = $(".caption");
  cap.className = `caption k-${s.kind}`;
  cap.innerHTML = `
    <div class="cap-who">${actor(s.signer)}<span class="cap-n">Step ${s.n} of ${run.steps.length}</span></div>
    <p class="cap-text">${esc(human(s.text))}</p>
    <p class="cap-out">${esc(outcome(s))}</p>
    <p class="cap-tx">${
      s.kind === "rejected"
        ? `<span><code>${esc(s.via ?? "")}</code> failed in simulation with <code>Error(Contract, #${s.error?.code}) ${esc(s.error?.name ?? "")}</code>. Nothing was submitted.</span>`
        : s.hash
          ? `<span>${s.external ? "Sent with the Stellar CLI, outside Caatinga:" : "Sent with"} <code>${esc(s.via ?? "")}</code></span><a href="${EXPLORER}/tx/${s.hash}">Open the transaction on stellar.expert</a>${s.fee ? `<span>Fee ${xlm(s.fee)}</span>` : ""}`
          : `<span><code>${esc(s.via ?? "")}</code>: a simulated read, nothing signed.</span>`
    }</p>
    ${last ? `<p class="cap-end">${esc(human(run.expected.replace(/inv1\/inv2\/inv3/g, "Investors 1, 2 and 3")))}</p>` : ""}`;
  document.querySelectorAll<HTMLElement>(".dot").forEach((d, j) => {
    d.classList.toggle("current", j === stepIndex);
    d.classList.toggle("past", j < stepIndex);
    d.setAttribute("aria-current", j === stepIndex ? "step" : "false");
  });
  document.querySelectorAll<HTMLElement>(".log-table tbody tr").forEach((tr, j) => tr.classList.toggle("current", j === stepIndex));
  $<HTMLButtonElement>('[data-ctl="prev"]').disabled = stepIndex === 0;
  $<HTMLButtonElement>('[data-ctl="next"]').disabled = last;
  document.querySelectorAll("#stage [data-node]").forEach((n) => n.classList.remove("active"));
  if (s.move) for (const k of [s.move.from, s.move.to]) nodeEl(k)?.classList.add("active");

  if (animate && s.move && !reduceMotion) {
    paint(run.steps[Math.max(0, stepIndex - 1)].state, true);
    await fly(s);
    if (my !== seq) return;
  }
  paint(s.state, !animate);
}

function stop() {
  if (timer) clearTimeout(timer);
  timer = undefined;
  const b = document.querySelector<HTMLButtonElement>(".ctl.play");
  if (b) b.textContent = "Play";
}

function play() {
  const run = data.runs[runIndex];
  if (stepIndex >= run.steps.length - 1) showStep(0, false);
  $(".ctl.play").textContent = "Pause";
  const next = () => {
    if (stepIndex >= data.runs[runIndex].steps.length - 1) return stop();
    showStep(stepIndex + 1);
    timer = window.setTimeout(next, 2300);
  };
  timer = window.setTimeout(next, 500);
}

function selectRun(i: number, focus = false) {
  stop();
  seq++;
  runIndex = i;
  stepIndex = 0;
  document.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((t, j) => {
    t.setAttribute("aria-selected", String(j === i));
    t.tabIndex = j === i ? 0 : -1;
    if (j === i && focus) t.focus();
  });
  const panel = document.getElementById("panel")!;
  panel.setAttribute("aria-labelledby", `tab-${data.runs[i].key}`);
  panel.innerHTML = panelHtml(data.runs[i]);
  drawWires();
  wiresObserver?.disconnect();
  wiresObserver = new ResizeObserver(drawWires);
  wiresObserver.observe(document.getElementById("stage")!);
  showStep(0, false);
}

function wireReplay() {
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => selectRun(i));
    t.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        selectRun((i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length, true);
      }
    });
  });
  const panel = document.getElementById("panel")!;
  panel.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const ctl = t.closest<HTMLElement>("[data-ctl]")?.dataset.ctl;
    if (ctl === "prev") (stop(), showStep(stepIndex - 1, false));
    else if (ctl === "next") (stop(), showStep(stepIndex + 1));
    else if (ctl === "play") timer ? stop() : play();
    const go = t.closest<HTMLElement>(".dot, .row-go");
    if (go) (stop(), showStep(Number(go.dataset.i)));
  });
  panel.addEventListener("keydown", (e) => {
    if ((e.target as HTMLElement).closest("a, summary")) return;
    if (e.key === "ArrowRight") (e.preventDefault(), stop(), showStep(stepIndex + 1));
    if (e.key === "ArrowLeft") (e.preventDefault(), stop(), showStep(stepIndex - 1, false));
  });
  selectRun(0);
}

// ---------- live data ----------

const NOTES: Record<number, string> = { 0: "Manual test listing", 5: "Manual test listing" };
for (const r of data.runs) NOTES[r.steps[0].state.id!] = `Replayed above: ${r.title.toLowerCase()}`;

async function loadLive() {
  const body = document.getElementById("ledger-body")!;
  const line = document.getElementById("live-line")!;
  try {
    const { count, listing } = await live();
    const n = await count();
    const rows: Listing[] = [];
    for (let id = 0; id < n; id++) rows.push(await listing(id));
    const tally = (s: string) => rows.filter((r) => r.status === s).length;
    const at = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    line.innerHTML = `<b>Live on Stellar testnet at ${at}:</b> ${n} duplicatas on <a href="${EXPLORER}/contract/${data.contractId}">contract ${short(data.contractId)}</a>. ${tally("Paid")} paid in full, ${tally("Repurchased")} bought back after a default, ${tally("FundingFailed")} refunded.`;
    body.innerHTML = `<div class="table-wrap"><table class="ledger-table">
      <caption class="sr-only">Listings on contract ${esc(data.contractId)}</caption>
      <thead><tr><th scope="col">Nº</th><th scope="col">Status</th><th scope="col" class="r">Face value</th><th scope="col" class="r">Sold</th><th scope="col" class="r">Collected</th><th scope="col" class="r">Reserve used</th><th scope="col">Note</th></tr></thead>
      <tbody>
        ${rows
          .map((r) => {
            const st = status(r.status);
            return `<tr>
              <th scope="row">${r.id}</th>
              <td><span class="pill tone-${st.tone}">${esc(st.word)}</span></td>
              <td class="r">${fmt(r.face)}</td><td class="r">${fmt(r.sold)}</td><td class="r">${fmt(r.collected)}</td>
              <td class="r">${r.reserveUsed ? fmt(r.reserveUsed) : "–"}</td>
              <td>${esc(NOTES[r.id] ?? "Earlier run of the same scripts")}</td>
            </tr>`;
          })
          .join("")}
      </tbody>
    </table></div>
    <p class="small">Amounts in TBRL. ${rows.length} listings, read at ${at}.</p>`;
  } catch (err) {
    console.error(err);
    line.textContent = "Stellar testnet did not answer just now. The recorded runs below still work.";
    body.innerHTML = `<div class="error"><p>Could not reach the Stellar testnet RPC (<code>soroban-testnet.stellar.org</code>). The recorded runs above still work.</p><button class="btn" type="button" id="retry">Try again</button></div>`;
    document.getElementById("retry")!.addEventListener("click", () => {
      body.innerHTML = `<p>Reading testnet…</p>`;
      loadLive();
    });
  }
}

// ---------- boot ----------

document.getElementById("app")!.innerHTML = page();
wireReplay();
document.addEventListener("click", async (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-copy]");
  if (!b) return;
  await navigator.clipboard.writeText(b.dataset.copy!);
  b.textContent = "Copied";
  setTimeout(() => (b.textContent = "Copy"), 1500);
});
loadLive();
