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
const INVESTORS = ["inv1", "inv2", "inv3"] as const;

// ---------- formatting ----------

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const tbrl = (n: number) => `${n.toLocaleString("en-US")} TBRL`;
const xlm = (stroops: number) => `${(stroops / 1e7).toLocaleString("en-US", { maximumFractionDigits: stroops < 1e5 ? 4 : 2 })} XLM`;
const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const signed = (n: number) => (n > 0 ? `+${n.toLocaleString("en-US")}` : n < 0 ? `−${Math.abs(n).toLocaleString("en-US")}` : "0");

const PARTY: Record<string, string> = {
  pyme: "Seller",
  sacado: "Debtor",
  inv1: "Investor 1",
  inv2: "Investor 2",
  inv3: "Investor 3",
  "tbrl-issuer": "Asset issuer",
  deployer: "Third party",
};

const STATUS: Record<string, { label: string; stamp: string; tone: "open" | "good" | "bad" | "void" }> = {
  Funding: { label: "Open for funding", stamp: "Funding", tone: "open" },
  Active: { label: "Fully funded, waiting for the debtor", stamp: "Funded", tone: "open" },
  PartiallyPaid: { label: "Partly paid by the debtor", stamp: "Part paid", tone: "open" },
  Paid: { label: "Paid in full", stamp: "Paid", tone: "good" },
  Defaulted: { label: "In default after the due date", stamp: "Default", tone: "bad" },
  Repurchased: { label: "Bought back by the seller", stamp: "Repurchased", tone: "good" },
  FundingFailed: { label: "Not funded in time; investors refunded", stamp: "Not funded", tone: "void" },
};
const status = (s: string) => STATUS[s] ?? { label: s, stamp: s, tone: "open" as const };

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

