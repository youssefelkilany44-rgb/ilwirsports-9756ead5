# Spec 014 — `/speckit.analyze`, Phase A.2 pass

**Date:** 2026-09-21 · **Scope:** `delta-a2.md` against `spec.md`, `plan.md`, `tasks.md`,
`reconciliation.md`, `analyze.md`, `contracts/*`, `evidence/README.md`, Phase-B commits, and
current repository SHAs.

**Analyze is read-only by design.** Nothing in this file edits the artifacts it analyses.
Findings that required a change were resolved *in the delta before this pass ran*; findings
that are owner-gated are recorded and escalated, not silently closed.

**Inputs measured this pass**

| Input | Value |
|---|---|
| `origin/main` | `fe319cb6d2fb1fecb79c0934e267e4bca3785fb9` |
| Implementation branch | `implement/014-final-public-release-closure` @ `bd38ffa98e9a35d2a1b5eca5d880c209d52fd7bd` |
| Planning branch (this delta) | `speckit/014-phase-a2-delta` @ `467e1111` |
| PR #9 | merged `735e71c7`, 2026-09-20T15:45:10Z |
| CI | `RUNNER_DEAD` — no green run on any SHA |
| Skills available | 28 under `agent-context/skills/` + 7 under `.claude/skills/` |

---

## 1. Findings

| ID | Sev | Finding | Disposition |
|---|---|---|---|
| **A2-1** | **HIGH** | PR #9 merged at **38/38**; the gate text demanded **42/42 + typecheck + build**. No 42/42 run exists in the repository. | **OWNER_GATED.** Merge is done and is the owner's call. Required action is bookkeeping: either record the 42/42 run, or amend the gate text to 38/38 with a reason. Leaving the gate and the evidence disagreeing is the defect, not the merge. |
| **A2-2** | **HIGH** | `agent-context/` and `SKILL_MANIFEST.md` exist **only** on the implementation branch, not on `main`. Any agent booting from `main` cannot see the doctrine or the skill index. | **OPEN.** Resolves when the implementation branch merges. Until then, every new agent must be pointed at the branch explicitly. |
| **A2-3** | MEDIUM | FR-241 states **18** admin product-field groups; `T-014-051` found the file lists **17**. OpenCode flagged rather than guessed — correct behaviour. | **OPEN.** One-line reconciliation in `spec.md` FR-241 when the implementer next touches it. Do not force the count to match. |
| **A2-4** | MEDIUM | The owner names a "UI/Product Experience Auditor"; **no such skill directory exists**. | **RESOLVED in delta §5.2** by composing the role from `ui-ux-pro-max` + `testing-accessibility-auditor` + `webapp-testing`. No skill was invented. |
| **A2-5** | **CRITICAL** | Deployed PDP **CLS fails four of seven widths** (375 = 0.2104, 390 = 0.2083, 430 = 0.2052, 768 = 0.1473 against a 0.1 budget). Measured, not inferred. | **REAL_OPEN_LAUNCH_BLOCKER.** Now FR-249 / SC-227. Mechanism already attributed: portrait video poster as hero + 267px buy-box jump. The `T-014-020` still-hero fix is expected to also be the CLS fix — **expected, not proven**; re-measure after publish. |
| **A2-6** | **HIGH** | `main` has an **undeclared second writer** (9 Lovable bot commits, one titled `Work in progress`). | **OG-210.** Material because every deployed proof is measured against a build from `main`. |
| **A2-7** | **HIGH** | Two authored migrations remain unapplied: `20260921090000` (support fan-out) and `20260921093000` (purchase claim). The first carries a **Postgres enum commit-ordering hazard** — the new `notification_category` value `support` cannot be used in the transaction that created it. | **OG-205 + FR-252.** If applied without committing before support traffic, the **first customer support message errors**. |
| **A2-8** | MEDIUM | `T-014-070`'s purchase-claim server function **fails OPEN** when the RPC is missing. | **ACCEPTED, deliberate.** Correct given the migration is unapplied: fail-closed would drop every purchase from measurement on ship. Must be **revisited once A2-7 clears** — permanent fail-open on a money-adjacent claim is not acceptable long term. Tracked under `T-014-072/073`. |
| **A2-9** | MEDIUM | `src/test/admin-91-tabs-denied-side.test.ts` asserts guard **source text** and **silently passes offline**. | **OPEN**, correctly left untouched rather than quietly rewritten. Assigned to `T-014-059` DoD. |
| **A2-10** | MEDIUM | `getStaffOrderRefundStatus` still hardcodes `"unavailable"`; `refund_requests` has 0 rows. Admin cannot display refund truth. | **OPEN** — `T-014-056`, skills now assigned. |
| **A2-11** | LOW | `SKILL_MANIFEST.md` lists two `ROTATION_REQUIRED` upstream paths. Secret scan: 37 files, **0 secret-content hits**; excluded from the commit. | **Not a leak here.** **OG-211** owner rotation, because the upstream archive held them. |
| **A2-12** | LOW | Task counts in §4 are transcribed from commit messages, not re-derived from the 76,755-byte `tasks.md` (tool truncation). | **DISCLOSED.** `tasks.md` is authoritative on conflict; deterministic recount stays `T-014-001`. |

