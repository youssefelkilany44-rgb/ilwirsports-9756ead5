# Spec 007 — Launch Readiness Programme — Final Report (T070)

Date: 2026-10-30 · Branch `work/ms-1028` · Worktree `w-ms-1028`
Task rows: **78 done / 11 open** of 89.

---

## DID

### This session (5 commits, `fd1b59af6` → `bbd893df4`)

1. **T020 — full guides for 65 admin surfaces.** 100 of 106 admin surfaces now
   carry `guideStatus: "full_guide"`; `not_started` is **0**. Each fills all seven
   C2 clauses from the route file and the server module it calls. `notifications`
   was recorded as an exclusion rather than written as filler — it is a
   redirect-only layout parent.
2. **T051 — the JSX layer of the seven tabs.** 80 keys × 7 locales in
   `tabs-shell.ts` and `tabs-profile.ts`, including every `aria-label`, `title`
   and `alt`. `TabErrorFallback` was itself fully hardcoded and now takes a
   `labelKey`.
3. **T061 — public crawlability.** Five public routes reachable and crawlable
   signed out, with a nonsense-path 404 as the control.
4. **T062 — structured data, sitemap, canonicals.** Sitemap index + child urlset
   served as `application/xml` over GET; canonicals on five public routes; `/play`
   JSON-LD carries Organization / MobileApplication / Offer / FAQPage / Country and
   **no** `aggregateRating` / `ratingValue` / `reviewCount`.
5. **T053 — RTL at 375px (partial).** Five of seven tabs measured clean at a real
   375 × 812 × 3 viewport with `dir="rtl"`; bottom nav correctly mirrored.

### Earlier in the programme (8 commits, `3e26c896c` → `6a273e3c2`)

Metric-scope predicate so orphans never count as players; one canonical OVR; XP
copy pinned to the locked engine; FR-040 e2e-share gate; T013/T015/T018/T021/
T022/T041/T042/T064/T071/T072 closed with evidence.

### A finding that changes every earlier test number

**`npx vitest` resolves 2.1.9 from the repo root while the project pins 3.2.7.**
`@testing-library/jest-dom/vitest` does not register its matchers under 2.1.9, so
suites failed with `Invalid Chai property: toHaveTextContent`. Every "41 failed
files / 83 failed tests" figure recorded earlier was taken with the wrong binary.
Run `node ./node_modules/vitest/vitest.mjs`. Under 3.2.7 the cited suites are
green.

---

## EVIDENCE

| Gate | Result | Command |
|---|---|---|
| TypeScript | **exit 0** | `node ./node_modules/typescript/bin/tsc --noEmit` |
| Admin guide clauses | **103/103** | `vitest run src/test/admin-guide-clauses.test.ts` |
| Registry inventory | **5/5** | `vitest run src/test/admin-registry-inventory.test.ts` |
| Admin resolvers | **6/6** | contextual + fallback |
| Globe / funnel guards | **21/21** | |
| i18n domain structure | **10/10** | 80 new keys × 7 locales, disjoint, ≤700 lines |
| i18n accessible names | **5/5** | |
| Tab-adjacent suites | **100/100** | 10 files incl. `full-app-a11y-scan`, `error-internals-gate`, `022-c3-profile-help-legal` |
| Spec consistency | **OK** | `node specs/007-launch-readiness-programme/analyze.mjs` |

**Live probes (local dev server, 2026-10-30):**

- `/`, `/play`, `/sessions`, `/clubs`, `/deen` → **200**, signed out, each with a
  production canonical. Control `/definitely-not-a-route-xyz` → **404**.
- `GET /sitemap.xml` → 200 `application/xml`; `GET /sitemap-pages.xml` → 200.
- RTL at 375: `documentElement.scrollWidth == clientWidth == 375` on five routes;
  nav `x` runs 321 → 57 (right to left).

Evidence files: `evidence/t020-surface-guides.md`, `evidence/i18n-gaps.md`,
`evidence/public-crawlability.md`, `evidence/seo-audit.md`,
`evidence/rtl-audit.md`, `registry-inventory.md`.

