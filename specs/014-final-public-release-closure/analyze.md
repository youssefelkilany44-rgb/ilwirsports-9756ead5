# Analyze — Spec 014

`/speckit.analyze` is **read-only**. It reports; it does not edit. Findings carry stable ids:
`A-n` for analysis findings, `C-n` for coverage/consistency findings.

**Analyzed at:** `3f47df11d168c800292787479edecda80e35fa2b` · 2026-09-20
**Artifacts:** `spec.md`, `reconciliation.md`, `research.md`, `plan.md`, `roadmap.md`,
`checklists/requirements.md`, `tasks.md`, `contracts/support-chat-notification.md`,
`contracts/import-adapter.md`

---

## Findings table

| ID | Severity | Area | Finding | Resolution | State |
|---|---|---|---|---|---|
| A-1 | HIGH | coverage | Tool output was truncated on eight reads, so line-level classification is complete for what was read but **not provably exhaustive** | Disclosed in §2; mechanical census assigned to T-014-001 | DISCLOSED |
| A-2 | CRITICAL | CI | CI does not execute at current main. Run #262 (`35509524931`, `3f47df11`): **0 ms billable, 1 job, 3 s wall, conclusion `failure`** — identical signature to run #260 at `161e4c81` | Verdict `RUNNER_DEAD`. Escalated as **OG-201**. No SHA in this repository has CI-green evidence | OWNER_GATED |
| A-3 | CRITICAL | truth | `HANDOFF.md` records *"DEF-04 fixed: PDP FAQ → public /contact link"* as a PR #8 completion. FD-6 makes that the defect | Reclassified as an open defect; reversal is T-014-040 | RESOLVED |
| A-4 | HIGH | money | PR #9 head `910e13a2` claims **38/38**; the owner's bar is **42/42 + typecheck + build**. A four-test gap is unexplained | T-014-002 must close or explain the delta at a named SHA | OPEN |
| A-5 | HIGH | measurement | Every GA4 event in `commerce-events.ts` is gated on `getAdsConsent() === "granted"`, so a consent-refusing buyer produces **no purchase event**. Consent and conversion measurement share one switch | T-014-071, applying the 010 T012 principle | OPEN |
| A-6 | HIGH | measurement | `purchase` dedupe is an in-memory `Set` + `sessionStorage`. Cleared storage, a second device or a second browser re-emits | T-014-070 moves dedupe to server-authoritative identity | OPEN |
| A-7 | HIGH | media | The responsive ladder is **not generated**. The skill's own §0 says `rehostImageToStore` stores bytes as-is with no resize or transcode, while `ProductGallery` requests `webpSiblingOf(url)` | T-014-024. Do not claim automatic derivative generation | OPEN |
| A-8 | HIGH | orders | `getStaffOrderRefundStatus` hardcodes `"unavailable"`, so admin cannot see refund truth; `refund_requests` has **0 rows**, so the path has never run in production | T-014-017, T-014-056 | OPEN |
| A-9 | HIGH | support | `admin-pulse.functions.ts` is a 30-second poll deriving events from stable row ids. There is no admin push and no admin email on a new support message | T-014-043; contract §3 | OPEN |
| A-10 | HIGH | orders | `trg_orders_post_status_support` → `post_order_support_message` has no null guard; a status write on a **guest** order can fail with PG 23502 | Fix authored at `20260904030800_*.sql`, **OWNER_GATED** (003 T003-053). Walk member orders first | OWNER_GATED |
| A-11 | MEDIUM | ledger | Spec 009's header table marks T015/T020/T022 PENDING while its body marks them `[x]` with evidence | Neither side may close the other. `node specs/009-admin-operating-surface/analyze.mjs` reconciles — T-014-122 (P1) | OPEN |
| A-12 | MEDIUM | baseline | 013 T112 pins 9 paid orders / 461,505 cents. Live reads 60 orders / 470,405 cents | T-014-006 re-pins by measurement | OPEN |
| A-13 | MEDIUM | census | `specs/011-store-cutover/tasks.md` (12,196 B) was **never read**. It is the largest single residue | Named honestly; T-014-001 closes it | DISCLOSED |
| A-14 | MEDIUM | platform | `ProductCapabilityInput` lacks `billing_model` and `payment_policy`, and cannot represent `unlimited`, `event_access`, `bundle` or `subscription` — though the module's own comment already names the future columns | T-014-030 extends atoms; the seam is **kept**, not replaced | OPEN |
| A-15 | MEDIUM | delivery | 7 FCM tokens / 5 users / **0 dispatch attempts**. Registration recovery was previously read as delivery | T-014-074, T-014-076 keep nine lanes separate | OWNER_GATED (OG-208) |
| A-16 | MEDIUM | delivery | 18 emails "sent" over 7 days is the **app's** log, not a provider record | T-014-075 requires PROVIDER_VERIFIED | OWNER_GATED (OG-207) |
| A-17 | LOW | hygiene | PR #1 (`ci/fix-importer-lint`) has base `b0228b4c` from 2026-09-11; eight merges have landed since | T-014-004 | OPEN |
| A-18 | LOW | scope | `specs/one-link-product-importer/` contains only `spec.md` (3,523 B) — no plan, no tasks | `contracts/import-adapter.md` supplies the contract; build is P1 | RESOLVED |
| C-1 | — | traceability | Every FR-201..FR-245 maps to ≥1 task | verified below | PASS |
| C-2 | — | traceability | Every SC-201..SC-224 maps to ≥1 task | verified below | PASS |
| C-3 | — | traceability | No task lacks a parent requirement | verified | PASS |
| C-4 | — | consistency | Task-id namespace in `plan.md`, `reconciliation.md`, `roadmap.md` and `tasks.md` agree | verified | PASS |
| C-5 | — | consistency | Gate ids OG-201..OG-209, EG-201 used identically across artifacts | verified | PASS |
| C-6 | — | scope | No task proposes a second admin area, gallery, thread system, publish path or audit trail | verified against `plan.md` §4 | PASS |
| C-7 | — | skills | Every SKILLS entry is one of the seven real `.claude/skills/` entries, or is italicised as a category | verified | PASS |
| C-8 | — | safety | No task can be satisfied by fabricating stock, success or provider state | verified | PASS |

