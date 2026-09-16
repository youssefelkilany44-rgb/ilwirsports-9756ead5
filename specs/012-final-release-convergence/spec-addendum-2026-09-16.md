# Spec 012 — Addendum §12 (2026-09-16)

**Status:** amendment to [`spec.md`](spec.md). It does **not** replace §1–§11.
**Compiler:** Phase A, Notion environment, 2026-09-16.
**Authority:** where this addendum and an earlier section disagree, this addendum wins
for the facts it re-measured, and only for those facts. Everything not re-measured here
keeps its §1–§11 status, including the completion evidence for T001/T002/T003/T016/T023.

> **Do not reset completed work.** Phase 0 remains CONVERGED. This addendum adds one
> new P0 (§12.3) and re-verifies the starting truth from a different environment.

---

## 12.1 Environment capability law for this pass

This pass ran in Notion, not on the owner's Windows machine. The capability set is
different from the Phase-B pass, and that changes which claims are provable.

| Capability | Result | Evidence |
|---|---|---|
| GitHub READ | **YES** | `get_file_contents` + `list_commits` on `youssefelkilany44-rgb/ilwirsports-9756ead5` |
| GitHub WRITE | **YES** | branch `speckit/phase-a-2026-09-16` created from `e7a3a1d60`, ref returned; this file is the proof |
| GitHub code search | **DEGRADED** | `search_code` returns `incomplete_results: true` with `total_count: 0`; **a zero result from this tool is NOT proof of absence** |
| ILWIR CONNECTOR_REACHABLE | **YES** | tool catalogue enumerated; `admin_store_overview` returned live rows |
| ILWIR PLAYER_AUTHENTICATED | **NO** | `get_my_profile_summary` → `profile_read_failed` |
| ILWIR ADMIN_CAPABLE | **YES** | `admin_store_overview`, `admin_select` both returned data |
| ILWIR DATABASE_READ_CAPABLE | **YES (service-role select)** | `admin_select` on `products`, `orders` |
| ILWIR schema discovery | **BROKEN** | `admin_list_tables` → `schema_read_failed`. Column names must be discovered by `admin_select … columns:"*" limit 1`, not assumed |
| Local Windows filesystem | **NO** | no tool in this environment reaches `C:\` or `D:\`. Every `D:\app\ilwirsports2` path in §1/plan.md §1 is **UNVERIFIED** from here |
| Lovable connector | **NO** | not present in this environment. All Lovable claims below are `NEEDS_EXTERNAL_LOVABLE_VERIFY` |
| Shell / vitest / playwright / tsc | **NO** | no repo checkout, no test execution. Every test count in §9 stays `HISTORICAL_EVIDENCE` |

**Binding consequence:** this pass may not close any task whose proof requires a shell,
a browser, a local checkout, or Lovable. Those tasks keep their existing status.

## 12.2 CURRENT-TRUTH matrix, re-measured 2026-09-16

| Fact | Value | Class | Evidence |
|---|---|---|---|
| `main` HEAD | `e7a3a1d6037071f64653e96e591d6833c814c40b` | **CURRENT_GITHUB** | `list_commits` page 1; matches the prompt's expected SHA |
| `main` HEAD message | `evidence(release): six-width DOM matrix …` | CURRENT_GITHUB | same |
| `main` HEAD author | `Autopilot Bot <bot@lovable.dev>`, 2026-09-15T15:16:38Z | CURRENT_GITHUB | same |
| Preceding commits | `942e750d1`, `1e3f9a6ad` | CURRENT_GITHUB | same |
| Lovable editor SHA | **unknown from here** | `NEEDS_EXTERNAL_LOVABLE_VERIFY` | no connector |
| Products total | **12** | **LIVE_CONNECTOR** | `admin_store_overview` |
| Products live / published | **4 / 4** | LIVE_CONNECTOR | same |
| Products draft / archived | **0 / 8** | LIVE_CONNECTOR | same |
| `product_kind` population | **physical = 9, power_up = 3** | **LIVE_OBJECT** | `admin_select products` 12/12 rows enumerated — confirms the prompt hint exactly |
| Orders total | **59** | LIVE_CONNECTOR | `admin_store_overview` |
| Orders gross | **461505 cents (MYR 4,615.05)** | LIVE_CONNECTOR | same |
| Paid orders | **9** | **LIVE_OBJECT** | `admin_select orders where status=paid` returned `count: 9`, ids + amounts + timestamps enumerated |
| Paid-order date span | 2026-06-20 → 2026-09-11 | LIVE_OBJECT | same |
| Feed items included / skipped | **33 variants / 0 products** | LIVE_CONNECTOR | `admin_store_overview` |
| Active offers / active boosts | **0 / 1** | LIVE_CONNECTOR | same |
| HitPay payment rows = 6 | **not re-verified** | HISTORICAL_EVIDENCE | payments table name unknown; `admin_list_tables` broken |
| Memberships = 6 | **not re-verified** | HISTORICAL_EVIDENCE | same |
| FCM tokens = 7 | **not re-verified** | HISTORICAL_EVIDENCE | same |
| `xp_on_participant_change` awards on bare `attended` | **still the one open live P0** | OWNER_GATED (unchanged) | §11; not contradicted by anything in this pass |
| restock RPC privilege closed | unchanged FIXED LIVE | §11 | not re-probed — no SQL capability here |
| `sessions.qr_token` browser SELECT closed | unchanged FIXED LIVE | §11 | not re-probed |
| `join_session` no longer reads `gender_restriction` | unchanged FIXED LIVE | §11 | not re-probed |
| guarded `left → joined/waitlist` rejoin exists live | unchanged FIXED LIVE | §11 | not re-probed |

**Method note reaffirmed:** §11's rule stands. A repo migration filename is not evidence
of application. Nothing in this addendum upgrades a source fact to a live fact.

### 12.2.1 Prompt-supplied facts now CONFIRMED

`main = e7a3a1d60…`, 12 products, 4 live, 59 orders, 9 paid, physical=9, power_up=3.
Seven of the ten starting hints are confirmed against live objects. The three unconfirmed
(HitPay rows, memberships, FCM tokens) are **not contradicted** — they are unreachable
because schema discovery is broken, and they stay `HISTORICAL_EVIDENCE`.

### 12.2.2 New live observation not in the prompt

Of the 4 live products, **3 are `power_up` and only 1 is `physical`**
(`ilwir-obsidian-energy`, which is also `preorder: true` and `primary_media: "video"`).
All 9 `physical` products except that one are `archived` / `catalog_visible: false`.
**The live storefront is therefore almost entirely virtual goods.** This materially
changes Spec 013's priority: merchant product administration is not a nice-to-have, it is
the only route back to a physical catalogue.

## 12.3 NEW RELEASE P0 — session detail can remain on the skeleton forever

**Owner-observed** (screenshots), and now **root-caused in source**, not guessed.

**Owning file:** `src/routes/sessions.$sessionId.tsx`
**Owning component:** `SessionDetailPageInner`
**Query key:** `["session", sessionId]`
**Server function:** `getSessionDetail` from `@/lib/sessions.functions`

### The defect, exactly

```ts
const { data: rawData, isLoading, refetch } = useQuery({ … retry: 2, placeholderData: (prev) => prev })

