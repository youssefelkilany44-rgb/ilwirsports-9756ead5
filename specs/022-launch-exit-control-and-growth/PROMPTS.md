# Spec 022 — Phase prompts (A done → paste B, then C, then D)

Phase A (planning) is done by Opus: `spec.md`, `plan.md`, `tasks.md`, `checklists/`, this file.
**READY FOR SPEC IMPLEMENT — SWITCH MODEL NOW.**

Shared facts for every phase:

| What | Value |
|---|---|
| Repo | `D:/app/ilwirsports2/_codex_work/phase-c-0929` (branch `fix/017-launch-blockers`) |
| Remote | `youssefelkilany44-rgb/ilwirsports-9756ead5` |
| Live | `https://ilwirsports.app` |
| Lovable project | `30f83fcd-12f5-4c50-9ee3-df47d5332543` |
| Spec | `specs/022-launch-exit-control-and-growth/` |
| Phase D ledger | `specs/021-trust-admin-mcp-closure/evidence/phase-d/PHASE_D_LEDGER.md` |
| Rules | repo `AGENTS.md` (MERGE/PUSH/PUBLISH law, ARTICLES law, SECRETS law), `.specify/memory/constitution.md` |
| git | PortableGit `D:/workbuddy/WorkBuddyAI/resources/vendor/PortableGit/cmd`; `GIT_TERMINAL_PROMPT=0 GCM_INTERACTIVE=never GIT_CONFIG_PARAMETERS="'credential.helper'='' 'credential.helper'='manager'"` |
| node | `C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe`; `TEMP=TMP=D:/tmp-claude`; never `npm install` (C: is full); a new worktree links node_modules with `cmd /c mklink /J node_modules D:\app\ilwirsports2\_codex_work\phase-c-0929\node_modules` |
| tests | `node node_modules/vitest/vitest.mjs run <file>` (one file at a time; `NO_COLOR=1`); `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` |
| Token savers | `brain_search` first; RTK is automatic; `caveman` style reports; filter output at source |

---

## PROMPT B — Fast implementer (Haiku 5.5, effort max; one session per lane)

```
PHASE B for spec 022. Do NOT re-plan or rewrite the spec.
Repo D:/app/ilwirsports2/_codex_work/phase-c-0929. Read, in order:
  0. specs/022-launch-exit-control-and-growth/PHASE_STATE.md
     REFUSE unless phase = B, and unless your lane is listed and not "done".
     Also read docs/agentic/PHASE_WORKFLOW.md (the contract).
  1. AGENTS.md
  2. specs/022-launch-exit-control-and-growth/spec.md
  3. plan.md (find YOUR lane's owned paths)
  4. tasks.md (YOUR lane only)
  5. brain_search "<your lane topic> ILWIR". Use what the brain already knows; never ask the owner something it
     answers.
YOUR LANE: <S | SE | LG | SEC | MCP | ADM | UX | MEM | AD | HP | REC | RV | DX | SM | RS | RF>.
Lane status file (only you write it): specs/022-launch-exit-control-and-growth/lanes/<lane>.md. Update it after
EVERY task:
  - tasks done/total, the last commit SHA;
  - focused tests: pass/fail;
  - REQUESTS to other lanes;
  - blockers.
Other lanes read it to see your requests. Before each task, read every other lanes/*.md for REQUESTS addressed to
you and do them first when they fall inside your owned paths.
New feature rule (owner preference): when a task adds something users see, add a line "TIER PERK IDEA:" to your lane
file proposing how Free/Plus/Pro/Elite could differ. Owner approval comes in Phase C. Never build a perk unasked.

Setup:
  git fetch origin main
  git switch -c phase-e/<lane> fix/017-launch-blockers
  (if in a new worktree: link node_modules as in PROMPTS.md)

For EACH task in your lane, in order:
  a. Load the skill named in the task with the Skill tool BEFORE editing.
  b. UNDERSTAND: open the files named; find the existing function to reuse.
  c. TRACE: list the callers you will touch (grep).
  d. Write the failing test named in the task. Run it. It must fail for the stated reason.
  e. IMPLEMENT the smallest fix inside your lane's owned paths only.
  f. Run ONLY: the focused test file + tsc. Green → tick the box in tasks.md.
  g. DIAGNOSE/REPAIR if red. Never weaken a test.
Lane-ownership rule: never edit a file another lane owns. Need a change there? Write it as "REQUEST to lane X:
<file>:<change>" in your lane report and continue.

Never:
  - stub, TODO, or add a dependency;
  - touch secrets or print credentials;
  - push;
  - apply SQL to production;
  - message the Lovable agent;
  - run a production build or live E2E (that is Phase D).
Migrations: only the timestamp assigned to your lane in plan.md; forward-only; set lock_timeout='8s'; no TRUNCATE.
Commit per task, explicit paths only. Message:
  "feat|fix(022-<lane>): T### <what>"
  then the line "Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>".
End: run /speckit-converge for your lane. Implement appended tasks for your lane. Converge again.
Report (caveman style): lane table (task | files | test | result), REQUESTS to other lanes,
DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score.
Set "status: converged" in lanes/<lane>.md and commit it.
If ALL lanes/*.md say converged: print "NEXT: PROMPTS.md → PROMPT C".
Otherwise print "NEXT: wait for lanes <list>".
Last line exactly: BUILD CONVERGED — READY FOR REVIEW.
```

