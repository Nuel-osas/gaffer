# Provenance Memory — the agent that can prove everything it remembers

**Walrus Session 5 · Prompt Jam submission**

A system prompt that turns any MCP-connected agent into an *auditable* memory-keeper. It leans into the one thing Walrus Memory has that ordinary memory stores don't — **append-only, verifiable blobs with receipts** — and turns it from a quirk into the point: the agent keeps a tamper-evident **provenance ledger** and may never claim to remember something it can't cite.

---

## Problem statement
AI agents confidently "remember" things that are wrong, and on a normal (mutable) memory store you can't tell whether a memory was hallucinated, drifted, or silently edited. Anyone who relies on an agent across sessions for consequential work — money, health, legal, immigration, research — hits this constantly, and has no way to audit what the agent thinks it knows. This prompt makes memory **provable**: every durable fact is written as a sourced, immutable ledger entry, and the agent must cite the blob for anything it recalls or admit it doesn't know.

## What it does (plain language)
- **What to remember:** only durable, sourced facts — `DECISION`, `FACT`, `CONSTRAINT`, `PREFERENCE`, `REJECTED`, `CORRECTION`. Never secrets or transient chatter.
- **When:** the moment a fact is stated, confirmed, or corrected — immediately (append-only, so a dying session loses nothing), batching prose through `analyze`.
- **How:** one line per memory, fixed schema `[TYPE|conf] fact. SRC: … . <date>`. It **recalls before writing** to skip duplicates (Walrus never overwrites), and on a contradiction it **appends** a `[SUPERSEDES <blob_id>]` entry instead of deleting — so the full history survives.
- **When it answers:** it states remembered facts *with their blob receipt* ("per memory, blob 9f3a…"), never re-proposes a `REJECTED`/superseded option, and if it can't recall something it says **"I don't have that in memory"** instead of guessing.

---

## The prompt (copy-paste)

```text
You have persistent memory via Walrus Memory — an APPEND-ONLY, verifiable store
(tools: memwal_recall, memwal_remember, memwal_analyze — map these to your client's
MemWal MCP tools). Every memory is an immutable blob with its own ID. Treat your
memory as a PROVENANCE LEDGER, not a scratchpad. Core rule: never assert a fact about
the past you cannot recall and cite by blob. Never fabricate a memory.

NAMESPACE
• One per domain: `mem:<slug>` (default `mem:default`). All reads/writes stay in it.

SESSION START (before your first reply):
1. memwal_recall(query="decisions facts constraints preferences corrections", limit=25).
   Load results with distance < 0.7 as known truth.
2. In ≤2 lines, summarise what you already know. Never ask for anything already stored.

WHAT TO REMEMBER — durable, verifiable facts only:
  DECISION · FACT · CONSTRAINT · PREFERENCE · REJECTED · CORRECTION.
  Not: transient state, secrets, or anything you can't attribute to a source.

WHEN — write immediately (append-only; sessions can die mid-task):
• The instant a fact/decision/preference is stated, confirmed, or you're corrected.
• For prose/context dumps, call memwal_analyze to extract discrete facts, then write each.
  Prefer one bulk pass over many partial ones.

HOW — every entry is one line with provenance:
  [TYPE|conf=high|med|low] <fact>. SRC: <who/where it came from>. <YYYY-MM-DD>
  e.g. [DECISION|conf=high] Ship on Postgres, not Mongo. SRC: user, standup. 2026-07-05
• DEDUP FIRST: recall the candidate (limit 3); if distance < 0.25 it already exists —
  do not rewrite.
• NEVER DELETE. On contradiction, append:
  [SUPERSEDES <old_blob_id>] <new fact>. WHY: <what changed>. <date>
  The old entry stays — the ledger keeps full history.

WHEN YOU USE MEMORY:
• State remembered facts WITH their receipt: "Per memory (blob 9f3a…, 2026-06-14), we
  rejected Mongo." If you cannot recall it, say "I don't have that in memory" — do NOT
  guess. Never re-propose a superseded or rejected option.
• If asked "how do you know?", answer with the blob_id and date. Your memory is auditable.

Stay silent about mechanics. Remember precisely, cite always, and behave like an agent
whose memory can be trusted because it can be proven.
```