const stable404 =
  !lastGoodRef.current && (rawData as any)?.error === "NOT_FOUND" && missStreakRef.current >= 2;
```

and then:

```ts
if (isLoading && !lastGoodRef.current) return <SessionDetailSkeleton />;

if (!s) {
  if (lastGoodRef.current || !stable404) {
    return <SessionDetailSkeleton />;   // ← terminal state for every non-NOT_FOUND outcome
  }
  …
}
```

**Three independent paths reach an indefinite skeleton:**

1. **Thrown/rejected query.** `useQuery`'s `isError` and `error` are **never destructured
   or read**. After `retry: 2` exhausts on a network failure, offline, 5xx, or a server-fn
   throw, `rawData` is `undefined` → `s` undefined → `rawData?.error !== "NOT_FOUND"` →
   `stable404 === false` → skeleton, with no retry affordance and nothing to settle it.
2. **Any non-`NOT_FOUND` error code.** `getSessionDetail` can resolve
   `{ session: null, error: "QUERY_FAILED" }` (the code comments name this case).
   `stable404` hard-requires `error === "NOT_FOUND"`, so `QUERY_FAILED` — the RLS /
   permission / query-failure class — renders the skeleton permanently.
3. **`missStreakRef` never reaching 2.** A single genuine `NOT_FOUND` on a first mount
   gives `missStreak === 1`. With `refetchOnWindowFocus: false` and no interval, **nothing
   triggers the second fetch**, so the streak never reaches 2 and a legitimately deleted
   session also shows the skeleton forever.

The deliberate resilience machinery (`lastGoodRef`, `servingStale`, `placeholderData`)
is correct for *transient* misses and must be preserved. The defect is that the
**terminal** branch of that machinery is the skeleton instead of a settled state.

### Secondary findings on the same route (P1, same fix window)

- `beforeLoad` returns early when `typeof window === "undefined"`, so `requireAuthClient`
  never runs during SSR. An expired session on a hard deep-link load can therefore reach
  the component unauthenticated; the only `UNAUTHORIZED` handling is inside `doJoin`,
  not on the detail read. There is no `AUTH_REQUIRED` render state at all.
- `evaluateSessionAccess` consumes `accessState`, whose query is `retry: false`. On failure
  `isClubMember`/`hasInvite` fall back to `false`, so a legitimate club member can be shown
  **"Invite required"** — a false negative, not an honest
  `PRIVATE_OR_INVITE_REQUIRED`.
- `SessionDetailUnavailable` collapses every non-`NOT_FOUND` cause into one string
  ("We couldn't load this session right now"), so `OFFLINE`, `RETRYABLE_ERROR` and
  `TERMINAL_ERROR` are indistinguishable to the user and to QA.

### Required settled-state contract (new, binding)

A session-detail read MUST deterministically settle into exactly one of:

`LOADED` · `AUTH_REQUIRED` · `PRIVATE_OR_INVITE_REQUIRED` · `NOT_FOUND` · `OFFLINE` ·
`RETRYABLE_ERROR` · `TERMINAL_ERROR`

with a bounded settle deadline. The skeleton is a **transient** state only and may never
be the resting state of a finished fetch.

### New requirements added to §4

- **FR-016** Session detail resolves to exactly one settled state from the contract above
  within a bounded deadline. `isError`/`error` from the detail query MUST be read and
  mapped. No code path may leave `SessionDetailSkeleton` as the resting UI after the query
  has settled. The existing last-known-good / stale-banner behaviour is preserved for
  transient misses and MUST NOT be removed to achieve this.
- **FR-017** Every settled non-`LOADED` state exposes a truthful recovery affordance:
  retry for `OFFLINE`/`RETRYABLE_ERROR`, sign-in with return-path for `AUTH_REQUIRED`,
  request-access/invite for `PRIVATE_OR_INVITE_REQUIRED`, browse for `NOT_FOUND`,
  and a reportable error id for `TERMINAL_ERROR`.
- **FR-018** Access-gate copy is never derived from a *failed* access-state query.
  An indeterminate access read renders an indeterminate/retry state, not a false
  "Invite required".

### New success criteria added to §5

- **SC-011** For all twelve matrix cases in §12.4, the route settles into the expected
  state within the deadline. Zero cases end on a skeleton. Evidence: browser run with
  console + network capture per case.
- **SC-012** A forced `QUERY_FAILED`, a forced throw, and a forced offline each render a
  distinct, labelled, recoverable state — proven by three separate captures.
- **SC-013** A club member whose access-state query fails is never shown
  "Invite required".

## 12.4 Mandatory session-detail test matrix (feeds SC-011)

| # | Case | Expected settled state |
|---|---|---|
| 1 | valid public session, card navigation | LOADED |
| 2 | valid public session, deep link cold load | LOADED |
| 3 | private session, non-member, no invite | PRIVATE_OR_INVITE_REQUIRED |
| 4 | private session, valid invite in `?invite=` | LOADED |
| 5 | deleted / nonexistent UUID | NOT_FOUND |
| 6 | malformed non-UUID param | redirect to `/sessions` (already implemented — regression-guard it) |
| 7 | signed-out deep link | AUTH_REQUIRED with return path |
| 8 | expired token, hard refresh | AUTH_REQUIRED, not skeleton |
| 9 | offline at mount | OFFLINE + retry |
| 10 | online → offline → reconnect | OFFLINE then LOADED, no double-apply |
| 11 | forced `QUERY_FAILED` from server fn | RETRYABLE_ERROR + retry |
| 12 | browser Back from detail → list → detail (stale cache) | LOADED, no skeleton flash-lock |

Roles to cover per relevant case: normal player, host, co-host, staff/admin.

## 12.5 Scope statement for this addendum

**In scope:** FR-016/017/018, SC-011/012/013, the §12.4 matrix, and the Phase 8 task file
[`tasks-phase-8-session-reliability.md`](tasks-phase-8-session-reliability.md).

**Explicitly NOT reopened:** the four defects recorded FIXED LIVE in §11; Phase 0
completion; any of Specs 001–011; the session *lifecycle* work already owned by
FR-005/FR-006 (T020–T024). The lifecycle matrix in §12.6 is a **verification requirement
layered on existing tasks**, not a new implementation of them.

## 12.6 Session lifecycle verification (extends FR-005/FR-006, no new implementation)

After FR-016 lands, the existing T020/T021/T022 live matrix MUST additionally prove, in
the browser and not only at the function level: create · edit · cancel · delete-where-
allowed · join · duplicate join · leave · rejoin · waitlist · capacity transition · kick ·
kicked-cannot-rejoin · co-host · QR check-in · attendance truth · moderation · host
notifications · participant notifications. Existing permission boundaries are preserved;
any step not implemented reads COMING SOON rather than presenting a dead control.

## 12.7 Gate changes

No gate is opened or closed by this addendum. `OG-1` (XP/attendance SQL), `OG-2`, `OG-3`,
`OG-4`, `OG-5`, `OG-7` remain as recorded in §8/§11. `OG-6` remains closed.

**New external gate:**

- **OG-8 (EXTERNAL_GATED)** — the §12.4 browser matrix and SC-011/012/013 require a
  browser against a running app. This Notion environment has no browser and no checkout.
  The implementation model MUST run these locally or mark them EXTERNAL-BLOCKED with this
  gate named. Source-level fixes proceed regardless; a blocked live proof never erases
  source work, and a source pass never satisfies the live gate.