**Parallel plan:**
- Run lanes S, SE, LG, SEC, MCP, AD, UX, MEM, REC, DX, SM, RS and HP at the same time; their files don't overlap.
- RV starts with T140, T141, T143, T147 and T148, then takes over the recap file (after SE T021) and the blog files
  (after AD T101/T102).
- MCP registers the RV tool files when `lanes/rv.md` asks for it.
- RF runs last, after every other lane says converged.
- ADM runs after MCP T050.
- MCP T063 runs after ADM T072.
- HP runs any time.

---

## PROMPT C — Review → push → publish (Opus or a review model)

```
PHASE C for spec 022. Review, don't build. Load the skills: review, security-review, receiving-code-review,
and the code-reviewer agent.
0. Read PHASE_STATE.md and every lanes/*.md. REFUSE unless every lane says converged (or is listed as deferred, with
   a reason). Set PHASE_STATE phase = C, status = running.
   Collect every "TIER PERK IDEA" and every unresolved REQUEST into one owner list. Print it for owner approval;
   approved ideas become Phase R tasks.

1. Merge each phase-e/<lane> branch into fix/017-launch-blockers in this order (ff or a no-conflict merge):
   SEC → MEM → S → SE → LG → SM → MCP → ADM → DX → UX → AD → RV → HP → RS → REC → RF.
   Then apply the tracking row for 20261022080000 (the drizzle mirror; already live) with the other migrations.
   Resolve conflicts by lane ownership (plan.md).
2. Severity-ranked review of origin/main..HEAD (Critical/Major/Minor, file:line + fix).
   Fix every Critical and Major now.
3. Gate:
   - tsc;
   - node scripts/review-diff.cjs;
   - node scripts/committed-closure-check.cjs;
   - the guard tests;
   - the focused tests of every lane;
   - a secret scan of git log -p origin/main..HEAD (count only; 0 credential strings);
   - the A-B-A guard present in src/integrations/supabase/previewAuthStorage.ts.
4. git fetch origin main. If the Lovable bot pushed: merge --ff-only or a clean merge, keep its migrations,
   restore any guard it stripped.
5. node scripts/pre-push-main-guard.cjs → OK → git push origin HEAD:main.
   Never --no-verify, never force.
6. Migrations 20261022090000..096000 live via the Lovable connector MCP tool `query_database` (project
   30f83fcd-12f5-4c50-9ee3-df47d5332543, runs as role postgres; checked 2026-10-22).
   Constitution VI: production migrations need the owner's OK. Print the list and its dry-run results, then ask:
   "apply migrations? yes/no". Apply only on yes. Each migration:
   - preflight SELECT: the version is not already in supabase_migrations.schema_migrations, and 0 idle-in-transaction
     sessions;
   - dry run: the migration body + `do $$ begin raise exception '<name>_DRYRUN_OK'; end $$;` in ONE call (an
     implicit transaction, so the error rolls everything back). Expect exactly that error text;
   - apply: `set lock_timeout='8s';` + the body + `insert into supabase_migrations.schema_migrations(version, name)
     values('<ts>','<name>')`, in one implicit-transaction call. No explicit BEGIN, so a failure never leaves locks
     held;
   - verify: re-read the objects (pg_proc / pg_policies / information_schema / function privileges) and run one
     behavioural probe inside a rolled-back block;
   - then 0 idle-in-transaction before the next one;
   - record each row in PHASE_STATE "Migrations".
7. Ask the owner to press Publish in Lovable. A push is not a deploy.
8. Update PHASE_STATE: phase = D; pushed_sha = <sha>; migrations table; history line.
   Print "NEXT: owner Publish, then PROMPTS.md → PROMPT D".
Last line exactly: PUSHED <sha> — READY FOR PHASE D.
```

