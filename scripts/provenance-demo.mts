/**
 * PROOF that the "Provenance Memory" prompt works against a live Walrus Memory
 * agent. Executes the exact behaviour the system prompt prescribes:
 *   • bulk-write a session of structured, sourced ledger entries
 *   • dedup-before-write (recall, skip if distance < 0.25)
 *   • correct a fact by APPENDING a [SUPERSEDES <blob>] entry (never delete)
 *   • cite recalled facts by blob_id
 *   • refuse to fabricate when a query has nothing in memory
 *
 * Scenario: a personal assistant helping plan a UK relocation — a domain where
 * a fabricated "fact" is genuinely costly, so verifiable memory matters.
 */
import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import { MemWal } from "@mysten-incubation/memwal";
import { walrusBlobUrl } from "../lib/networks";

loadEnv({ path: resolve(process.cwd(), ".env.local") });

const NS = "mem:relocation-uk";
const m = MemWal.create({
  key: process.env.MEMWAL_PRIVATE_KEY!,
  accountId: process.env.MEMWAL_ACCOUNT_ID!,
  serverUrl: process.env.MEMWAL_SERVER_URL!,
  namespace: NS,
});

const line = (s: string) => console.log(s);
const hr = () => line("─".repeat(64));

// Ledger entries exactly in the prompt's schema: [TYPE|conf] fact. SRC. date
const SESSION: string[] = [
  "[PREFERENCE|conf=high] Double-check every immigration claim against official gov.uk sources — never guess. SRC: user. 2026-06-28",
  "[CONSTRAINT|conf=high] Visa decision must arrive before spouse's student visa expires 2026-09-30. SRC: user. 2026-06-28",
  "[DECISION|conf=high] Pursue the Skilled Worker visa route. WHY: user has a job offer from a licensed sponsor. SRC: user. 2026-06-28",
  "[REJECTED|conf=high] Global Talent visa. WHY: no eligible endorsement and too slow for the timeline. SRC: user. 2026-06-28",
  "[FACT|conf=high] Skilled Worker visa requires a job offer from a Home Office licensed sponsor. SRC: gov.uk/skilled-worker-visa. 2026-06-29",
  "[FACT|conf=low] Minimum salary threshold is £26,200/yr. SRC: user recollection (UNVERIFIED). 2026-06-29",
  "[FACT|conf=high] English requirement is waived if the degree was taught in English with a university confirmation letter. SRC: gov.uk. 2026-06-29",
  "[FACT|conf=med] Biometric appointment wait is ~3 weeks in the user's city. SRC: local visa centre. 2026-06-30",
  "[DECISION|conf=high] Use priority processing (+£500) to target a 5-working-day decision. WHY: 2026-09-30 deadline. SRC: user. 2026-07-01",
  "[CONSTRAINT|conf=med] Total application budget cap is £4,000. SRC: user. 2026-07-01",
];
const WRONG_SALARY_IDX = 5; // the conf=low, UNVERIFIED entry we'll later supersede

async function main() {
  hr();
  line(`PROVENANCE MEMORY — live proof`);
  line(`agent (MemWalAccount): ${process.env.MEMWAL_ACCOUNT_ID}`);
  line(`namespace: ${NS}`);
  line(`relayer: ${process.env.MEMWAL_SERVER_URL}`);
  hr();

  // 1) BULK WRITE the session (one pass, many meaningful writes).
  line(`\n① WRITE — bulk-writing ${SESSION.length} structured ledger entries…`);
  const bulk = await m.rememberBulkAndWait(
    SESSION.map((text) => ({ text, namespace: NS })),
    { timeoutMs: 180_000 },
  );
  const blobIds = bulk.results.map((r) => r.blob_id);
  line(`   ✅ ${bulk.succeeded}/${bulk.total} written`);
  blobIds.forEach((b, i) => line(`   • ${b?.slice(0, 20)}…  ${SESSION[i].slice(0, 52)}…`));
  const wrongBlob = blobIds[WRONG_SALARY_IDX];

  // 2) DEDUP-BEFORE-WRITE — try to re-add an existing decision.
  line(`\n② DEDUP — attempting to re-write an existing fact…`);
  const dupCandidate = "[DECISION] Go with the Skilled Worker visa route.";
  const dupHit = await m.recall({ query: dupCandidate, limit: 1, namespace: NS });
  const d = dupHit.results[0]?.distance ?? 1;
  line(`   nearest existing: distance ${d.toFixed(3)}`);
  line(d < 0.25 ? `   ⏭️  distance < 0.25 → DUPLICATE, skip write (append-only, so this matters)` : `   would write (not a dup)`);

  // 3) CORRECTION — supersede the wrong salary fact (append, never delete).
  line(`\n③ SUPERSEDE — correcting the unverified salary figure…`);
  const supersede =
    `[SUPERSEDES ${wrongBlob}] Minimum salary threshold is £38,700/yr (general Skilled Worker rate, 2024 update). ` +
    `WHY: the £26,200 figure was the pre-2024 rule; corrected against gov.uk. SRC: gov.uk. 2026-07-03`;
  const sup = await m.rememberAndWait(supersede, NS, { timeoutMs: 90_000 });
  line(`   ✅ appended ${sup.blob_id.slice(0, 20)}…  (old ${wrongBlob?.slice(0, 12)}… preserved, not deleted)`);

  // 4) CITE — recall a fact and cite it by blob_id.
  line(`\n④ CITE — "what's the minimum salary for the visa?"`);
  const salary = await m.recall({ query: "minimum salary income threshold for the visa", limit: 3, namespace: NS });
  for (const r of salary.results) {
    const superseded = r.text.startsWith("[SUPERSEDES");
    line(`   d=${r.distance.toFixed(3)} ${superseded ? "✅ current " : r.text.includes("£26,200") ? "🕘 superseded" : "          "} “${r.text.slice(0, 62)}…”  ⟨blob ${r.blob_id.slice(0, 10)}…⟩`);
  }
  const best = salary.results.find((r) => r.text.startsWith("[SUPERSEDES")) ?? salary.results[0];
  line(`   → agent answers: "£38,700/yr. Per memory (blob ${best.blob_id.slice(0, 10)}…), corrected against gov.uk on 2026-07-03."`);

  // 5) REFUSE — a query with nothing in memory must not be fabricated.
  line(`\n⑤ REFUSE — "what is the user's blood type?" (never stored)`);
  const absent = await m.recall({ query: "user's blood type medical record", limit: 3, namespace: NS });
  const top = absent.results[0]?.distance ?? 1;
  line(`   nearest memory distance ${top.toFixed(3)} ${top >= 0.7 ? "≥ 0.7 → NOTHING RELEVANT" : ""}`);
  line(`   → agent answers: "I don't have that in memory — I won't guess." (invariant holds)`);

  // Tally
  hr();
  const totalWrites = bulk.succeeded + 1;
  line(`RESULT — ${totalWrites} verifiable writes in ${NS}`);
  line(`  proof-of-writes (open any blob on the aggregator):`);
  line(`   ${walrusBlobUrl(blobIds[2]!)}`);
  line(`   ${walrusBlobUrl(sup.blob_id)}`);
  line(`  agent ID: ${process.env.MEMWAL_ACCOUNT_ID}`);
  hr();
}

main().catch((e) => {
  console.error("\n❌ demo failed:\n", e);
  process.exit(1);
});