function human(t: string) {
  return t
    .replace(/ \((pyme|sacado)\)/g, "")
    .replace(/\binv(\d)'s\b/g, "Investor $1's")
    .replace(/\binv(\d)\b/g, "Investor $1");
}

function stepText(s: Step) {
  return s.text
    .replace(/\(deployer\) /, "")
    .replace(/\(Stellar CLI\)/, "")
    .replace(/\binv(\d)'s\b/g, "Investor $1's")
    .replace(/\binv(\d)\b/g, "Investor $1")
    .replace(/^Investor/, "Investor")
    .trim();
}

function stepOutcome(s: Step): string {
  if (s.kind === "rejected") {
    return `<span class="outcome refused">Refused: ${esc(REASON[s.error?.name ?? ""] ?? s.error?.name ?? "rejected")}.</span>`;
  }
  const snap = s.result.match(/^status (\w+)/);
  if (snap) {
    const collected = s.result.match(/collected ([\d,]+)/)?.[1];
    return `<span class="outcome">Now ${esc(status(snap[1]).label.toLowerCase())}${collected ? `, <strong>${collected} TBRL</strong> collected` : ""}.</span>`;
  }
  if (/^\d+$/.test(s.result)) return `<span class="outcome">Listed as duplicata #${s.result}.</span>`;
  if (s.result === "done") return `<span class="outcome">Done.</span>`;
  const amount = s.result.match(/^[\d,]+ TBRL$/);
  if (amount) {
    const verb =
      s.kind === "read"
        ? "Waiting to be claimed:"
        : /buys/.test(s.text)
          ? "Paid"
          : /refund/.test(s.text)
            ? "Refunded"
            : "Received";
    return `<span class="outcome">${verb} <strong>${esc(s.result)}</strong>.</span>`;
  }
  return `<span class="outcome">${esc(s.result)}</span>`;
}

// ---------- the duplicata document ----------

interface DocView {
  id: number | null;
  status: string;
  face: number;
  price: number;
  sold: number;
  collected: number;
  reserve: number;
  reserveUsed: number;
  reserveReleased: boolean;
  withdrawn: number | boolean;
  holders: Record<string, { face: number; claimed: number; refunded?: boolean; frozen?: boolean }>;
  seller?: string;
  debtor?: string;
  dueDate?: number;
}

function reserveLine(v: DocView) {
  if (v.status === "FundingFailed" || (v.reserve === 0 && v.sold < v.face)) return "Set aside once fully funded";
  if (v.reserveUsed > 0) return `${tbrl(v.reserveUsed)} paid to investors after the default`;
  if (v.reserveReleased) return `${tbrl(v.reserve)} returned to the seller`;
  return `${tbrl(v.reserve)} locked in the contract`;
}

function sellerLine(v: DocView) {
  if (v.status === "FundingFailed") return "Nothing: the sale did not complete";
  const w = typeof v.withdrawn === "number" ? v.withdrawn : v.withdrawn ? v.price - v.reserve : 0;
  return w ? tbrl(w) : "Nothing yet";
}

function ownership(v: DocView) {
  const segs = INVESTORS.map((k, i) => {
    const h = v.holders[k];
    if (!h || h.face === 0) return "";
    const pct = (h.face / v.face) * 100;
    const paid = Math.min(100, (h.claimed / h.face) * 100);
    const flag = h.refunded ? "refunded" : h.frozen ? "frozen" : "";
    const owns = h.face.toLocaleString("en-US");
    const note = h.refunded ? "Refunded" : h.frozen ? "Frozen by the issuer" : `Received ${h.claimed.toLocaleString("en-US")}`;
    return `<div class="seg inv${i + 1} ${flag}" style="--w:${pct}%;--paid:${paid / 100}">
      <span class="seg-fill" aria-hidden="true"></span>
      <span class="seg-name">Investor ${i + 1}</span>
      <span class="seg-meta">Owns ${owns}<br />${note}</span>
    </div>`;
  }).join("");
  const unsold = v.face - INVESTORS.reduce((a, k) => a + (v.holders[k]?.face ?? 0), 0);
  const rest = unsold > 0 ? `<div class="seg unsold" style="--w:${(unsold / v.face) * 100}%"><span class="seg-name">Unsold</span><span class="seg-meta">${unsold.toLocaleString("en-US")}</span></div>` : "";
  return `<div class="strip" role="img" aria-label="Who owns this duplicata">${segs}${rest}</div>`;
}

function collectedBar(v: DocView) {
  const fromReserve = v.reserveUsed;
  const fromDebtorAndSeller = v.collected - fromReserve;
  return `<div class="bar" aria-hidden="true">
      <span class="bar-a" style="width:${(fromDebtorAndSeller / v.face) * 100}%"></span>
      <span class="bar-b" style="width:${(fromReserve / v.face) * 100}%"></span>
    </div>
    <p class="bar-caption">${tbrl(v.collected)} of ${tbrl(v.face)}${fromReserve ? `, ${tbrl(fromReserve)} of it from the reserve` : ""}</p>`;
}

function documentHtml(v: DocView, opts: { caption?: string; stampKey: string; compact?: boolean }) {
  const st = status(v.status);
  const due = v.dueDate ? new Date(v.dueDate * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "60 days after sale";
  return `<article class="doc${opts.compact ? " compact" : ""}" aria-label="Duplicata ${v.id ?? ""}, ${esc(st.label)}">
    <div class="stub" aria-hidden="true"><span>Nº ${v.id ?? "…"}</span></div>
    <div class="doc-body">
      <header class="doc-head">
        <h3>Duplicata <span class="num">Nº ${v.id ?? "…"}</span></h3>
        <p class="doc-sub">${esc(st.label)}</p>
      </header>
      <dl class="fields">
        <div><dt>Face value</dt><dd>${tbrl(v.face)}</dd></div>
        <div><dt>Sold to investors for</dt><dd>${tbrl(v.price)}</dd></div>
        <div class="static"><dt>Seller</dt><dd>${v.seller ? `<a href="${EXPLORER}/account/${v.seller}">${short(v.seller)}</a>` : "SME (pyme)"}</dd></div>
        <div class="static"><dt>Debtor</dt><dd>${v.debtor ? `<a href="${EXPLORER}/account/${v.debtor}">${short(v.debtor)}</a>` : "Buyer (sacado)"}</dd></div>
        <div class="static"><dt>Due</dt><dd>${esc(due)}</dd></div>
        <div><dt>Seller received</dt><dd>${sellerLine(v)}</dd></div>
        <div class="wide"><dt>Recourse reserve, 10%</dt><dd>${reserveLine(v)}</dd></div>
      </dl>
      <section class="doc-part">
        <h4>Owned by, in TBRL of face value</h4>
        ${ownership(v)}
      </section>
      <section class="doc-part">
        <h4>Collected for investors</h4>
        ${collectedBar(v)}
      </section>
      ${opts.caption ? `<p class="doc-foot">${opts.caption}</p>` : ""}
    </div>
    <div class="stamp tone-${st.tone}" data-key="${esc(opts.stampKey)}" aria-hidden="true">${esc(st.stamp)}</div>
  </article>`;
}

function restamp(el: Element | null) {
  if (!el) return;
  el.classList.remove("landing");
  void (el as HTMLElement).offsetWidth;
  el.classList.add("landing");
}

// ---------- page ----------

const paid = data.runs[0];
const heroId = paid.steps[0].state.id ?? 6;

function page() {
  return `
  <header class="top">
    <a class="brand" href="#top"><span class="brand-mark" aria-hidden="true"></span>Frailejón</a>
    <nav aria-label="Sections">
      <a href="#replay">Replay</a>
      <a href="#ledger">Live ledger</a>
      <a href="#verify">Verify</a>
      <a href="${REPO}">Source</a>
    </nav>
    <span class="net"><span class="dot" aria-hidden="true"></span>Stellar testnet</span>
  </header>

  <main id="top">
    <section class="hero">
      <div class="hero-copy">
        <h1>Collect once. Pay every investor their share.</h1>
        <p class="lede">Brazilian companies that sell on credit issue a <em>duplicata</em> (“my buyer owes me R$ 50,000 in 60 days”) and sell it at a discount to get cash today. More and more, one duplicata is sold to many investors at once.</p>
        <p class="lede">This Soroban contract does the part that is still manual: it collects from the buyer, splits every payment pro rata, and keeps 10% of the sale as a reserve that the seller cannot touch and anyone can apply if the buyer never pays.</p>
        <div class="actions">
          <a class="btn primary" href="#replay">Replay a duplicata</a>
          <a class="btn" href="#ledger">See the live contract</a>
        </div>
      </div>
      <div class="hero-doc" id="hero-doc">
        ${documentHtml(paid.steps.at(-1)!.state as DocView, { caption: "Reading Stellar testnet…", stampKey: "hero" })}
      </div>
    </section>

    <section class="replay" id="replay" aria-labelledby="replay-title">
      <div class="section-head">
        <h2 id="replay-title">Follow one duplicata from listing to payout</h2>
        <p>Three runs recorded on testnet with <code>npm run e2e</code>. Every transaction opens on stellar.expert. Refused steps were checked by the contract and never submitted.</p>
      </div>
      <div class="tabs" role="tablist" aria-label="Scenario">
        ${data.runs
          .map(
            (r, i) => `<button role="tab" id="tab-${r.key}" aria-controls="panel" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-run="${i}">
              <span class="tab-title">${esc(r.title)}</span>
              <span class="tab-sub">${r.steps.length} steps, duplicata #${r.steps[0].state.id}</span>
            </button>`,
          )
          .join("")}
      </div>
      <div class="panel" id="panel" role="tabpanel"></div>
    </section>

    <section class="ledger" id="ledger" aria-labelledby="ledger-title">
      <div class="section-head">
        <h2 id="ledger-title">Every listing on the contract, read live</h2>
        <p>Read in your browser with <code>@caatinga/client</code> and the TypeScript bindings Caatinga generated. No wallet; nothing is signed.</p>
      </div>
      <div id="ledger-body" aria-live="polite"><p class="muted">Reading testnet…</p></div>
    </section>

    <section class="verify" id="verify" aria-labelledby="verify-title">
      <div class="section-head">
        <h2 id="verify-title">Check it yourself</h2>
        <p>Everything above comes from these addresses. TBRL is a test asset issued by this project; it has no value.</p>
      </div>
      <dl class="ids">
        ${idRow("Contract", data.contractId, `${EXPLORER}/contract/${data.contractId}`, "Version 2, deployed with Caatinga")}
        ${idRow("Settlement asset (TBRL)", data.token!, `${EXPLORER}/contract/${data.token}`, "Stellar Asset Contract of a test BRL")}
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
            <li><strong>3.70 XLM</strong> to deploy the contract, 99.8% of it the one-time code upload.</li>
          </ul>
          <p class="muted">Measured on testnet; see <a href="${REPO}/blob/main/docs/costs.md">the cost analysis</a>.</p>
        </div>
      </div>
    </section>
  </main>

  <footer class="foot">
    <p>Frailejón, a submission to Caatinga Bounties: Payments &amp; Real-World Assets. Testnet only, no real funds.</p>
    <p>
      <a href="${REPO}#readme">README</a>
      <a href="${REPO}/blob/main/docs/compliance-and-risk.md">Compliance and risk</a>
      <a href="${REPO}/blob/main/docs/friction-log.md">Caatinga friction log</a>
    </p>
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

// ---------- replay ----------

let runIndex = 0;
let stepIndex = 0;
let timer: number | undefined;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

function actorChip(signer: string | null) {
  const name = signer ? (PARTY[signer] ?? signer) : "Contract read";
  const cls = signer ? signer.replace(/[^a-z0-9]/g, "") : "read";
  return `<span class="actor a-${cls}">${esc(name)}</span>`;
}

function renderPanel() {
  const run = data.runs[runIndex];
  const panel = document.getElementById("panel")!;
  panel.setAttribute("aria-labelledby", `tab-${run.key}`);
  panel.innerHTML = `
    <p class="run-summary">${esc(human(run.summary))}</p>
    <div class="replay-grid">
      <div class="steps-col">
        <ol class="steps">
          ${run.steps
            .map(
              (s, i) => `<li class="step k-${s.kind}" data-i="${i}">
                <button type="button" class="step-btn" aria-current="${i === stepIndex ? "step" : "false"}">
                  <span class="step-n">${s.n}</span>
                  <span class="step-main">
                    <span class="step-top">${actorChip(s.signer)}</span>
                    <span class="step-text">${esc(stepText(s))}</span>
                    ${stepOutcome(s)}
                  </span>
                </button>
                ${s.hash ? `<a class="tx" href="${EXPLORER}/tx/${s.hash}">Transaction ${s.hash.slice(0, 8)}${s.fee ? `, fee ${xlm(s.fee)}` : ""}</a>` : ""}
              </li>`,
            )
            .join("")}
        </ol>
      </div>
      <div class="doc-col">
        <div class="controls" role="group" aria-label="Replay controls">
          <button type="button" class="ctl" data-ctl="prev" aria-label="Previous step">Back</button>
          <button type="button" class="ctl play" data-ctl="play">Play</button>
          <button type="button" class="ctl" data-ctl="next" aria-label="Next step">Next</button>
          <span class="counter" aria-live="polite"></span>
        </div>
        <div class="now" aria-live="polite"></div>
        <div class="replay-doc"></div>
        <div class="money"></div>
      </div>
    </div>`;
  showStep(stepIndex, false);
}

function showStep(i: number, scroll = true) {
  const run = data.runs[runIndex];
  stepIndex = Math.max(0, Math.min(run.steps.length - 1, i));
  const s = run.steps[stepIndex];
  const panel = document.getElementById("panel")!;
  panel.querySelectorAll<HTMLElement>(".step").forEach((li, j) => {
    li.classList.toggle("current", j === stepIndex);
    li.classList.toggle("past", j < stepIndex);
    li.querySelector(".step-btn")!.setAttribute("aria-current", j === stepIndex ? "step" : "false");
  });
  const prevStamp = panel.querySelector(".replay-doc .stamp")?.textContent;
  panel.querySelector(".replay-doc")!.innerHTML = documentHtml(s.state as DocView, { stampKey: s.state.status, compact: true });
  panel.querySelector(".now")!.innerHTML = `<div class="now-card k-${s.kind}">
      <span class="step-top">${actorChip(s.signer)}</span>
      <p class="now-text">${esc(stepText(s))}</p>
      ${stepOutcome(s)}
      ${s.hash ? `<a class="now-tx" href="${EXPLORER}/tx/${s.hash}">View this transaction on stellar.expert</a>` : s.kind === "rejected" ? `<span class="now-tx muted">Checked by the contract in simulation; nothing was submitted.</span>` : s.kind === "read" ? `<span class="now-tx muted">A read of the contract state; nothing signed.</span>` : ""}
    </div>`;
  if (prevStamp !== status(s.state.status).stamp && !reduceMotion) restamp(panel.querySelector(".replay-doc .stamp"));
  panel.querySelector(".counter")!.textContent = `Step ${s.n} of ${run.steps.length}`;
  const last = stepIndex === run.steps.length - 1;
  panel.querySelector(".money")!.innerHTML = last ? moneyTable(run) : "";
  (panel.querySelector('[data-ctl="prev"]') as HTMLButtonElement).disabled = stepIndex === 0;
  (panel.querySelector('[data-ctl="next"]') as HTMLButtonElement).disabled = last;
  if (scroll) {
    const li = panel.querySelector<HTMLElement>(`.step[data-i="${stepIndex}"]`);
    const list = panel.querySelector<HTMLElement>(".steps-col");
    if (li && list && list.scrollHeight > list.clientHeight) {
      list.scrollTo({ top: li.offsetTop - list.clientHeight / 3, behavior: reduceMotion ? "auto" : "smooth" });
    }
  }
}

function moneyTable(run: Run) {
  return `<div class="money-box">
    <h3>Where the money ended up</h3>
    <table>
      <thead><tr><th scope="col">Party</th><th scope="col">Change</th></tr></thead>
      <tbody>
        ${run.balances
          .map((b) => `<tr><th scope="row">${PARTY[b.party]}</th><td class="${b.change > 0 ? "up" : b.change < 0 ? "down" : ""}">${signed(b.change)} TBRL</td></tr>`)
          .join("")}
      </tbody>
    </table>
    <p class="muted">${esc(run.expected.replace(/inv1\/inv2\/inv3/g, "Investors 1, 2 and 3"))}</p>
    <p><a href="${REPO}/blob/main/${run.file}">Full evidence for this run</a></p>
  </div>`;
}

function stop() {
  if (timer) clearInterval(timer);
  timer = undefined;
  const b = document.querySelector<HTMLButtonElement>(".ctl.play");
  if (b) b.textContent = "Play";
}

function play() {
  const run = data.runs[runIndex];
  if (stepIndex >= run.steps.length - 1) showStep(0);
  document.querySelector<HTMLButtonElement>(".ctl.play")!.textContent = "Pause";
  timer = window.setInterval(() => {
    if (stepIndex >= data.runs[runIndex].steps.length - 1) return stop();
    showStep(stepIndex + 1);
  }, 1600);
}

function selectRun(i: number, focus = false) {
  stop();
  runIndex = i;
  stepIndex = 0;
  document.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((t, j) => {
    t.setAttribute("aria-selected", String(j === i));
    t.tabIndex = j === i ? 0 : -1;
    if (j === i && focus) t.focus();
  });
  renderPanel();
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
    if (ctl === "prev") (stop(), showStep(stepIndex - 1));
    else if (ctl === "next") (stop(), showStep(stepIndex + 1));
    else if (ctl === "play") timer ? stop() : play();
    const step = t.closest<HTMLElement>(".step-btn")?.parentElement;
    if (step) (stop(), showStep(Number(step.dataset.i), false));
  });
  panel.addEventListener("keydown", (e) => {
    if ((e.target as HTMLElement).closest("a")) return;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") (e.preventDefault(), stop(), showStep(stepIndex + 1));
    if (e.key === "ArrowUp" || e.key === "ArrowLeft") (e.preventDefault(), stop(), showStep(stepIndex - 1));
  });
  renderPanel();
}

// ---------- live data ----------

const NOTES: Record<number, string> = { 0: "Manual test listing", 5: "Manual test listing" };
for (const r of data.runs) NOTES[r.steps[0].state.id!] = `Replayed above: ${r.title.toLowerCase()}`;

async function loadLive() {
  const body = document.getElementById("ledger-body")!;
  const heroDoc = document.getElementById("hero-doc")!;
  try {
    const { count, listing, holding } = await live();
    const n = await count();
    const rows: Listing[] = [];
    for (let id = 0; id < n; id++) rows.push(await listing(id));
    renderLedger(rows);

    const l = rows.find((r) => r.id === heroId) ?? rows.at(-1)!;
    const holders: DocView["holders"] = {};
    await Promise.all(
      INVESTORS.map(async (k) => {
        const h = await holding(l.id, data.parties[k as keyof typeof data.parties]);
        if (h) holders[k] = h;
      }),
    );
    const at = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
    heroDoc.innerHTML = documentHtml(
      { ...l, withdrawn: l.withdrawn, holders } as DocView,
      { caption: `Read live from Stellar testnet at ${at}. <a href="${EXPLORER}/contract/${data.contractId}">Contract ${short(data.contractId)}</a>`, stampKey: "hero" },
    );
    if (!reduceMotion) restamp(heroDoc.querySelector(".stamp"));
  } catch (err) {
    console.error(err);
    heroDoc.querySelector(".doc-foot")!.innerHTML = `Stellar testnet did not answer, so this shows the recorded final state of duplicata #${heroId}.`;
    body.innerHTML = `<div class="error"><p>Could not reach the Stellar testnet RPC (<code>soroban-testnet.stellar.org</code>). The recorded runs above still work.</p><button class="btn" type="button" id="retry">Try again</button></div>`;
    document.getElementById("retry")!.addEventListener("click", () => {
      body.innerHTML = `<p class="muted">Reading testnet…</p>`;
      loadLive();
    });
  }
}

function renderLedger(rows: Listing[]) {
  const body = document.getElementById("ledger-body")!;
  body.innerHTML = `<div class="table-wrap"><table class="ledger-table">
    <caption class="sr-only">Listings on contract ${esc(data.contractId)}</caption>
    <thead><tr>
      <th scope="col">Nº</th><th scope="col">Status</th><th scope="col" class="r">Face value</th><th scope="col" class="r">Sold</th><th scope="col" class="r">Collected</th><th scope="col" class="r">Reserve used</th><th scope="col">Note</th>
    </tr></thead>
    <tbody>
      ${rows
        .map((r) => {
          const st = status(r.status);
          return `<tr>
            <th scope="row">${r.id}</th>
            <td><span class="pill tone-${st.tone}">${esc(st.stamp)}</span></td>
            <td class="r">${r.face.toLocaleString("en-US")}</td>
            <td class="r">${r.sold.toLocaleString("en-US")}</td>
            <td class="r">${r.collected.toLocaleString("en-US")}</td>
            <td class="r">${r.reserveUsed ? r.reserveUsed.toLocaleString("en-US") : "–"}</td>
            <td class="muted">${esc(NOTES[r.id] ?? "Earlier run of the same scripts")}</td>
          </tr>`;
        })
        .join("")}
    </tbody>
  </table></div>
  <p class="muted small">Amounts in TBRL. ${rows.length} listings, read at ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.</p>`;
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
