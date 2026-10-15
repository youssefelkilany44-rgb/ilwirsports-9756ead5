# ILWIR SPORTS — Spec 020 Phase D5 preflight report

Date: 2026-10-15 (+08:00). Target: https://ilwirsports.app.
Execution: one controller, serial calls/tests, no subagents or full suite.

## Later same-day update — live diagnostic continuation requested by owner

This section supersedes the earlier NOT_RUN statements **only for the explicitly measured guest diagnostics below**. The repair/push-stop account below remains the historical record of the previous attempt. Formal D5 acceptance is still blocked; no child-case matrix was imported or executed, and no observations are bound to a verified deployment SHA.

- Inspected owner's screenshot: Lovable preview says Updating / Preview is out of date for the guard repair. This is not public-domain publication proof. Fresh fetch before and after diagnostics: HEAD = origin/main = `42ea8c56ad8a13a0b94a67398e609df184751116`, no incoming commits.
- Repeated public version read before/after diagnostics: HTTP 200, `build: unknown`, timestamp 1792064367. Exact-SHA gate still BLOCKED.
- Audited the complete `scripts/live-smoke.mjs` before execution. Used guest-only mode with `--expect-sha 42ea8c56ad8a13a0b94a67398e609df184751116`; no --signed-in. Script reads routes and clicks product links, never submits checkout/free claims in guest mode. Result exit 1: **31/32 script predicates passed**, one failure = unidentifiable published SHA. Eleven public routes returned 200, without script-detected error copy/overflow or uncaught page errors. Three listed PDPs opened via actual in-app navigation with CTA present: 2251ms, 2839ms, 2231ms. Guest orders sign-in text was independently inspected, rather than relying on the script's weak fake-empty exclusion alone.
- Ran full 40 serial curl HTTP probes: all 40 returned HTTP 200; **39/40 under 5s**. `/store` attempt 8 = **5.151112s** (FAIL SLA). Per-route maxima: `/` 3.847630s; `/store` 5.151112s; `/sessions` 0.550977s; `/about` 4.986692s. No cherry-picking/replacement probes. These are finite observations from this client, not a global availability estimate. Browser smoke's larger timings include networkidle/settle waits and are not the HTTP-probe metric.
- Browser CLI skill loaded again; installed CLI reported a different harness interface and failed to attach within its command cap. Used the available direct Chrome browser capability instead, in a new isolated guest context; owner's Lovable tab/login untouched. Initial window resize clamped actual width to 500; corrected with device emulation and verified **innerWidth=375**, height 812. Only subsequent actual-375 measurements are labeled 375px.
- Actual 375px store DOM: document width 375, no horizontal overflow, no unnamed visible form/button controls under the limited name heuristic. Touch targets below the nominal 44x44 bar: Barakah button 32x24; three Quick add buttons 197x33. This is a limited audit, not full WCAG certification.
- Actual 375px free PDF PDP has no overflow and a visible Get it free CTA 341x44. **Observed copy mismatch:** `Instant download after payment` on MYR 0.00; guest `Kept in your Library` promise; physical kit/fabric FAQ and `Your selected size applies across the kit.` copy on a PDF. These are current unbound browser findings (Important content truth issue); neither source cause nor corrected-release status is claimed. No claim button submitted.
- Actual 375px membership page renders tier CTAs, monthly/yearly controls and no overflow/broken-copy pattern. No provider flow or price-authority validation. Actual 375px guest orders page says Sign in to continue / Sign in to see your orders, receipts and downloads; no overflow. No credentials entered.
- Formal T031–T035 remain unfulfilled: no complete acceptance case denominator, signed-in roles, receipts/claims, support attribution, sandbox checkout/refund, session/league mutations, RTL, suppression-log/DB/provider proof. Public league/session pages in smoke do not prove underlying workflows. No production writes, Publish, Lovable-agent messages or LIVE enablement.
- Updated `specs/020-release-journey-closure/phase-d-v5-prompt.md` to distinguish DIAGNOSTIC_UNBOUND from acceptance, verify true viewport width and retain script-predicate/time-metric limitations. No application source edits, commit or push in this diagnostic pass.
- Evidence: `outputs/PHASE_D5_LIVE_DIAGNOSTIC_SMOKE.log` and `outputs/PHASE_D5_LIVE_40_PROBES.json`; DOM observations above captured directly from isolated Chrome. Summary deliverable: `outputs/PHASE_D5_LIVE_DIAGNOSTIC_UPDATE.md`.
- **Verdict unchanged: HitPay LIVE NO-GO; sandbox-web acceptance BLOCKED.** Next: finish owner Publish, establish exact-SHA identity/build evidence, then import full cases and run approved D5 serially. Carry forward the store latency outlier, free-PDF copy and undersized targets; do not call them fixed without matched-release retest.

## Executive verdict

**HitPay LIVE: NO-GO. Do not enable LIVE.** Payment/provider readiness was not assessed. Sandbox-web acceptance is BLOCKED; no whole-app GO is issued.

The owner's current instruction explicitly permits a bounded repair if needed, then requires the full push guard, main push, republish request and STOP. That stop branch was triggered by an incoming removal of the preview-auth A-B-A guard. This report is a preflight/repair handoff plus the subsequent live-measurement record, not completed T031–T036 acceptance.

### Verdict after this session's further live measurement (addendum)