---

## NOT DONE

**Nothing was deployed, pushed, or migrated.** A push is not a deploy; no push
happened either.

| Row | State | Exact gate |
|---|---|---|
| T051 | **Partial** | JSX layer done. **121 code-level literals** remain (profile 71, index 16, deen 16, store 11, sessions 3, chats 2, clubs 2) — strings in variables, ternaries and toasts. |
| T053 | **Partial** | `/chats` and `/profile` redirect to `/login` signed out, so their RTL layout is **unmeasured**. |
| T066 | **Not started** | Light-mode parity needs a design pass per route and per state; only measurement would be honest, and it was not done. |
| T074–T077, T079 | **Blocked** | Need a deployed build plus a second account / real fixtures. |
| T078b | **Blocked** | HitPay sandbox merchant has no webhook URL configured (owner-gated). |
| T080 | **Blocked** | Prayer-time parity needs e-Solat comparison for a resolved zone. |
| T086 | **Blocked** | Needs a deployed URL; TestSprite rejects localhost. |

Also unapplied: migrations `20261026170000`, `20261028100000`, `20261028110000`,
`20261028130000`, `20261029120000`, `20261030100000_product_parcels`. The ILWIR
MCP is absent from this environment, so no migration or live-data step could run.
REST, scraping or the public site were **not** substituted for it.

Every new admin guide is `evidenceStatus: "source_read_only"`. A full guide is not
a claim the surface was exercised.

---

## NEXT

1. **Unblock the ILWIR MCP**, then apply the six migrations and re-run the
   live-proof rows. Nothing else moves the blocked half.
2. **Finish T051**: the 121 code-level literals, starting with `_tabs.profile.tsx`
   (XP reason labels, toast bodies, weekly-plan narrative, density toggle).
3. **T053**: measure `/chats` and `/profile` with a real signed-in session; fix
   `/login` rendering English under `dir="rtl"` and the English nav `aria-label`s.
4. **T066**: light-mode parity per route and per state (empty / loading /
   restricted / failed / success), 375px first.
5. **Deploy**, then re-probe the production domain for T061/T062 — local 200s do
   not prove the custom domain.
6. Replace the `npx vitest` habit with `node ./node_modules/vitest/vitest.mjs`
   in every script and doc that runs tests.

---

## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| *(none)* | No `Skill` tool was loaded in this session. | — |

Work this session was done directly: source reading, TypeScript edits, vitest
runs, curl probes, and CDP measurement. No skill is claimed because none was
invoked. The Spec Kit **law** was followed by hand (full chain already complete
for spec 007; this session executed the remaining `implement`/`converge` rows).

---

## SELF-SCORE: 6 / 10

**Justification.**

Earned:

- Two of the three large remaining rows (T020, T062) closed with evidence that
  survives re-reading, and two more (T061, T053) materially advanced with live
  measurement rather than assertion.
- A guard that encoded the *pre-completion* state was found and replaced with a
  strictly stronger one — the programme can no longer "pass" by leaving work
  undone, nor fail by finishing it.
- The vitest version split was found and reported; it invalidates earlier failure
  counts and would otherwise have sent the next agent chasing phantom breakage.
- Every claim above carries a command or a measurement. Nothing was pushed or
  deployed, and the report says so.

Not earned:

- **T051 is a third done, not done.** 121 code-level literals remain, and the
  honest count only appeared because a second scanner was written after the first
  one under-reported.
- **T053 covers 5 of 7 routes.** Two are auth-gated and I could not sign in.
- **T066 untouched.** Light mode is still whatever it was.
- **7 of the 11 open rows are blocked on infrastructure**, not on effort — but they
  are still open.
- The 65 new guides are `source_read_only`. None was verified against live data,
  so the strongest claim available is "the guide matches the source".

A 6 is what a reader can verify: real work, honestly bounded, with the gaps named
in the same document that claims the wins.