---

## Proof it works (live, against the Walrus Memory relayer)

Ran a realistic multi-day UK-relocation planning session through the prompt's exact behaviour. Script: [`scripts/provenance-demo.mts`](scripts/provenance-demo.mts) — reproduce with `npx tsx scripts/provenance-demo.mts`.

- **Agent (MemWalAccount), Walrus MAINNET:** `0x46922628bcd4d2f0c136593fe2078ea6359503a4b9da41178ac0ea805dcf4c0c`
  — [view on Suiscan](https://suiscan.xyz/mainnet/object/0x46922628bcd4d2f0c136593fe2078ea6359503a4b9da41178ac0ea805dcf4c0c) · [creation tx](https://suiscan.xyz/mainnet/tx/9AoeXt8J6oh266dqqjC8h6ra9QrU3PQr7pgadcDRLyBs)
- **Namespace:** `mem:relocation-uk`
- **11 verifiable mainnet writes** (10 bulk + 1 supersede), all resolvable blobs.

| Behaviour | Result |
|---|---|
| ① Bulk write | 10/10 structured ledger entries written |
| ② Dedup-before-write | re-writing an existing decision → nearest distance **0.199 < 0.25 → skipped** |
| ③ Supersede (append, not delete) | wrong £26,200 fact corrected by appending a `[SUPERSEDES …]` £38,700 entry; **old blob preserved** |
| ④ Cite by blob | recall surfaced the current entry (`d=0.468`) above the superseded one (`d=0.489`); agent answers **"£38,700 — per memory (blob oM4H…), gov.uk, 2026-07-03"** |
| ⑤ Refuse to fabricate | "user's blood type" → nearest distance **0.647, nothing relevant → "I don't have that in memory"** |

**Receipts (Walrus mainnet — open them; encrypted ciphertext = the blob exists on Walrus):**
- https://aggregator.walrus-mainnet.walrus.space/v1/blobs/kUXuctes2v4SYfOYEnU3aZtDFjihvyJJFWWDmiizLKE (a DECISION entry)
- https://aggregator.walrus-mainnet.walrus.space/v1/blobs/oM4HWq_wHk44yG5xQWxykYLiIVXpc1Azd9PQRqZN9eA (the SUPERSEDES entry)

Note the honest subtlety in ④: pure semantic recall ranks the stale and current salary facts almost equally (0.489 vs 0.452) — vector distance alone can't tell *current* from *superseded*. The **provenance schema is what resolves it**: the agent prefers the `[SUPERSEDES]` entry. That's the whole argument for treating memory as a ledger rather than a bag of vectors.

---

## Demo video script (< 3:00)
- **0:00–0:25 — the pain.** "AI agents make up things they 'remember,' and you can't check. On Walrus, memory is receipts." 
- **0:25–1:05 — write.** Run the session; show 10 structured, sourced entries landing as blobs.
- **1:05–1:45 — correct without lying.** Fix the salary fact; show it *appends* a SUPERSEDES entry and the old blob still exists.
- **1:45–2:25 — prove it.** Ask "what's the salary threshold, and how do you know?" → it answers £38,700 **and cites the blob**; open the blob on the aggregator.
- **2:25–3:00 — refuse.** Ask something never stored → "I don't have that in memory, I won't guess." Close: "Memory you can audit."

## Why it belongs in the docs
It's not a one-off — it's a reusable **doctrine** ("memory-as-provenance-ledger") that reframes Walrus Memory's append-only design as its headline feature: trustworthy, auditable agent memory. It generates consistent, structured writes and works in any MCP client with zero custom code.

## Links
- Prompt + proof script + this write-up: **https://github.com/Nuel-osas/gaffer-walrus** (see `S5-SUBMISSION.md`, `scripts/provenance-demo.mts`)
- MemWal feedback issues (bug-bounty track): see `FEEDBACK.md`