**No unresolved CRITICAL findings block Phase B.** A-2 and A-3 are both CRITICAL and both
resolved in the only way available: A-3 by reclassification inside the spec, A-2 by escalation
to the owner, since an agent cannot repair GitHub's runners.

---

## 2. Coverage disclosure (A-1)

Honesty about coverage is worth more than a reassuring number.

| Source | Read | Note |
|---|---|---|
| `HANDOFF.md` | ~10% | full payload persisted locally; gates and DEF-04 line captured |
| `specs/013/tasks.md` | ~96% | near-complete |
| `specs/007/tasks.md` | ~71% | middle truncated |
| `specs/001/tasks.md` | ~54% | middle truncated |
| `specs/012/tasks.md` | ~51% | middle truncated |
| `specs/006/tasks.md` | ~42% | 63,034 B — largest file, least covered proportionally |
| `specs/004/tasks.md` | ~25% | lowest coverage of any read file |
| `specs/011/tasks.md` | **0%** | never read (A-13) |
| GitHub `listTools` | ~55% | `push_files` not observed; per-file writes used instead |

**What this means.** `reconciliation.md` enumerates **131** items against the owner's estimate
of ~185. The 54-item difference is not a claim of resolution — it is unread residue. Every
classification recorded is evidence-backed; the set is simply not provably complete.
`reconciliation.md` §9 supplies nine deterministic rules and a runnable census command so
T-014-001 closes the gap mechanically rather than by judgement.

**What this does not mean.** No launch blocker was closed on a coverage assumption. The 22
enumerated blockers each cite source, live or provider evidence.

---

## 3. Requirement → task traceability (C-1)

| FR | Tasks |
|---|---|
| FR-201..205 release integrity | T-014-001..006, T-014-090 |
| FR-210..219 PDP media | T-014-020..026 |
| FR-220..223 product platform | T-014-030; P1 T-014-100..108 |
| FR-224..229 money path | T-014-010..017, T-014-055..058 |
| FR-230..236 support | T-014-040..046 |
| FR-240..242 admin console | T-014-050..054, T-014-057 |
| FR-243 measurement | T-014-070..073 |
| FR-244 notification delivery | T-014-074..076 |
| FR-245 seven-tab | T-014-093; P1 T-014-120 |

| SC | Tasks |
|---|---|
| SC-201..203 | T-014-002..005, T-014-090 |
| SC-204..208 media | T-014-020..025 |
| SC-209 capability | T-014-030 |
| SC-210..214 money | T-014-010..017 |
| SC-215..217 support | T-014-041..045 |
| SC-218..220 admin | T-014-050..056 |
| SC-221 analytics | T-014-070..072 |
| SC-222..223 delivery | T-014-074, T-014-075 |
| SC-224 acceptance | T-014-091..094 |

---

## 4. Gate exposure

Of 50 P0 tasks: **18 startable today**, 8 blocked on OG-202, 11 on OG-204/EG-201, 4 on
OG-207/OG-208, and the remainder dependency-ordered behind those.

> **The single most useful finding in this document:** roughly half of the remaining P0 work is
> *proof*, not *construction*. Implementation velocity will not move it. Five owner actions
> will — OG-201 (runners), OG-202 (sandbox credentials), OG-203 (merge PR #9 after 42/42),
> OG-204 (Publish) and EG-201 (browser automation). Until those clear, tasks will correctly
> accumulate at `CODE_READY` and must not be promoted to `VERIFIED`.

---

## 5. Constitution conformance

| Principle | Status |
|---|---|
| I — GIT ≠ LIVE | honoured; `in-main` and `live` separated throughout; T-014-005/090 anchor it |
| II — payment ≠ fulfillment | honoured; only a verified provider webhook may mark paid |
| III — RLS intact | honoured; no policy widened; denied-side proof required (T-014-057) |
| IV — no fabrication | honoured; every reported absence needs a negative control |
| V — mobile-first + a11y | honoured; 375px first-class; six-width matrix |
| VI — HitPay sandbox until explicit live auth | honoured; OG-209 forbidden until SC-210..213 |
| VII — evidence before claim | honoured; every SC names its evidence class |

---

## 6. Verdict

**ANALYZE CLEAN for Phase B entry.**

- Zero unresolved CRITICAL findings.
- Zero `[NEEDS CLARIFICATION]` markers.
- Full FR and SC traceability.
- Coverage limits disclosed rather than smoothed over, with a mechanical closure path.
- Every blocking gate named, owned and attributed to the owner where it belongs.

The remaining HIGH findings (A-4..A-9) are all **assigned to named P0 tasks with acceptance
criteria**. They are the work, not defects in the plan.