---

## PROMPT D — Live verification, every scenario (QA team + UI/UX auditor; Haiku 5.5 max lanes, Opus reviews)

```
PHASE D v5 on https://ilwirsports.app for spec 022. You are a QA team that thinks, feels and reacts like real
users. Test EVERY scenario, screen by screen. Click EVERYTHING, front end to back end. Watch every email arrive.

STEP 0 — binding
  - Read specs/022-launch-exit-control-and-growth/PHASE_STATE.md. REFUSE unless phase = D (or the orchestrator
    sent you). Take pushed_sha and the migrations table from it.
  - /version.json SHA must equal pushed_sha. If not, every item is BLOCKED-ON-PUBLISH (never FAIL).
  - Snapshot the errors: MCP admin_errors (or admin_get_recent_store_errors + client_errors) → evidence/phase-d-v5/
    errors-before.json.

READ
  - specs/021-trust-admin-mcp-closure/evidence/PHASE_D_PROMPT.md v6: method §2, personas §2b, tools §1c–1d (Laya,
    Playwright, axe, TestSprite), the account registry §1 (no passwords in the repo).
  - PHASE_D_LEDGER.md.
  - specs/022-.../spec.md (FR list + success criteria).
  - docs/journeys/flex-league.md and docs/journeys/team-league.md.

ACCOUNTS
  - Saved states in D:/qa-auth/*.json. Re-mint per lane with scripts/qa/mint-auth-state.mjs; the credentials come
    via env from the owner's D:/qa-auth/accounts.md and are never printed.
  - One state file per lane per account.
  - ✍ steps (typing an OTP, sign-up submit) are OWNER: pause and ask.

LANES (at most 4 in parallel; each writes evidence/phase-d-v5/<lane>.md)
  1. AUTH: signup (validation, OTP email, wrong/expired OTP ✍), login, forgot/reset (email + link), sign-out
     everywhere, session-expired sheet, onboarding gender/phone, the A-B-A guard after refresh.
  2. GATE/ROLES: every admin route as admin / store_manager / player / anon. Denied = a clean page, no data flash
     (check the network panel).
  3. SESSIONS: discover tabs/map/filters (INP < 200 ms), create free + paid (DuitNow QR read-back), every join path
     (open, full → waitlist → promote, phone required, category sheet, private request → approve/decline, locked),
     paid receipt → host approve/reject/re-upload → refund on a paid seat (scripts/qa/d5-paid-join.mjs), host tools
     (roster, co-host, remove, message, cancel → everyone notified), QR check-in (a host alone never validates),
     XP once, chat/DM realtime, recap/arena, share links, public session SEO (indexable vs noindex per FR-059).
  4. STORE BUYER: every product type × tier matrix (Guest/Free/Plus/Pro/Elite × physical/digital/bundle/XP/free
     claim), PDP, variants, cart limits, promo codes, guest + member checkout to the HitPay SANDBOX, success/forged
     links, library download, free downloads, orders page, wishlist, rewards.
  5. STORE ADMIN + ORDERS: products (create → gates → publish → unpublish → archive → restore → safe delete),
     variants, packages, media, collections, homepage, bundles, offers, boosts, feeds, JSON-LD, audit (exactly one
     row per change), every order status transition, slip, refund (owner rule: paid/fulfilled/partially_refunded
     only; cumulative ≤ paid; two parallel refunds cannot exceed it), shipping, payments, payouts, webhook logs.
  6. EVERY ADMIN TAB: all /admin/* routes (130+; list them from src/routes/admin*.tsx). For each: loads < 3 s, 0
     console errors, exact totals vs a count(*) SELECT, paging, filters, every button does what its label says,
     destructive actions confirm and audit, empty / error / restricted states. Write admin-routes-v5.csv.
  7. PAY: HitPay SANDBOX: success, fail, cancel, expiry, back button, double-click, two tabs, webhook bad HMAC →
     4xx + no change, replay ×3, out of order → one paid transition, one stock decrement, one email.
  8. MCP: every spec-022 tool (FR-020..FR-036) as admin (works + audit row with reason) and as a player (refused,
     0 rows written). admin_select masks profiles and denies worship tables. A stale confirm token is refused.
     Error contract "[code] tool: message — hint".
  9. MEMBERSHIPS: the tier shown and the discounts with duplicate/stale rows; purchase in sandbox; cancel; the badge
     end date; perks marked "Coming soon" where unbuilt.
  10. FLEX: d6-flex-flow.mjs: join with the conduct gate (server-recorded) → propose → accept → reschedule → venue
      QR (all players) → report (winner) → confirm; a second match: dispute → organizer side by side → resolve;
      walkover/no-show; 48 h auto-confirm; Honours scoring and cross-division math vs 10-COMPETITION-SYSTEM.md §5;
      the same-opponent cap; season close → playoff seeding → archive → honours podium. "Kotam" never appears.
  11. TEAM: d7-team-flow.mjs: register (captain conduct gate) → approve → fixtures → team sheet → two-captain
      sign-off → dispute → organizer resolve → result → standings = recompute → close.
  12. CLUBS / DEEN / PROFILE: create, join (open/approval), chat, honours; prayer times vs e-Solat, qibla,
      0 worship analytics rows; profile edit, badges pin (max 3), privacy.
  13. EMAIL (Gmail, read only): each email below arrives within 60 s, is on-brand, has correct links, contains no
      PII leak, and the unsubscribe works where required.
      - auth: signup, magic-link, recovery, email-change, invite, reauthentication;
      - store: order-receipt, guest-welcome, cart-recovery, membership-receipt, wishlist-back-in-stock,
        wishlist-low-stock, new-arrival;
      - sessions: session-confirmation, session-cancelled, session-rescheduled, venue-update, event-notification;
      - staff: reversal-failure-alert;
      - also check the admin auth-email diagnostics page;
      - deliverability: src/lib/email/dual-domain-health.functions.ts shows SPF/DKIM/DMARC passing, and each email
        lands in the inbox, not spam (Gmail labels).
  14. SECURITY: D10 re-probe (anon RPCs refused, has_role self-only, tier self-only, participant columns),
      role × table write matrix (forbidden write = error + 0 rows), IDOR on ids, no service key in the bundle,
      no security comments shipped.
  15. DESIGN / I18N / PERF / A11Y: Lighthouse mobile on /, /store, a PDP, /sessions, a session, /leagues
      (LCP < 2.5 s, CLS < 0.1, INP < 200 ms); axe 0 serious/critical; 375 px no horizontal scroll; 44 px targets;
      EN + AR RTL (prices LTR); light + dark; reduced motion.
  16. SEO / AEO / ADSENSE: MCP seo_route_audit + site_adsense_readiness all green; trust pages 200; robots has
      Mediapartners-Google; sitemap includes indexable sessions only; articles carry readiness ≥ 60 + sources.
  17. REVIEWS / RECAP / JOURNAL:
      - review kinds:
        - verified gets the blue tick;
        - joined-but-unscanned gets no tick and the plain "next time" tip;
        - a guest needs name + email + Turnstile, is held pending, is labelled "Guest", gets no XP;
        - the aggregate counts verified only;
      - the sign-in nudge keeps the draft through sign-in;
      - photos appear in Profile → Gallery (Memories & Moments) and on the recap only with consent;
      - MCP get_session_review_link as host and as participant returns the premium link + WhatsApp text;
      - after a QA session ends, the recap exists automatically; it is noindex until it qualifies, then appears in
        sitemap-recaps.xml with an IndexNow ping;
      - the host may review only once; the host cannot review their own session (0 rows);
      - staff lens ON: a moderator can hide/restore, an admin can delete (soft, then purge); a reason is required;
        one audit row; the aggregate and JSON-LD update at once; a player never sees the chips;
      - XP is the same for 1★ and 5★;
      - host nudges respect the 2-reminder cap;
      - the recap is noindex below the threshold and indexable above it;
      - Rich Results Test on one indexable recap;
      - "Turn into article" goes through the engine gate;
      - comments are moderated, rate-limited and reported;
      - /journal counts are live.
  18. DIAGNOSTICS / STAFF LENS:
      - the lens OFF shows no diagnostics, even to admins;
      - lens ON: plain-language rows, failure help, the per-member error view;
      - a player can never see it, even by forcing localStorage;
      - the toggle and banner work at 375 px and with a screen reader.
  19. MCP FINAL STAGE: scripts/qa/dsm-store-mcp-live.mjs + dsm-session-mcp-live.mjs.
      - Every product type × action and every session action through the ilwirsports MCP, each checked on the PDP,
        grid, cart price, feeds, sitemap, JSON-LD, article, admin, audit row (store), and on the session page,
        discovery, map, notifications/emails, share preview and SEO (sessions).
      - Use only [QA]-titled fixtures; archive them at the end.

PERSONAS (§2b of PHASE_D_PROMPT): walk each core journey as each persona. Per screen write:
  expects / sees / feels (confident · confused · anxious about money · distrust · delight) / does next.
Use Laya to tag the feelings and triage the error log (Laya suggests, never decides). React like real people:
double-tap, back, refresh mid-payment, lose signal, switch language, rotate.

FINDINGS: where / observed / why / principle / severity P0–P3 / fix / how to verify / evidence (375 px screenshot,
DB row, network trace). Every P0/P1 gets a failing test first; Phase B-style fix; live re-check.

SCORING (put it at the top of the report):
  - Lane % = passed checks ÷ (all checks − OWNER-only checks) × 100, per lane.
  - Overall % = the sum of passed ÷ the sum of non-owner checks across all lanes.
  - UX score: Senior Product Experience Auditor 0–100 (80+ is shippable).
  - Error gate: admin_errors after vs before = 0 new groups.
  - EXIT = overall 100% AND 0 open P0/P1 AND error gate 0 AND UX ≥ 80.
Report format: DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score.

LAST SECTION, "WHAT TO RUN NEXT" (always present, so the owner never has to ask):
  - If EXIT is met:
      1) run specs/022-launch-exit-control-and-growth/HITPAY_FLIP_PROMPT.md (the HitPay live occasion);
      2) start the article engine schedule (PROMPTS.md "Article engine");
      3) apply for AdSense when 15–20 articles are live (owner);
      4) Phase E weekly health: PROMPTS.md "Weekly health".
  - If EXIT is not met: list each blocker with its fix task id, then "Run PROMPT B for lanes <x,y>, then PROMPT C,
    then PROMPT D again (only the failed lanes + the regression set)".
End with GO / NO-GO + rollback (republish the previous SHA; HITPAY_MODE stays sandbox).
Update PHASE_STATE.md:
  - the "Phase D score" table;
  - blockers;
  - phase = OCCASION if EXIT is met. Otherwise phase = B, and mark the failed lanes "re-opened" with the fix task
    ids appended to tasks.md (Phase R).
  - a history line.
Print NEXT with the exact prompt path.
```

---

## Weekly health (Phase E, after launch; any cheap model)

```
Weekly health check for https://ilwirsports.app, read-only:
  - MCP admin_errors diff vs last week;
  - admin_live_pulse and admin_recent_signups;
  - store_sales_report (7 days);
  - admin_payments_health;
  - seo_route_audit;
  - site_adsense_readiness;
  - article engine status (last 3 runs);
  - the 10× route probes (/, /store, /sessions, /about: 200 and < 5 s).
Report the deltas and the top 3 actions in caveman style. Never change anything without the owner's OK.
```

---

## Article engine — automatic, every 2 days (paste into a scheduled task or a Claude `schedule` routine)

```
Use the ilwir-article-engine skill in D:/app/ilwirsports2/_codex_work/phase-c-0929
(.claude/skills/ilwir-article-engine/SKILL.md) to write, humanize, gate and schedule the NEXT article from
docs/content/article-queue.md. Follow every hard rule: real data only, the humanizer pass, no-ai-slop 0 flags,
readiness >= 60, one slot. Report in the skill's §7 format. If the next slot is taken: SKIP.
```