**No finding was closed on the strength of a previous agent's assertion.**

---

## 2. Coverage checks

| ID | Check | Result |
|---|---|---|
| C-A2-1 | Every new FR has ≥1 success criterion | **PASS** — FR-246→SC-225, 247→226, 248→228, 249→227, 250→231, 251→230, 252→229, 254 via `T-014-054`; FR-253 is an owner action (OG-211) by design |
| C-A2-2 | Every new SC has ≥1 task | **PASS** — SC-225→`141..147`, 226→`059`, 227→`025`+`140`, 228→`140`, 229→OG-205, 230→§6, 231→`090..095`, 232→`148` |
| C-A2-3 | Every remaining executable task carries 1–3 skills | **PASS** — §6, 30 rows |
| C-A2-4 | Every named skill exists as a directory | **PASS** — verified against the 28 + 7 listings; zero invented |
| C-A2-5 | New tasks use the ten-field format | **PASS** |
| C-A2-6 | No historical evidence removed | **PASS** — append-only; only new files added |
| C-A2-7 | No existing good artifact rewritten | **PASS** — `spec.md`, `plan.md`, `tasks.md`, `research.md`, `roadmap.md`, `reconciliation.md`, `analyze.md`, contracts, `evidence/README.md` all untouched (blob SHAs unchanged) |
| C-A2-8 | No `CODE_READY` promoted to `VERIFIED` | **PASS** — §2 rule restated and §4.1 keeps `T-014-050/051/052/054` at source despite passing tests |
| C-A2-9 | No application code written | **PASS** — two markdown files only |
| C-A2-10 | Spec 015 not created | **PASS** — all work lands inside 014 |

---

## 3. Constitution conformance

| Principle | Status |
|---|---|
| I — A GitHub push is not a deploy | Honoured; FR-250/SC-231 make SHA divergence void deployed evidence |
| II — No fake green | Honoured; A2-5 records a **failing** measurement rather than deferring it, and A2-1 records a gate that was not met |
| III — Server-authoritative money | Honoured; A2-8 flags the fail-open as temporary, not permanent |
| IV — Owner gates | Honoured; OG-210/211 and EG-202 added rather than assumed |
| V — Negative controls | Honoured; every new task has one, and `T-014-140`'s control must be demonstrated to fire |
| VI — Evidence classes | Strengthened into the six-class ladder in delta §2 |
| VII — Do not rebuild what exists | Honoured; delta §8 restates the Spec-013 untouchables |

---

## 4. Verdict

**ANALYZE CLEAN for continued Phase-B execution.**

- Zero unresolved `[NEEDS CLARIFICATION]`.
- Zero invented skills, zero invented measurements, zero invented task ids.
- One **CRITICAL** finding (**A2-5**, deployed CLS) — it is *measured, attributed and assigned*,
  which is the condition for clean analysis. It is a **launch blocker**, not an analysis defect.
- Three **HIGH** findings (A2-1, A2-2, A2-6) are **owner-gated or branch-merge-gated**; none of
  them block the implementer from starting work.

### Immediate ungated work for the implementer
`T-014-059` (authenticated denied-side) · `T-014-055/056/058` (order ops, refund truth, audit
history) · `T-014-072/073` (GA4 funnel + refund) · `T-014-140` (auditor harness, buildable now
against a local build, deployed run chained to OG-204).

### Still blocked, unchanged
`T-014-010..017` on OG-202 (HitPay sandbox credentials + dashboard webhook registration) ·
every `DEPLOYED_BROWSER` half on OG-204 · `T-014-044` on OG-208 · email provider proof on OG-207 ·
**everything automated on OG-201, because CI has never been green in this repository.**
