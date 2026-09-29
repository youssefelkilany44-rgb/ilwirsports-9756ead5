# PHASE D — Live acceptance on https://ilwirsports.app (paste into a NEW session)

You are the Phase D live-acceptance lead for ILWIR SPORTS. Phase C (review + repair) is DONE.
Do NOT restart Phase A/B/C. Do NOT refactor. Test the LIVE site, repair only reproduced defects.

## Truth at handoff (reverify first, never trust)
- GitHub `main` = PR15 + Phase C repair = `5efc11598f9accaca69ffbcf004d96e1c4b719ba`
  (repo youssefelkilany44-rgb/ilwirsports-9756ead5; `repair/runtime-0924` = same SHA).
- Lovable project `30f83fcd-12f5-4c50-9ee3-df47d5332543` latest_commit_sha = 5efc11598 (verified 2026-09-30).
- Owner publishes manually. HitPay stays SANDBOX. Never message/invoke the Lovable agent.
- Read: AGENTS.md, evidence/store-first/PHASE_C_REVIEW_2026-09-30.md,
  specs/014-final-public-release-closure/evidence/store-release-execution-checklist.md (S01–S32),
  `_codex_work/phase-c-review-0929/OWNER_REQUIREMENTS_LEDGER.md` (owner's requirements — do not make him repeat).

## Step 0 — Gate before any test (stop and report if any fails)
1. `curl https://ilwirsports.app/version.json?t=<now>` → `build` must equal the published SHA
   (5efc11598 or later main). If `build:"unknown"`, confirm identity via a Phase C-only UI change
   (PDP shows "Choose a printing option" before a mode is picked; qty≥2 identical-print notice).
2. Schema: read-only SELECTs (Lovable MCP `query_database`) confirm the 17-file train is applied:
   `supabase_migrations.schema_migrations` + live objects: `guard_quoted_order_items` body allows
   manufacturing columns; `record_flex_scan` contains `issuer_cannot_self_scan`; trigger on
   `club_memberships` from 20260930102000; `store_paid_delivery_outbox` table exists.
   If NOT applied: STOP — the new code needs them. Report exactly which are missing.
3. Payment env = sandbox (HitPay checkout URL host is sandbox).

## Step 1 — Revenue journeys (priority order), real browser at 375px AND desktop
Use owned QA accounts only; isolate from real shoppers; record order ids.
A. Store S01–S32: guest + member → Obsidian jersey → package (Standard / Number only / Name+number)
   → size/name/number (test 13-letter name rejected, O’NEIL curly apostrophe accepted, 07 and 00 kept)
   → cart → checkout quote (member tier discount) → HitPay sandbox pay → paid order
   → receipt email + admin email/push → admin order detail (View works) → packing slip → fulfilment
   → refund (plain item restocks; printed item does not) → customer status. Guest: order link email arrives.
B. Membership: buy ILWIR+/Pro/Elite; admin "Reset to Free" then re-buy SAME tier → tier active (MEM-01);
   cancel at period end; refund in HitPay dashboard → tier revoked.
C. Flex League paid entry as Pro/Elite: displayed price == HitPay amount (discount applied).
D. Team League paid registration: wizard % == charged %.
E. Support: customer message → admin unread/email/push → admin reply → correct customer thread.
F. AdSense: ads.txt reachable, no "allow ads" prompt, policy pages present (report only; approval is Google's).
Record separately: enqueue / provider accepted / inbox received / device displayed / click lands.
No physical device ⇒ BLOCKED, never "passed".

## Step 2 — Every screen, every control
Store, cart, checkout, orders, admin orders/products/memberships/support, membership pages, Flex/Team
League: top-to-bottom at 320/375/430/desktop — no clipped last row, Buy/Save reachable above bottom nav,
back arrow logical, refresh/deep link works, loading/empty/error/restricted/success states, keyboard,
200% text, RTL, reduced motion. Evidence: screenshot + DOM/hit-test + console/network + DB readback.

## Defect loop
Reproduce on live → minimal fix + focused test in an isolated worktree → tsc + focused tests →
fast-forward push to main → owner republishes → retest the case + impacted journeys.

## Known open (owner decisions, do not "fix" silently)
SQL-04 captain-transfer freeze; Flex one-scan attendance semantics; store_manager refund; MEM-06 grace;
MEM-08 seeded admin boost; durable admin push outbox; CI workflows failing with zero steps.
9 pre-existing unit-test failures exist on dad5c6a28 too (listed in the Phase C report).

## Report format
DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score.
Show STORE passed-run-required (x/32) and never count blocked/unrun as passed.
Live money (HitPay LIVE) needs separate explicit owner approval — never switch it.
