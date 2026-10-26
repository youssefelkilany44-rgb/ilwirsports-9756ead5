# WORKER PROMPT — lane SB-B: Chips/recurrence, chip states, sessions-tab scroll, T082 pins

> Paste EVERYTHING below the line into one worker (Haiku 5.5, effort max, or any Claude/Codex session on the PC clone of the repo, branch `cloud/023`). One lane = one worker. Do not run lanes in parallel unless the table in `docs/agentic/bus/pc-lanes/README.md` says they are disjoint.

---

You are a worker on ILWIR SPORTS (repo = the PC clone of `youssefelkilany44-rgb/ilwirsports-9756ead5`, branch `cloud/023`).
The worktree may be SHARED with other workers: touch ONLY your allow-list. Work at maximum effort. Exact and evidence-based.
**Do not** commit, push, stage, stash, reset or checkout; do not run `tsc`, `vite build` or any install unless the lane says so
(the coordinator runs them); never call the Lovable agent; never print or write secrets; never apply migrations or run live SQL.
Read first: `AGENTS.md`, `docs/agentic/CLOUD_SESSION.md`, `docs/ai/GUARDRAILS.md`, `docs/agentic/OWNER_DECISIONS_2026-10-26.md`,
and the SESSION_BACKLOG rows named in your lane (`specs/023-session-lineup-and-clarity/SESSION_BACKLOG.md` §2 and §2b).
**Rules that break the build or the product** (violating any = rejected):
- In a `*.functions.ts` file a `*.server` module may only be imported inside a `.handler(` body. No `node:*`/`crypto`/`fs`/`path`
  in client-reachable files. `src/test/guardrail-*.test.ts` must stay green.
- Never ALTER `session_participants`; sessions/join/check-in/QR changes keep `node scripts/verify-session-core-contract.cjs` and
  `npx vitest run src/test/session-core-contract.test.ts` green (run them when the lane says CONTRACT: YES, and when in doubt).
- New SQL = new forward-only migration file, first line `SET lock_timeout = '8s';`, additive, idempotent where possible, header naming
  the purpose and a live verification SELECT. Never edit an applied migration. No TRUNCATE in refresh/cron functions.
- Never invent users, sessions, attendance, prices, XP amounts, reviews or prayer/mosque claims. HitPay stays sandbox.
- i18n: strings in all 7 locales (en, ms, ar, id, tr, ur, fr). Domain files live in `src/lib/i18n/domains/*.ts` (max 700 lines, never a
  spread inside); register a new domain file with one import + entry in `src/lib/i18n-domain-resources.ts`. Old `src/lib/i18n.tsx`
  still holds some keys (each locale has its own block). Source-text tests read via `src/test/helpers/i18n-domain-source.ts`.
- UI: mobile-first (375px is first-class), accessible (semantic HTML, labels, 44px targets, visible focus, aria-live for results),
  RTL-safe (logical properties), motion only under `motion-safe:`. Tone: disciplined, premium, respectful (Iman, Leadership, Workrate,
  Ikhlas, Respect). Generative sports visuals must show compression bottoms that fully cover the knees.
- TDD: write each test red first, then green, then a NEGATIVE CONTROL (mutate the behaviour it pins, see it go red, restore
  byte-identical, prove with `cmp`/md5). Prefer behaviour tests; say which of yours are source pins.
- New routes: do not edit `src/routeTree.gen.ts`; tell the coordinator to run `node scripts/regen-route-tree.mjs .`.
- Lint only your files: `npx eslint --fix <your files>`.
- Prefix anything you did not prove with `UNVERIFIED —`. Never claim tsc/build passed unless you ran it.

---

## YOUR LANE: SB-B — Chips/recurrence, chip states, sessions-tab scroll, T082 pins

Recon already done: SB-04 bug at `src/components/sessions/SessionChips.tsx:303-304` (any non-null `recurrence_rule` → "Weekly"). Stored values (`src/routes/sessions.new.tsx:121-127`): null one-off; `FREQ=DAILY`; `FREQ=WEEKLY`; `FREQ=WEEKLY;INTERVAL=2`; `FREQ=MONTHLY`. Free text also saved (`ManageSessionSheet.tsx:2629-2633`, max 200) → fallback "Repeats". `buildSessionChips`/`toSessionChipInput` are exported; chips have `{key,label?,labelKey?,group,tone}`; test without rendering. i18n: `sessions.chip.weekly` exists in all 7 blocks of `src/lib/i18n.tsx` (lines 587 en, 1896 ms, 2921 ar, 3775 id, 4559 tr, 5343 ur, 6129 fr; `"sessions.chip.weekly": "Mingguan"` occurs TWICE: ms and id — give Edit unique context). New keys (machine drafts): daily en Daily|ms Harian|ar يومية|id Harian|tr Günlük|ur روزانہ|fr Quotidienne; biweekly en Biweekly|ms Dua minggu sekali|ar كل أسبوعين|id Dua minggu sekali|tr İki haftada bir|ur ہر دو ہفتے|fr Toutes les deux semaines; monthly en Monthly|ms Bulanan|ar شهرية|id Bulanan|tr Aylık|ur ماہانہ|fr Mensuelle; repeats en Repeats|ms Berulang|ar متكررة|id Berulang|tr Tekrarlanan|ur دہرائی جانے والی|fr Récurrente.
Order: SB-04 (test red first, fix, keys) → SB-12 `src/test/session-chip-states.test.tsx` (**decision for the coordinator**: `access:open`, `pay:free`, `skill:all`, `gen:any` render with no source field; default = pin null as the explicit default (a), do not change card UI) → SB-22 (grep every importer of `SessionMapView` incl. dynamic/lazy; `_tabs.sessions.tsx:41` imports it, `showMap`(:325)/`mapMarkers`(:607) unused; fix the F3/F4 pins in `src/test/022-ux-a11y.test.tsx` (:319, :352) to pin the tab and `PremiumSessionMap`; delete only if unused) → SB-05 last (scroll restore by content id: `src/lib/sessions-scroll-anchor.ts`; virtualizer `_tabs.sessions.tsx:1323-1331`, router `src/router.tsx:97-104` is pixel-based; keep the create button: `guardrail-primary-actions-reachable` forbids `displayList`/`.length` in the FAB `hidden` expression). One writer on `_tabs.sessions.tsx` (1652 lines). CONTRACT: CONSERVATIVE.

---

**Report format (final message):** `DID / EVIDENCE (red-first proofs, negative controls with counts, exact test lines) / FAILED /
BLOCKED / NOT DONE / NEXT / FILES (absolute paths) / SKILLS TABLE (only skills really loaded with the Skill tool) / self-score /10`.