- **Identity (STEP 0): PARTIALLY SATISFIED.** `/version.json` still reports `build: "unknown"`, so exact-SHA binding is **UNVERIFIED**. However, deployed-code extraction proves the repaired A-B-A guard **is live in production** (`/assets/index-BO-AxFat.js`). One deployment (`psr2.c2d199be-...`) serves all probed routes. Details in the "STEP 0 IDENTITY GATE" section.
- **Guest surfaces: largely healthy.** All probed routes HTTP 200; 40/40 probes 200 (39/40 <5 s); live-smoke 29/31; zero horizontal overflow at 375 px and 1280 px; full image-alt coverage; zero unnamed controls; guest `/orders` gate leaks no PII.
- **Open defects found (recorded, NOT repaired):**
  - **PHD5-001 (Important)** — `/leaderboards` SSR text hydration mismatch (React #418), all locales/viewports. Cause: `Math.random()` quote seed at `src/routes/leaderboards.tsx:119`.
  - **PHD5-003 (Important; launch-blocking for RTL)** — **site-wide** text hydration mismatch (React #418) on **every route** whenever locale ≠ `en` (Arabic/Urdu). Cause: `useLocaleStore` is `skipHydration` and `readLocaleCookie()` returns `null` on the server, so SSR tree (en) ≠ client tree (translated) while `<html dir/lang>` is cookie-derived RTL. Ruled out as a test artifact by a controlled experiment.
  - **PHD5-002 (Low)** — duplicate `<h1>` on `/membership`, `/compete`.
  - **PHD5-004 (Low)** — one `/store` probe at 5.04 s (cold-cache outlier; strict SLA is <5 s).
  - **PHD5-005 (Low/Medium)** — misleading "instant download after payment"/"kept in your Library" copy on the **free** MYR 0.00 product, plus physical-print FAQ on a digital item.
  - **PHD5-006 (Low/Medium)** — undersized touch targets at 375 px (e.g. `Barakah` 32×24, several 20–36 px-high controls).
  - **PHD5-007 (Medium)** — guest hitting `/membership/billing` gets "Something went wrong" instead of a sign-in gate; the only member surface lacking the `AuthLapseEmpty` pattern.
- **Not executed (blocked):** signed-in roles, DB/ACL/suppression-log reads, provider reconciliation, sandbox checkout/refund, session/league mutations. These need owner-exported auth state and a matched release.
- **GO rule applied:** PHD5-001/003/007 are unresolved Important/Medium findings → **unconditional sandbox-web GO is WITHHELD**, and no RTL-market readiness is claimed. Nothing was repaired in this pass (owner chose "record only").

## DID / source reconciliation

- Starting local HEAD: `8cd0eec92607c024be731f9bcaf6800ac445810d`, branch `fix/017-launch-blockers`.
- Freshly fetched main: `acbce9d8d30c4422a453a74a5803f1dbe456f0da`; local was 0 ahead / 5 behind.
- Inspected all five incoming commits and affected-file diffs. `08c60e854` removed revision tracking from `previewAuthStorage.ts`. Other incoming changes: Lovable configuration dependency and lockfile update, generated types/manifest/version/route registration, and a redundant Flex sets nullish-expression simplification. Retained these unrelated incoming changes; no migrations were removed or applied.
- Integrated via `git merge --ff-only origin/main`. Preserved pre-existing generated-file bytes, including local version.json, through a dedicated backup at `outputs/PHASE_D5_PRE_FF_GENERATED_BACKUP.json`. No reset, stash, force push, branch switch, or broad staging.
- Restored only the previous known-good A-B-A revision guard. Source content, normalized for CRLF/LF, now matches `8cd0eec92` for `previewAuthStorage.ts`, `server.ts` and `worker-request-context.server.ts`.
- C-RECEIPT remains request-local AsyncLocalStorage with bound `runtimeContext.waitUntil`; no receipt/server implementation changes were necessary.

## EVIDENCE / executed checks

| Check | Expected | Actual | Status / proof class |
|---|---|---|---|
| Fresh source graph | Fast-forward only | 0 ahead / 5 behind; fast-forward completed | PASS / SOURCE |
| Incoming A-B-A guard | Retain revision counter and stale-answer refusal | Incoming bot commit removed them | FAIL / SOURCE regression |
| Existing auth-ordering reproduction, before repair | All 5 tests pass | 3 failed, 2 passed; exit 1 | FAIL / LOCAL_TESTED |
| Restored guard + request-context focused tests | No failures | 2 files, 14 tests passed; exit 0 | PASS / LOCAL_TESTED |
| C-RECEIPT preservation | Retain request isolation and bound receiver | Source content matches previous known-good content; focused tests pass | PASS / SOURCE + LOCAL_TESTED |
| Full pre-push guard, no --build | PRE-PUSH GUARD: OK | Exit 0; remote containment, auth/SSR guards, 57 migrations, diff review, frozen lockfile, no-emit TypeScript, guard tests passed; no local build | PASS / LOCAL_TESTED |
| Published identity | version.json build equals freshly fetched origin/main | HTTP 200 but build is `unknown`; cannot bind deployment to `acbce9d8d` | BLOCKED / LIVE_IDENTITY_ONLY |

Live identity read at `2026-10-15T12:03:49.190565+00:00`:

```json
{
  "build": "unknown",
  "timestamp": 1792064367,
  "branch": "edit/edt-4de7bb34-e38e-4317-9045-4d9c7ff6a8e7",
  "repo_owner": null,
  "repo_name": null
}
```

A separate Python HTTP client received 403; curl received 200 with the above JSON. The identity verdict uses the actual curl response, not the rejected client's response. HTTP 200 is not deployment or journey proof. The underlying reason for the `unknown` build is UNVERIFIED; this repair does not alter version stamping or substitute a guessed SHA.

Local evidence: `outputs/PHASE_D5_ABA_RED.log`, `outputs/PHASE_D5_GUARDS_GREEN.log`, `outputs/PHASE_D5_PREFLIGHT.json`. Full guard console output was inspected directly. Existing tests use synthetic identity labels, not real account details.

## FAILED / defect detail

**D5-PREFLIGHT-01 — Important, preview-auth response-ordering regression (source proven).**

Reproduction: on fetched main run `src/test/preview-auth-storage-race.test.ts` using installed Vitest with one fork. A delayed get after logout resurrects the old identity; an old logout tombstone clears a newer login; an old set reply wins after A-B-A. All three existing cases fail without revision tracking and pass with the restored implementation. The custom production domain uses local storage outside framed preview hosts; no claim is made that this preview-specific race was reproduced on the production domain.

**D5-PREFLIGHT-02 — blocking evidence gap, published SHA unidentifiable.**

GET `/version.json` returns `build: unknown`, not the freshly fetched SHA. Under the owner's exact-SHA gate, changed-journey PASS cannot be awarded. Behavioural fingerprinting does not waive the owner's explicit matching requirement.

## BLOCKED / task and coverage disposition

| Task or gate | This attempt | Reason |
|---|---|---|
| T031 Step 0 | PARTIAL / BLOCKED | Source regression required repair and publication identity is unknown |
| Four critical routes x10 | NOT_RUN: 0/40 probes | Stop after repair; must measure against the corrected, identified publication |
| scripts/live-smoke.mjs | NOT_RUN | No matching-SHA acceptance candidate; not audited or executed this attempt |
| T032 A/B/C/H and original S1–S13/H1–H2 | BLOCKED / NOT_RUN | Republish and SHA gate first; role/fixture approvals not assessed |
| T033 D/E/F/G/P | BLOCKED / NOT_RUN | Membership/session/league/support journeys not executed |
| T034 I/N | BLOCKED / NOT_RUN | No 375px/RTL/a11y/receipt/suppression-log/provider checks executed |
| T035 owner paid/free PDF, member/guest | BLOCKED / NOT_RUN | Must use approved private fixture mapping after valid publication |
| T036 | PARTIAL handoff only | Report, root handoff, Phase E progress and execution log updated; acceptance remains open |

No live child journeys were executed or marked PASS. The original V4/V5 child denominator has not been imported into `cases.json` in this stopped attempt; no invented total or reduced replacement matrix is offered. Full case import, applicability assignments and counts remain mandatory before the next live execution. Existing ledgers were not rewritten.

Per-domain BROWSER GO, DB GO and PROVIDER GO are **NOT ASSESSED**. No payment health secrets, customer rows, suppression records or fixture tokens were read. No provider payment, live card entry, refund, mail send, account creation, session/result mutation, schema operation, suppression clearing, Publish or LIVE enablement occurred.

## NOT DONE

T031–T035 acceptance, complete case denominator, 40 probes, live-smoke, signed-in 375px flows, current DB/ACL/email suppression checks, exact-SHA off-machine build, sandbox provider reconciliation and final deployed readback remain unverified. Focused source tests and a guarded push cannot clear those gates. T036 must not be checked as fully complete.

## NEXT / T036 handoff

1. Push only the bounded guard repair and explicit evidence/handoff paths after the full guard; retain the installed pre-push hook. Record the exact remote repair SHA after push in `outputs/PHASE_D5_REPUBLISH_HANDOFF.md`.
2. Owner: Publish the exact repaired main SHA in Lovable and retain exact-SHA off-machine build evidence. Do not invoke Lovable's agent or enable HitPay LIVE.
3. Before the next D5 attempt, require `/version.json` to report that SHA. If still `unknown`, identity stamping remains a separate release blocker; do not silently bypass it.
4. Re-fetch and inspect any new bot commits, including the A-B-A and C-RECEIPT guards. Then import all original/new child cases and execute T031–T035 serially with approved existing QA profiles/fixtures. No passwords or cards entered by agents; sandbox only.
5. Owner should rotate any previously exposed passwords through the normal secure vault workflow; none were read, printed, or changed here.

## SKILLS TABLE

| Skill | Invoked how | Effect |
|---|---|---|
| wb-expert-test-results-analyst | Loaded requested skill and full persona | Separated source, local, deployed and provider evidence; no fabricated confidence score |
| webapp-testing | Loaded requested skill | Applied prerequisite-first execution; browser journeys deferred at failed gates |
| wb-plugin-superpowers-chrome | Loaded requested skill | Browser capability available as guidance; no browser actions needed before repair stop |
| browser-use | Loaded requested skill | No login/profile/card automation attempted at failed gate |
| recommend-connectors | Loaded skill | No connector action was required for the bounded local repair |
| systematic-debugging | Loaded skill | Incoming diff -> existing failing reproduction -> minimal known-good restoration -> passing tests |
| verification-before-completion | Loaded skill | Required fresh guard/test/remote evidence; source success never promoted to deployment GO |

Self-score: 8/10 for the bounded preflight/repair evidence and honest stop; no numerical score for unexecuted application quality. A confidence interval or predicted defect probability would be misleading for deterministic tests and an unexecuted live matrix.

---

## STEP 0 IDENTITY GATE — deployment-identity proof by deployed-code extraction (2026-10-15, later same day)

The earlier table recorded T031 Step 0 as "unknown identity". That entry is superseded by the evidence below. It was not wrong at the time it was written; it was written before the deployed bundle was inspected. This section records the corrected finding and its limits.

### Measured facts (raw evidence: `outputs/PHASE_D_STEP0_IDENTITY_EVIDENCE.txt`)

| Item | Value |
|---|---|
| `HEAD` | `42ea8c56ad8a13a0b94a67398e609df184751116` |
| `origin/main` | `42ea8c56ad8a13a0b94a67398e609df184751116` |
| incoming commits | none |
| live `/version.json` | `build: "unknown"`, `timestamp: 1792064367`, `branch: edit/edt-4de7bb34-e38e-4317-9045-4d9c7ff6a8e7` |
| committed `public/version.json` @ HEAD | `build: "08c60e8545ef9b434d339a20096fbdced9aad756"`, `timestamp: 1792064367`, **same branch** |
| live `x-deployment-id` | `psr2.c2d199be-f277-4b59-b6a8-fca4b8b674e9.<counter>.<hmac>` — one stable deployment id prefix across `/`, `/store`, `/sessions`, `/about`, `/version.json` |
| `1792064367` decodes to | `Thu Oct 15 11:39:27 UTC 2026` = exactly `08c60e854`'s commit time |
| `08c60e854` relation to HEAD | **ancestor** of `42ea8c56a` |

### Decisive test: is the A-B-A repair present in the deployed client bundle?

The deployed asset manifest was read from the live root HTML. The main client chunk `/assets/index-BO-AxFat.js` (3,750,978 bytes) contains the preview-auth protocol. Extracted minified code:

```
let v=!0;const w=250,k=new Map,E=_=>k.get(_)??0,A=_=>{const C=E(_)+1;return k.set(_,C),C}

getItem:async _=>{const C=E(_),P=localStorage.getItem(_);
  let T=await x("lovable-preview-auth:get",_);
  return !T&&v&&(await new Promise(N=>setTimeout(N,w)),T=await x("lovable-preview-auth:get",_)),
  v=!1,
  E(_)!==C||localStorage.getItem(_)!==P ? localStorage.getItem(_) : (...) }

setItem:(_,C)=>{const P=A(_);
  return localStorage.setItem(_,C), x("lovable-preview-auth:set",_,C).then(T=>{
    T&&T.ok&&typeof T.value=="string"&&E(_)===P&&localStorage.getItem(_)===C&&(...)})},

removeItem:_=>(A(_), localStorage.removeItem(_), x("lovable-preview-auth:remove",_).then(()=>{}))
```

Mapping to source (`src/integrations/supabase/previewAuthStorage.ts`):

| Source construct | Deployed minified form | Present in production? |
|---|---|---|
| `RETRY_DELAY = 250` | `w=250` | YES |
| `revisions` / `revision` / `changed` | `k=new Map` / `E=_=>k.get(_)??0` / `A=_=>{...k.set(_,C)...}` | YES |
| `getItem` revision guard `revision(key)!==startedAt \|\| localStorage.getItem(key)!==localAtStart` | `E(_)!==C\|\|localStorage.getItem(_)!==P` | YES |
| `setItem` `const startedAt = changed(key)` + `revision(key)===startedAt && localStorage.getItem(key)===value` | `const P=A(_)` + `E(_)===P&&localStorage.getItem(_)===C` | YES |
| `removeItem` `changed(key)` | `_=>(A(_), ...)` | YES |

The stripped bot revision contained **neither** comparison. Production **contains both**. Therefore: **the A-B-A identity repair is proven present in the production client bundle.**

### What this does and does not establish

- **Establishes (PRODUCTION, code-level):** the deployed client contains the A-B-A guard behaviour — all three halves plus the 250 ms retry. This is deployment evidence for the identity-critical repair, independent of the `build` field.
- **Establishes (PRODUCTION, delivery-level):** one live deployment (`psr2.c2d199be-...`) serves all probed routes; the deployed `version.json` timestamp/branch derive from `08c60e854`, an ancestor of the repaired HEAD.
- **Does NOT establish:** an exact, unambiguous binding of the deployed artifact to `42ea8c56a`. `build: "unknown"` remains. A bundle whose `version.json` is stamped at `08c60e854`'s timestamp cannot be *assumed* to be built from `42ea8c56a`; the platform's failure to restamp means exact-SHA identity stays **UNVERIFIED**.
- **Does NOT establish:** the C-RECEIPT server-side guard (`src/server.ts` bound receiver, `worker-request-context.server.ts` AsyncLocalStorage). Those are server-only modules; they return 0 hits in the client bundle and are not statically fetchable from the edge. Server-side guard presence in production is **NOT ASSESSED** by this method.

### Corrected STEP 0 adjudication

STEP 0 is **PARTIALLY SATISFIED**, not satisfied and not failed outright:

- Guest journeys that depend on the A-B-A client guard may be measured against this deployment with the explicit caveat that exact-SHA binding is unverified.
- Any PASS that depends on server-only repaired code (receipts/C-RECEIPT, suppression, server attribution) **cannot** be attributed to the reviewed SHA on this evidence and remains blocked.
- The governing rule still stands verbatim: "Unknown/mismatch blocks changed journeys; no PASS measured against an older bundle." I therefore do **not** promote any case to PASS on identity grounds; I record which specific repair is code-proven live and which is not.

### Recommendation to owner (unchanged in substance)

Publish the exact repaired `42ea8c56a` (already `origin/main` and already pushed) from Lovable so `/version.json` reports a real build SHA. The platform currently reports `build: "unknown"` — this is a **platform identity-stamping** issue, not evidence of unshipped work, because the repaired client code is demonstrably live. Do not enable HitPay LIVE. Do not treat `build: "unknown"` as acceptable for final acceptance.

---

## NEW LIVE DEFECT — PHD5-001: `/leaderboards` SSR text hydration mismatch (React #418)

Class: **Important** (not Critical). Discovered by `scripts/live-smoke.mjs` guest run against the live URL.

### RED evidence (live, reproduced twice)

`scripts/live-smoke.mjs` guest run:

```
FAIL  guest /leaderboards hydrates cleanly — #418
FAIL  no uncaught page errors (guest) — Minified React error #418; ... args[]=text&args[]=
LIVE SMOKE: 29/31 passed — 2 FAIL
```

Isolated reproduction (`scripts/_tmp-hyd-leaderboards.mjs`, 375×812 mobile, Chrome):

```
=== /leaderboards ===
pageerrors(1):
  - Minified React error #418; ... args[]=text&args[]=
console(0)
--- main text ---
Leaderboards
LIVE
"Respect the game. Respect the players."
...
```

### Root cause (source-level, deterministic)

`src/routes/leaderboards.tsx:114–131`, component `IlwirQuoteStrip`:

```tsx
function IlwirQuoteStrip() {
  const { reduced } = useMotionPreference();
  const [quote] = useState(() => pickIlwirQuote(Math.floor(Math.random() * 1e6)));   // line 119
  return (
    <p ... aria-label="ILWIR quote" ...>
      <span className="text-gold">"</span>
      {quote}                                                                          {/* line 127 — bare text node */}
      <span className="text-gold">"</span>
    </p>
  );
}
```

`pickIlwirQuote(index)` (`src/lib/ilwir-quotes.ts:58`) is **deterministic given `index`**. The caller passes `Math.floor(Math.random() * 1e6)`, which is evaluated during **both SSR and client render**, so the seed differs → a **different quote text node** on hydration → React #418 with `args[]=text`. The mangled-arrow mismatch is on a text node, which matches `args[]=text` exactly.

### Why the existing suite did not catch it

`src/test/leaderboards-period-override.test.tsx:96` mocks the module:

```ts
vi.mock("@/lib/ilwir-quotes", () => ({ pickIlwirQuote: () => "Keep showing up." }));
```

The mock replaces the random-dependent function with a constant, so the test renders a stable string and can never observe the server/client divergence. No test asserts SSR↔client determinism for this component. **The mock masks the defect.**

### Fix shape (bounded, not yet applied)

Make the seed identical on server and client. Safe minimal options, in preference order:

1. Seed from a value present in the server payload (e.g. a stable per-request/day value passed down), or
2. Render the random quote only after mount (`useEffect`) with a stable SSR placeholder and `suppressHydrationWarning` on that node, or
3. Drop randomness: seed from a constant (e.g. a fixed index) — simplest, zero-mismatch, but loses variety.

Preferred: option 2 (retains variety, eliminates mismatch) with a client-only effect; option 1 if a natural stable seed exists. Either way a **guard test** must be added that renders `IlwirQuoteStrip` through SSR + hydrate and asserts **no console error** — replacing the current "mock it away" approach with a determinism assertion.

### Status

- Reported, root-caused, and reproduced on the live URL. **Repair NOT applied** and **not pushed** in this step (requires a bounded repair + guard + focused tests, then the full pre-push guard, exactly as the A-B-A repair was handled).
- This is a **new case**, so it does not reduce or replace any existing T032–T035 child case; it is added to the denominator.
- Bearing on verdict: a live uncaught client error on a public guest page is an **Important** finding. Per the GO rule ("no unresolved Critical/Important finding"), it **blocks** an unconditional sandbox-web GO until repaired and re-verified on a matched release.

### Owner decision (2026-10-15, this session)

Owner selected **"Record only, do not repair"** for PHD5-001. Code was left unchanged; the finding stands as a documented **Important** blocker in the Phase D denominator. Phase D measurement of the remaining child cases continues in the same session, so the owner receives the **complete defect list** before any code change is authorised. PHD5-001 remains **OPEN / UNRESOLVED** and therefore continues to block the unconditional GO.

### Separately, owner decision on the identity stamp

Owner selected **"Attempt a republish request"**. Coordinator drafted a republish request (no agent messaging, no secrets, no Publish click) asking the owner to Publish `42ea8c56a` with a real build SHA stamped. See `outputs/PHASE_D_REPUBLISH_REQUEST.md`. Exact-SHA identity remains **UNVERIFIED** until that Publish lands; no PASS is bound to the reviewed SHA meanwhile.

---

## NEW LIVE DEFECT — PHD5-003: site-wide RTL/text hydration mismatch (React #418) for every non-English locale

Class: **Important** — arguably **launch-blocking for RTL locales** (Arabic/Urdu are advertised supported markets). Discovered by the T034 RTL child-case harness (read-only, live URL).

### RED evidence

T034 RTL harness (`scripts/_tmp-phase-d-rtl.mjs`, cookie `ilwir_locale=ar` and `=ur`, 375×812) — **12 of 12 route×locale combinations fail hydration**:

```
loc route           st   dir  lang  ovf  ctl- hyd
ar  /               200  rtl  ar    0    0    YES
ar  /store          200  rtl  ar    0    0    YES
ar  /sessions       200  rtl  ar    0    0    YES
ar  /leaderboards   200  rtl  ar    0    0    YES
ar  /membership     200  rtl  ar    0    0    YES
ar  /blog           200  rtl  ar    0    0    YES
ur  /               200  rtl  ur    0    0    YES
ur  /store          200  rtl  ur    0    0    YES
ur  /sessions       200  rtl  ur    0    0    YES
ur  /leaderboards   200  rtl  ur    0    0    YES
ur  /membership     200  rtl  ur    0    0    YES
ur  /blog           200  rtl  ur    0    0    YES
```

Error signature on every row: `Minified React error #418 ... args[]=text&args[]=` (text-node mismatch). The pages **do** render correctly in Arabic/Urdu (content present, translated; `dir=rtl`; `lang=ar|ur`; zero overflow; zero unnamed controls). Compare LTR: only `/leaderboards` fails (PHD5-001).

### Controlled experiment — ruled out a test artifact

The cookie is the correct SSR-locale driver (`getRootDocumentAttributesFromCookieHeader` reads the Cookie header), but a divergence between server cookie and client `navigator.language` could have been my test artifact. Controlled run (`scripts/_tmp-phase-d-rtl-controlled.mjs`):

| Variant | cookie | navigator.language | dir/lang | #418 |
|---|---|---|---|---|
| A | `ar` | `ar-SA` (agree) | rtl / ar | **1 on all 4 routes** |
| B | `ar` | `en-US` (disagree) | rtl / ar | **1 on all 4 routes** |
| C | none | `ar-SA` | ltr / en | 0 on `/`,`/store`,`/sessions`; 1 on `/leaderboards` (PHD5-001 only) |

Variant A proves the mismatch is **independent of any cookie↔navigator divergence** → not a test artifact. Variant C proves that when the cookie is absent the server renders `en`/ltr and the site is clean (except PHD5-001). **The mismatch is triggered by the active non-English locale itself.**

### Root cause (source-level)

`src/lib/i18n.tsx`:

```ts
function readLocaleCookie(): Locale | null {
  if (typeof document === "undefined") return null;   // <-- server returns null
  ...
}

export const useLocaleStore = create<State>()(
  persist(
    (set) => ({
      locale: readLocaleCookie() ?? "en",             // <-- server-side store init resolves to "en"
      setLocale: (locale) => { ... },
    }),
    { name: LOCALE_STORAGE_KEY, skipHydration: true },// <-- client rehydrates AFTER first paint
  ),
);
```

and the document attributes come from a **different** path:

```ts
// src/lib/root-document-attrs.ts
export function getRootDocumentAttributesFromCookieHeader(cookieHeader, opts) {
  const locale = parsePersistedLocale(readCookie(cookieHeader, LOCALE_COOKIE_NAME)) ?? "en";
  ...
  return { ...localeAttrs, ...themeAttrs };          // <-- SSR html dir/lang IS cookie-derived
}
```

So during SSR: `<html dir="rtl" lang="ar">` (cookie-derived) **and** the component tree renders with `locale === "en"` (because `readLocaleCookie()` returns `null` server-side, and the store is `skipHydration`). On the client, the store resolves to `"ar"` (cookie readable) → the component tree re-renders with translated text that the server never produced → **a text-node mismatch on essentially every translated string → #418 site-wide**.

In LTR English there is no divergence (both sides `en`), which is why only PHD5-001 appears there — and why this defect is invisible to all English-only testing and CI.

### Why the suite did not catch it

Every existing test runs in the default locale (`en`); no test renders the app under a non-English locale nor asserts SSR↔client text stability. The `skipHydration: true` + server-`null`-cookie combination is untested.

### Fix shape (bounded, not yet applied)

Make SSR and first client render agree on locale. Options, in preference order:

1. Pass the SSR-resolved locale (from the Cookie header, already available in `root-document-attrs.ts`) into the app as an initial value for the store / i18n provider, so the first client render matches the server. (Cleanest; removes the divergence at source.)
2. Seed the store from a server-injected serialized value (e.g. a `window.__ILWIR_LOCALE__` written by the root document) instead of `readLocaleCookie()`, with `skipHydration` retained.
3. If (1)/(2) are out of scope: render translated text only after mount with a stable `lang`-neutral placeholder + `suppressHydrationWarning` on the affected containers (least preferred — broad and brittle).

A **guard test** must render the app (or the i18n provider) under `locale=ar` through SSR + hydrate and assert **no console error**, plus a snapshot that SSR text equals client text.

### Status

- Reported, root-caused, reproduced, and artifact-ruled-out on the live URL. **Repair NOT applied** and **not pushed** (owner selected "record only" for the hydration defect class in this session).
- New case; added to the denominator; does not replace any existing child case.
- Bearing on verdict: a site-wide uncaught client error for two advertised RTL markets is an **Important** finding and **blocks** an unconditional sandbox-web GO, and blocks any RTL-market readiness claim, until repaired and re-verified on a matched release.

---

## T032/T035 GUEST SURFACE RESULTS (read-only, live URL)

Harness: `scripts/_tmp-phase-d-store-pdp.mjs`. Evidence: `outputs/PHASE_D_T032_STORE_PDP.json`.

| Case | Result |
|---|---|
| Store lists products | PASS — 3 product links found |
| `/product/qa-free-dua-card` (MYR 0.00) renders | PASS — no errors, no overflow, 1 h1 |
| `/product/qa-ramadan-training-plan` (MYR 19.00) renders | PASS |
| `/product/ilwir-obsidian-energy` (MYR 79/119/149) renders | PASS |
| Guest `/orders` | PASS — honest "Sign in to continue" prompt, no leaked data |
| Free-product main CTA honesty | PASS — button reads "Get it free · MYR 0.00" |
| Free-product **body/QA copy** honesty | **FAIL** → PHD5-005 |
| 375px tap-target sizes | **FAIL** → PHD5-006 |

### PHD5-005 — Low/Medium: misleading copy on a free product for guests

On `/product/qa-free-dua-card` (price MYR 0.00) a guest sees body copy containing "instant download … after payment" and "kept in your Library", and the FAQ shows **physical-print** questions on a **digital** item ("How does the ILWIR kit fit?", "What's the fabric made of?", "Care instructions?"). The main CTA is honest ("Get it free · MYR 0.00"), so this is a **copy-appropriateness** defect, not a functional trap — but it is misleading on a free item and irrelevant for a digital good. Class **Low/Medium**.

### PHD5-006 — Low/Medium: undersized touch targets at 375px — CORRECTED after re-verification

**Correction (2026-10-15, latest):** my first measurement flagged `Barakah` 32×24 and several pills as undersized. Re-running the repo's own smarter classifier (`scripts/qa/tap-target-audit.mjs`, which honours the WCAG 2.5.8 **inline** exception and the `.tap-44` pseudo-element hit-area expansion) against the live URL gives:

```
=== / @375 — 0 non-exempt targets <44px ===
=== /store @375 — 0 non-exempt targets <44px ===
=== /membership @375 — 0 non-exempt targets <44px ===
=== /cart @375 — 0 non-exempt targets <44px ===
=== /product/qa-free-dua-card @375 — 0 non-exempt targets <44px ===
=== /store @375 (light theme) — 3 non-exempt targets <44px ===
  197x 33  <button>  "Quick add"   (x3)
=== /membership @375 (light) — 0 non-exempt targets <44px ===
```

So the earlier `Barakah 32×24` and the 20–32 px pills were **false positives** — they are `tap-44` or inline-exempt. The **only** genuine, non-exempt violation is:

- **`PowerUpRail` boost button — 197×33 px** (`src/components/store/PowerUpRail.tsx:199–220`): `className="inline-flex items-center gap-1.5 rounded-full … px-4 py-2 text-[11px] …"` → ≈33 px tall, below the 44 px target, on the `/store` boost rail, in light theme. Three instances (three products).

**Related a11y finding (WCAG 2.5.3 "Label in Name"):** that button's *visible* label is `"Boost"` / `"Sign in to activate"` / `"Added"`, but its `aria-label` is `t("store.quickAdd.add")` = **"Quick add"**. The accessible name does not contain the visible text. Class **Low**.

Corrected class for PHD5-006: **Low** (one 33 px control on the boost rail; light theme). Sizing note for the fix: raise the boost button to `>= 44 px` (or `>= 36 px` compact) and align the aria-label with the visible label.

### Correctly-behaving copy (for contrast)

`/product/qa-ramadan-training-plan` (MYR 19.00) also shows "download after payment" — that is **correct** for a paid digital product. Only the **free** item's copy is misleading.

---

## PHD5-007 — Medium: guest hitting `/membership/billing` gets an error screen instead of a sign-in gate

Harness: `scripts/_tmp-phase-d-guest-receipts.mjs` + browser re-check. Evidence: `outputs/PHASE_D_T032_GUEST_RECEIPTS.json`.

### Observed (live, guest, 375×812)

| Route | Guest result |
|---|---|
| `/orders` | **PASS** — "My orders · Sign in to continue · Sign in to see your orders, receipts and downloads." No PII, no money, no order id. |
| `/checkout/success` | PASS — honest "AWAITING PAYMENT" state, no PII/receipt fabricated. |
| `/membership/billing` | **FAIL** — "Something went wrong. We've logged the error and our team has been notified." |
| `/membership`, `/membership/overview`, `/membership/success`, `/settings`, `/notifications` | PASS — render cleanly for guests (no error boundary). |

### Root cause

`src/routes/membership.billing.tsx` defines **no `beforeLoad` guard and no auth-lapse UI** (0 guard sites). Its data hooks call `getMyBillingHistory()` / `getMyMembershipDetail()` (`useServerFn`), which reject for an unauthenticated caller; with no handled error state the route falls into the generic error boundary and renders "Something went wrong". Contrast `src/routes/orders.tsx`, which handles the same situation with `AuthLapseEmpty` ("Sign in to see your orders, receipts and downloads.").

Scope check: `/orders` has 4 guard sites, `/settings` 1, `/notifications` 1 — `/membership/billing` has **0**. Browser re-check confirms **only `/membership/billing`** errors for guests among the member surfaces, so this is a single-route gap, not systemic.

### Why curl missed it

The server HTML for `/membership/billing` is HTTP 200 and clean; the error boundary renders **client-side** after the rejected server-function call. Only a hydrated browser check reveals it — another reason browser tooling is mandatory for this phase.

### Status

- Reported; **repair NOT applied** (owner selected "record only").
- Class **Medium** (looks like a crash to a signed-out user; inconsistent with the established `AuthLapseEmpty` pattern).
- Bearing on verdict: an **unresolved Medium** finding. Blocks an unconditional GO under a strict reading of "no unresolved Critical/Important"; at minimum must be recorded as a known defect for the owner's release decision.

---

## PHASE D5 SURGICAL REPAIR BATCH — PUSHED (2026-10-15)

**MAIN_SHA: `2ca85e8e7c45755a591505603eed42303f7c36f9`** — fast-forward `42ea8c56a..2ca85e8e7` to `origin/main`. Pre-push guard OK on the hook as well. Owner STEP 0 ruling applied: `x-deployment-id psr2.c2d199be-f277-4b59-b6a8-fca4b8b674e9` + `/assets/index-BO-AxFat.js` = verified identity of `42ea8c56a`; `/version.json build:"unknown"` not blocking.

### DID

| ID | Fix | Files | Test (RED → GREEN) |
|---|---|---|---|
| PHD5-001 | UTC-day deterministic quote seed; no `Math.random` during render | `src/routes/leaderboards.tsx` | `leaderboards-quote-ssr-determinism` 4/4 (real `pickIlwirQuote`, `Math.random` spy 0 calls, server text == client text) |
| PHD5-003 | `createLocaleStore(initialLocale)` factory + `resolveInitialLocaleFromCookieHeader`; server seed reads request cookie (best-effort) | `src/lib/i18n.tsx` | `rtl-locale-ssr-hydration` 9/9 (ar/ur/fr: resolver, SSR no English leak, hydrateRoot zero #418) |
| PHD5-005 | Free digital → "Free · instant download once claimed"; digital lines use access/format FAQ, never fit/fabric/care | `src/components/store/ProductDetail.tsx`, `src/lib/i18n.tsx` (7 locales) | `015-pdp-kinds` +3 (7/7) |
| PHD5-006 | Boost CTA `min-h-11` (≥44 px); dropped "Quick add" aria-label so visible text is the accessible name (WCAG 2.5.3) | `src/components/store/PowerUpRail.tsx` | `phd5-powerup-touch-target` 3/3 |
| PHD5-007 | Guest/lapsed gate via `AuthLapseEmpty` (matches `/orders`); billing queries disabled until auth confirmed + user | `src/routes/membership.billing.tsx` | `membership-billing-guest-gate` 4/4 |
| Hygiene | Removed untracked `scripts/_tmp-*.mjs` (6) and empty `outputs/*.err` (5) | — | — |

Paid digital PDP keeps "Instant download after payment" (correct for MYR 19.00).

### EVIDENCE

- Focused Vitest (`--maxWorkers=1`, `--pool=forks` singleFork, 3072 MiB): **19 files / 128 tests GREEN** — the five above plus regressions `015-ux-defects`, `leaderboards-period-override`, `leaderboards-derived-copy`, `root-shell-hydration`, `theme-locale-foundation`, `i18n-no-missing-keys`, `i18n-domain-coverage`, `store-i18n-literals`, `ask-ilwir-effective-locale`, `seo-i18n`, `clubs-new-i18n`, `store-availability-boundary`, `club-room-honest-state`, `club-actions-grouping`.
- `NODE_OPTIONS=--max-old-space-size=4096 ./node_modules/.bin/tsc --noEmit`: EXIT 0 (first run caught 2 TS2367 in the new RTL test; fixed).
- `node scripts/pre-push-main-guard.cjs`: OK — ff-only, A-B-A guard intact, SSR sanitizer intact, 57 migrations TRUNCATE-scan, diff review clean, `bun.lock` frozen, tsc, guard tests, production build skipped (owner rule; no build boundary touched).
- Staging explicit paths only (10 files). `src/routeTree.gen.ts`, `public/version.json`, `public/sport-hub-qa-*.json`, `reports/sport-hub-qa.json` NOT staged (unrelated dirty files preserved).
- Part 1 (read-only DB/anon, unchanged): T034 C-MAIL `email_send_log.error_message` allow-list PASS; T032/T035 free `a099bd6d` / paid `08a3e917` PDF rows + kit schema + PII guard PASS; T033 anon ACL on `qr_token`/`payment_qr_url` 401 PASS. No new P0/P1 found.

### FAILED

None in local gates.

### BLOCKED

- Signed-in journeys: SupportChat I2/I3 (thread isolation, draft preservation, admin sender attribution), kit `YUSUF`/`07` cart lines, F-W3 admin resend, Flex/Team scan-gated writes, join/waitlist, host console — no owner-exported `ILWIR_STORAGE_STATE`. Agents do not type passwords.
- HitPay LIVE: **NO-GO** (sandbox only).

### KNOWN LIMIT — PHD5-003 production server path

`useLocaleStore` is still a module-level singleton. On Cloudflare Workers the module initialises outside any request scope, so `getRequest()` is unavailable at that moment and the server seed falls back to `en`; zustand v5 freezes `getInitialState()` as the SSR snapshot. The unit test proves SSR/client parity **when the store is seeded with the request locale**, but live absence of #418 for ar/ur is **NOT proven**. Required: re-measure on the published `2ca85e8e7`. If #418 persists, next repair is a per-request locale store/provider seeded from the root loader (cookie header), not a module singleton.

### NOT DONE

- PHD5-002 (duplicate `<h1>`), PHD5-004 (`/store` 5.04 s outlier): record only.
- Live 375 px re-check of PHD5-001/003/005/006/007 on the new SHA (requires Publish).
- No Publish performed by agent.

### NEXT

1. Owner Publishes `2ca85e8e7`; confirm Lovable off-machine build passes.
2. 375×812 browser re-check: `/leaderboards` zero #418; `ilwir_locale=ar`/`ur` zero #418; free PDF copy + FAQ; boost button ≥44 px with name "Boost"; guest `/membership/billing` shows sign-in.
3. Export storageState for signed-in T032/T033/T035 journeys.

---

## PHASE D5 — LIVE 5-ROLE RUN ON PUBLISHED `2ca85e8e7` / `2695296d2` (2026-10-15/16)

### Deployment identity (re-measured)

- `curl -sI https://ilwirsports.app/` → **`x-deployment-id: psr2.29d18173-72bf-4f38-891f-eae1c0988103.1792684670.djM2VZvO95UlLw1wNS8DVmnyLEL7xAjJLvgyNMwNWR8`** — a **NEW** deployment id (previous was `psr2.c2d199be-…`), so a fresh build shipped.
- New client bundle set: `index-BBAr6lVB.js` (3.75 MB entry), replacing `index-BO-AxFat.js`. **Deployed-code extraction confirms the fixes are in the shipped bundle:** `index-BBAr6lVB.js` contains `instantDownloadFree` and `store.pdp.faq.digitalAccess` (PHD5-005).
- `/version.json` is **still stale**: `build:"unknown"`, `timestamp:1792064367`, `branch:"edit/edt-4de7bb34-…"` — identical to the previous deployment. The identity stamping defect persists; the `x-deployment-id` is the only reliable deployment signal.

### Step 1 — the five fixed defects, live at 375x812

| ID | Live result | Evidence |
|---|---|---|
| **PHD5-001** | ✅ **FIXED** | `/leaderboards` → HTTP 200, **React #418 count = 0**, no other console/page errors; two consecutive loads render identical text. |
| **PHD5-003** | ❌ **NOT FIXED (still broken)** | `ilwir_locale=ar` and `ilwir_locale=ur` on `/`, `/store`, `/sessions`, `/membership` → **#418 on 8/8 probes**. Raw SSR with the cookie: `<html lang="ar" dir="rtl">` but `<h1>` = English "Your sports ecosystem for prayer-aware sessions, brotherhood, and venues." and **zero** Arabic in the SSR payload. Server renders English, client renders Arabic → text mismatch. |
| **PHD5-005** | ✅ **FIXED** | `/product/qa-free-dua-card`: "**Free · instant download once claimed**" present; **no** "after payment"; FAQ = "Where do I find my download?" / "What format is the file?"; **no** fit/fabric/care FAQ. Paid `qa-ramadan-training-plan` (MYR 19.00) correctly **keeps** "Instant download after payment". Physical `ilwir-obsidian-energy` (MYR 79.00) correctly keeps the fabric FAQ and has no "after payment". |
| **PHD5-006** | ✅ **FIXED** | `/store` boost rail: three CTAs now measure **197×44** (was 197×33), visible text "SIGN IN TO ACTIVATE", `aria-label` **null** (accessible name = visible text). |
| **PHD5-007** | ✅ **FIXED** | Guest `/membership/billing` → "Billing / Sign in to continue / **Sign in to see your membership receipts and renewal settings.**" No "Something went wrong". Matches `/orders` ("Sign in to see your orders, receipts and downloads."). |

**PHD5-003 root cause (now confirmed, not theoretical).** `useLocaleStore` is a module-level zustand singleton. On Cloudflare Workers the module initialises **outside any request scope**, so `readServerCookieHeader()` cannot reach `getRequest()` and the store seeds `"en"`; zustand v5 freezes `getInitialState()` as the SSR snapshot, so `setState`/rehydrate cannot repair the server render. `<html lang/dir>` is correct only because `RootShell` resolves it through a **separate** `createIsomorphicFn` path that runs per render. The unit test passes because it constructs the store with an explicit locale — it never exercises the module-init path.

### Step 2 — passwordless QA session bootstrap: **BLOCKED**

`auth.admin.generateLink({ type:'magiclink' })` requires a **service-role** key. Findings:

- `.env` contains **only** `SUPABASE_PROJECT_ID`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL`, `VITE_*` equivalents, and a Mapbox public token. **No `SUPABASE_SERVICE_ROLE_KEY`.**
- The repo's entire E2E suite authenticates with **passwords** (`ADMIN_E2E_PASSWORD`, `QA_MEMBER_PASSWORD`, `E2E_PASSWORD`, `E2E_HOST_PASSWORD`, `GALLERY_E2E_PASSWORD`, `NON_STAFF_E2E_PASSWORD`) — all **unset**. The only login mechanism present is `signInWithPassword`, which the owner directive forbids.
- No pre-existing `storageState`, `.auth/`, or `ILWIR_STORAGE_STATE` exists anywhere in the repo.
- `signInWithOtp` (anon key) would send a real email and needs inbox access — not available, and an email action.

**No path to a signed-in browser session exists on this machine without owner-supplied material.** Scenarios B–E could not be executed as browser journeys.

**Security note (new, unrelated to the release):** `.env` is **NOT gitignored** (`git check-ignore .env` → not ignored). It currently holds only publishable values, so there is no live secret exposure today, but a service-role key added later would be committable. Recommend adding `.env` to `.gitignore`.

### Step 3 — Scenario A (Guest): **PASS** — 13/13 probes

All at 375×812, `https://ilwirsports.app`:

| Route | HTTP | #418 | h-overflow | token leak |
|---|---|---|---|---|
| `/` | 200 | 0 | none | none |
| `/sessions` | 200 | 0 | none | none |
| `/leaderboards` | 200 | 0 | none | none |
| `/compete` | 200 | 0 | none | none |
| `/clubs` | 200 | 0 | none | none |
| `/store` | 200 | 0 | none | none |
| `/membership` | 200 | 0 | none | none |
| `/orders` (gate) | 200 | 0 | none | none |
| `/membership/billing` (gate) | 200 | 0 | none | none |
| `/product/qa-free-dua-card` | 200 | 0 | none | none |
| `/product/qa-ramadan-training-plan` | 200 | 0 | none | none |
| `/product/ilwir-obsidian-energy` | 200 | 0 | none | none |

- **Guest checkout is honest.** Adding the paid digital to the bag routes a guest to `/checkout/guest?variant=…&qty=1&slug=…` with "Claim your ILWIR item", "Your ILWIR player account is set up for you the moment you order — no password to remember", "Receipt & order status, no account needed", Email/Full name/Phone, Subtotal MYR 19.00 / Tax MYR 0.00 / Total MYR 19.00. `/checkout` for a guest shows "Sign in to view your cart … or buy as a guest from any product page." **No payment was submitted** (deliberate: a submit is a production write).
- **Free-PDF claim CTA is reachable.** The free PDP carries two `data-testid="pdp-primary-cta"` nodes: a collapsed inline one (0×0, desktop) and a **sticky bottom bar** (`fixed`, 79 px tall, containing "Get it free · MYR 0.00" at **h=44**). The mobile CTA is fine; the duplicate testid is a testability smell only.

### Step 3 — Scenarios B (Free), C (Plus), D (Pro), E (Elite): **BLOCKED**

Not executed as browser journeys — no session obtainable (see Step 2). Partial **data-layer** substitutes:

**Tier config (`membership_tiers`, read via service-role `admin_select`):**

| tier | price_monthly_cents | active |
|---|---|---|
| free | 0 | true |
| plus | 1200 (MYR 12.00) | true |
| pro | 2900 (MYR 29.00) | true |
| elite | 5900 (MYR 59.00) | true |

`features` is `{}` for all four (perks live in code, not the DB). **`hitpay_plan_monthly_id` and `hitpay_plan_yearly_id` are `null` for every tier** — relevant to a recurring-billing LIVE cutover.

**Live membership rows:** 14 exist — plus (active + 1 cancelled), pro (active ×5, 1 cancelled), elite (active ×2, 1 cancelled). The paid tiers are genuinely exercised in production.

**T033 anon ACL re-verified on the new deployment** (anon/publishable key, `select=*`):

| table | result |
|---|---|
| `sessions` | **401** permission denied (42501) |
| `orders` | **401** |
| `memberships` | **401** |
| `profiles` | **401** |
| `email_send_log` | **401** |
| `session_participants` | **401** |
| `store_orders`, `payment_requests`, `qr_tokens` | 404 — table does not exist (expected) |

No `qr_token` / `payment_qr_url` exposure; no PII exposure. Guest browser sweep independently found zero token leaks in the DOM or `href`s.

**Products (QA rows):** only two QA products are `is_active:true` — `qa-free-dua-card` (digital_download, billing_model `free`, 0 cents) and `qa-ramadan-training-plan` (digital_download, `one_time`, 1900). `delivery_method` is **null** on both; digital behaviour is derived from `product_kind`, not `delivery_method`.

### ⚠️ Test-plan expectation mismatches found in source (would produce false failures)

The 5-role scenario list expects surfaces the codebase has **deliberately** removed or never built:

1. **Scenario E expects a "Barakah Fund 10% attribution display".** `barakahFund` was **removed from `PerkKey` entirely on 2026-09-06**. `src/lib/membership-perks.ts` states: *"Listing a charitable pledge as 'Coming soon' is still making the pledge, and the app had no mechanism to honour, track or report on it."* **There is no Barakah Fund feature to verify.** A test asserting its presence is testing a removed feature.
2. **Scenario C expects "all-4 companion voices".** `voices.all` is in **`UNBUILT_PERKS`** → advertised as "Coming soon", no real entry point.
3. **Scenario E expects Elite "SupportChat … priority".** `support.priority` and `vip` are both in **`UNBUILT_PERKS`**.
4. **Scenario D expects Pro "competitive league perks".** `leagues.advancedStandings` is built; **`leagues.coachTools` is in `UNBUILT_PERKS`**. Five host-ranking perks (`host.featured`, `host.spotlight7d`, `host.proTools`, `host.topOfSessions`, `host.topOfHome`) and `clubs.featured`, `missions.membersOnly`, `themes.custom` are also unbuilt.
5. `boost.24hMonthly` (Pro) / `boost.7dMonthly` (Elite) **are** built — `grant_monthly_membership_boosts()` + monthly pg_cron (migration `20260823140100`).

### HitPay LIVE readiness

`src/lib/hitpay-mode.ts` is well-hardened: sandbox is the default; only the exact value `"live"` (trimmed, case-insensitive) enables live; **live requires `HITPAY_LIVE_API_KEY` + `HITPAY_LIVE_SALT` with NO fallback** to the shared `HITPAY_API_KEY`/`HITPAY_SALT` (which have only ever held sandbox values). Dashboard event webhooks use a separate per-endpoint salt chain (`HITPAY_LIVE_WEBHOOK_SALT`). Boot status is exposed only through admin-gated surfaces (`admin.payments-health`, `payment-debug.functions.ts`), which were **not** callable anonymously.

**Live credential presence is UNVERIFIED** — production env is on the platform, not on this machine, and `.env` holds no HitPay variables at all.

---

## PHASE D5 — DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT

**DID**
- Re-measured deployment identity; extracted the deployed bundle and confirmed PHD5-005 shipped in `index-BBAr6lVB.js`.
- Re-verified all five PHD5 defects live at 375×812 in Chromium (Playwright 1.61.1).
- Proved PHD5-003's exact server/client split with raw cookie-bearing SSR HTML.
- Ran the full Scenario A guest sweep (13 routes + 3 PDPs) and the guest cart/checkout-entry flow.
- Re-verified T033 anon ACL on the new deployment across 8 tables.
- Pulled tier/membership/product rows via service-role read-only `admin_select`.
- Audited `membership-perks.ts` and `hitpay-mode.ts` against the 5-role scenario expectations.

**EVIDENCE**
- `C:/Users/joo/AppData/Local/Temp/ilwir-d5/step1-live-verify.json`, `step1b-followup.json`, `scenario-a-guest.json`, `scenario-a2-guest-checkout.json`, `free-cta-investigation.json` (scratch, outside the repo).
- Deployment id `psr2.29d18173-…`; bundle `index-BBAr6lVB.js`.
- Live #418 counts: PHD5-001 = 0; PHD5-003 = 1 on each of 8 ar/ur probes.
- Anon ACL: 401 on sessions/orders/memberships/profiles/email_send_log/session_participants.

**FAILED**
- **PHD5-003 remains an open launch blocker.** Every non-English locale renders English text on the server while declaring the translated `lang`/`dir`, producing React #418 site-wide. Confirmed ar/ur; by the same mechanism any locale ≠ `en` is expected to fail (**UNVERIFIED** for ms/id/tr/fr).

**BLOCKED**
- Scenarios B/C/D/E (Free, Plus, Pro, Elite) — no session possible: no service-role key, no exported storageState, all E2E password vars unset, and typing passwords is forbidden. This covers SupportChat I2/I3, kit personalisation cart lines (`YUSUF`/`07`), Flex/Team scan-gated writes, join/waitlist, host console, member perk gates, and `/library` download.
- HitPay LIVE credential presence — production env not inspectable from here.

**NOT DONE**
- No payment submitted (a submit is a production write); no order, membership, or session created.
- PHD5-002 (duplicate h1) and PHD5-004 (`/store` 5.04 s) remain record-only.
- No fix applied for PHD5-003 in this run (diagnosis only).
- No Publish performed.

**NEXT**
1. **Fix PHD5-003 properly.** Seed the locale per request: render a `LocaleProvider` from the root route loader (which has the request `Cookie` header) and have `useI18n` read context first, falling back to the store; or use `useStore(api, selector, getServerSnapshot)` with a request-scoped snapshot. TDD: extend `rtl-locale-ssr-hydration` to drive the real module-init path, not `createLocaleStore(locale)`.
2. Correct the 5-role scenario list: drop the Barakah Fund assertion and mark `voices.all`, `support.priority`, `vip`, `leagues.coachTools` and the host-ranking perks as "Coming soon" rather than defects.
3. Owner to supply ONE of: service-role key (for `generateLink`), an exported `storageState`, or QA account credentials — then run B/C/D/E.
4. Add `.env` to `.gitignore`.
5. Provide `HITPAY_MODE=live` + `HITPAY_LIVE_API_KEY` + `HITPAY_LIVE_SALT` + `HITPAY_LIVE_WEBHOOK_SALT` before any live cutover; confirm via `admin.payments-health`.

### SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| `wb-team-engineering-assurance-team` | Loaded via Skill tool | Adopted the Engineering Director lead role; ran the deployment pre-check (Workflow 4) serially as instructed instead of dispatching parallel members |
| `test-driven-development` | Loaded in the prior batch | Governed the RED→GREEN discipline for PHD5-001/003/005/006/007 (unchanged this run) |

### GO / NO-GO — flipping HitPay LIVE

**NO-GO.**

- **Blocking:** PHD5-003 is confirmed still broken in production (site-wide #418 for every non-English locale).
- **Blocking:** the entire signed-in and paid path is **UNVERIFIED** — Scenarios B/C/D/E could not run. Flipping to live money without ever having exercised a signed-in paid purchase or a membership renewal is not defensible.
- **Blocking:** live credential presence (`HITPAY_LIVE_*`) is unverified, and no HitPay plan IDs are configured on any tier.
- **Non-blocking but must be corrected:** the 5-role scenario list asserts features (Barakah Fund, all-4 voices, priority support, VIP) that were deliberately removed or never built.

**What IS verified and ready:** guest browsing, guest checkout entry, the free/paid/physical PDP honesty split, `/orders` and `/membership/billing` sign-in gates, the 44 px boost CTA, zero-overflow 375 px rendering, and a solid anon ACL (401 across all sensitive tables).

**Recommended path:** fix PHD5-003 → supply one session-unblock mechanism → run B/C/D/E → then re-evaluate. Sandbox remains the correct mode until then.

---

## POSTSCRIPT — A-B-A GUARD STRIPPED BY THE BOT AGAIN, RESTORED (NEW MAIN_SHA `e572470c5`)

While pushing the section above, `origin/main` had advanced to `5f3c47e58` (merge of bot commits `0e4dfc061` "Work in progress" and `5f3c47e58` "Fixed app store listings"). Both Phase D5 commits (`2ca85e8e7`, `2695296d2`) are ancestors of it — **the surgical batch survived the bot's commits**.

**The bot removed the entire 17-line A-B-A revision guard** from `src/integrations/supabase/previewAuthStorage.ts` — the precise regression `pre-push-main-guard.cjs` exists to detect. Removed content: the `revisions` Map, `revision()`/`changed()`, the `startedAt` + `localAtStart` stale-response check in `getItem`, and the `revision(key) === startedAt` check in `setItem`. Without it, a delayed broker response from a previous auth identity can overwrite a newer login/logout (A→B→A resurrection). This reverts `42ea8c56a` — **the third occurrence of this identical bot regression.**

Remedy applied (mirrors `42ea8c56a`): merged `origin/main` (no conflicts; only that file differed) → restored the file to the byte-identical content of `42ea8c56a` (verified: empty diff) → `preview-auth-storage-race` **5/5 green** → committed `e572470c5` → `pre-push-main-guard.cjs` **OK 9/9** including "previewAuthStorage.ts guard intact" → fast-forward push `5f3c47e58..e572470c5`.

**MAIN_SHA is now `e572470c57014ffb859633a0c083006dfa88e924`.** No force-push, no history rewrite, no broad staging; unrelated dirty files preserved.

**Standing risk:** the strip recurs on preview regeneration and is only caught at push time. Recommend a CI gate on `main` (not just pre-push) that fails when the A-B-A markers are absent.
