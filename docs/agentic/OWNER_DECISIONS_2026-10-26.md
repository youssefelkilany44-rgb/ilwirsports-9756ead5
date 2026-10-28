# Owner decisions and instructions — session of 2026-10-26 (cloud coordinator → PC)

> Append-only record of what Yusuf said and decided in the cloud session, so no agent asks twice and nothing is
> repeated. Quotes are the owner's own words (typos kept). "Status" says where the work stands. Read this before
> asking him anything. Related: `docs/agentic/OWNER_PREFERENCES.md`, `docs/agentic/memory/owner-decided-dont-reask.md`,
> `docs/agentic/PC_SWITCH_PROMPT.md`.

## A. Standing workflow rules he gave

| Rule | Detail |
|---|---|
| Workers | Use **Haiku 5.5, effort max**, as many as needed, for implementation ("to save tokens, be smart but do everything possible"). The coordinator reviews every diff and re-runs tests itself. |
| Finish everything | "Make sure all the specs 001–025, no tasks left, zero." Then, specifically: everything about **sessions and the session page** first (specs 022, 023, 024, 025 and the older specs they absorbed), **then the league**. "Don't forget anything." |
| Use skills and experts | Workers load skills (tdd, security-review, postgres-patterns, impeccable, …) and say which they really loaded. |
| Double-check | "Apply all migrations and make sure no errors, everything perfect. Double check." |
| Lovable | Do NOT spend Lovable credits. Read Lovable docs/connectors and record the knowledge for all agents (done: `docs/ai/LOVABLE_KNOWLEDGE.md`). The Lovable bot may only be messaged on his explicit say-so for that exact action. |
| Usage | Use cloud credits only; he is now **out of cloud usage and continues on the PC** (2026-10-26, late). |
| No repetition | Record state so the PC session does not redo anything (this file + `PC_SWITCH_PROMPT.md` + `HANDOFF.md` top entry). |
| Ask questions | "You can ask me questions" — but only when the answer changes the work; use the recommended default otherwise. |

## B. His requests, in his words (verbatim extracts, in order)

1. **Publish failed (Lovable "Build errors need fixing")** — "continue do all tasks for the specs … and see this photo attached cant publish why". Cause found and fixed: `node:crypto` reachable from the browser bundle (`src/lib/session-article/automation.server.ts`); bot's pure-JS `sha256Hex` adopted. Guard test added.
2. **Articles, reviews, indexing, lineup, review→attendance** — "the AI article supposed to be from the Lovable AI gateway, which should be automatically when the session is created. And when the session is ended, the link for the review should be appearing … the article published with a link can be indexed by Bing, Microsoft, Google … follow all the AdSense things … make sure the lineup show the visuals … premium, luxury, and wow effect … they just can click on the position also, can take and unbook and confirm … make the tier rings also and the profile photo appear … So that's how memberships, tier rings, people will differentiate between the memberships … when the session gets reviewed and the player joined the session … mark the session as attended … if he reviewed already, that means he's attended the session … make sure he joined the session … make sure there is no errors and everything is connected and all logic."
3. **Home tiles** — "see why the MVPs are zero … and why the sessions counted as zero there". Fixed (real counts).
4. **Refactor / why things break / Rust** — "Do refactoring, bro … as we are adding features, why things break? … Is we're going to be using Rust or what, bro? … how we're going to secure this app for future". Answer: no Rust (`docs/ai/GUARDRAILS.md`); guardrails added.
5. **Missing create-session button** — "the creating session button, where is it? … when anyone goes to the session tab, you should see the session button. Make it animated, flawless, premium, luxury effect … it encourages people to create a session." Fixed.
6. **Unclear items he mentioned** — "What is the thing about saturation that I told you?" and "how about the other fee?" — **still unanswered, ask once** (see §D).
7. **Specs scope** — "Make sure whether spec 22 or 23 or 24 or 25 talks about the sessions … make sure to finish anything related to the session and session page … then go to the league … Make sure don't forget anything."
8. **Decisions (answering my questions)** — see table C.
9. **Reminders and encouragement** — "make sure the article is generated automatically when the session is created. Make sure the review link … when I ask after the session ended through the MCP connector or … on the session page … also as a reminder before the session time to let the host know, because new users don't know. You can inform them through email, in the session page even before the time starting … to review and get the XP the players … how to encourage the host to send the review … play around on that and make sure everything is perfect."
10. **Switch to PC** — "make sure on the PC, I'm going to continue from the PC now on … make a switch prompt to the PC … a prompt for the worker … one big prompt covering everything … record everything … all the specs, all my comments, the memory."

## C. Decisions made (do not re-ask)

| # | Decision | Date | Status |
|---|---|---|---|
| D1 | A **joined** player (status `joined`, not waitlist) who **reviews** is marked as played AND earns **attendance XP** (same amount as QR attendance: 40), and it must appear on the **leaderboards**. Owner: "give him the XP attendance also … make sure the leaderboards … all connected." Note: AGENTS.md says attendance/validation use QR-backed records. The owner has accepted this exception in writing (this entry). The claim is a SEPARATE record: it never sets `session_participants.status='attended'`, never validates a session, never feeds golden/MVP/payouts. | 2026-10-26 | Code + migration written and proven in PGlite; migration `20261026160000` NOT applied; UI honesty fixes B2–B5 open (see PC_SWITCH_PROMPT §4) |
| D2 | **Guest reviews are matched by email**, "totally a guest or you have the app installed on mobile". If the guest's email is an existing account that joined the session, match them (attendance + XP). Must be **fast** and **secure** ("secure everything"). Design chosen by coordinator: guest posts the review immediately; after that a one-tap **email sign-in link (Supabase OTP, no signup)** proves control of the address; on return the signed-in account claims the review. Never reveal whether an email has an account (generic message). Never trust a typed email alone. | 2026-10-26 | NOT STARTED (lane RN-2 in `bus/PC_WORKER_PROMPT.md`); depends on `apply_review_attendance` |
| D3 | The session **article is generated automatically when a session is created** (web and MCP both go through `createSessionCore`). | 2026-10-26 | Verified in code + unit test. Live: cron job 362 fixed (timeout) — see D11. 27 old public sessions still lack an article (13 are QA by design). Verify after the next cron runs |
| D4 | After the session ends, the **review link** is available on the session page (host share + player CTA) and through the **MCP connector** (`get_session_review_link`, `host_request_reviews`) **with the session title**. | 2026-10-26 | Session page card exists; MCP title/WhatsApp text NOT done (RN-1a leftovers) |
| D5 | **Reminders before and after the session** for hosts and players: in the session page, in-app notification/push, and **email**; encourage the host to share the review link in the WhatsApp group; tell players they earn XP. | 2026-10-26 | Server pipeline written (planner, runner, hook, 3 email templates, 81 tests green); nudge change + MCP + UI cards + wiring + cron NOT done |
| D6 | `/sessions` tab always shows the host button (FAB + header pill + empty-state CTA), premium animated. | 2026-10-26 | DONE (`61e22212f`). Browser look UNVERIFIED |
| D7 | No Rust/Go. Stay on TanStack Start + Supabase. Prevent breakage with tests, build gate, smaller files. | 2026-10-26 | DONE (`docs/ai/GUARDRAILS.md`, guardrail tests, i18n split) |
| D8 | HitPay stays **sandbox**. | standing | — |
| D9 | Recommended defaults applied for backlog questions where the owner did not answer (Q1 honest recurrence label; Q2 host shown only as Host chip; Q3 include_host seats/unseats the host and refuses when full; Q9 leaderboards YES, notifications NO rings; Q11 WhatsApp labels stay English; Q12 keep footer links; Q13 host display name allowed; Q14 keep global ai_calls flag; Q15 keep sticky bottom bar; Q16 keep "Payment check needed"). | 2026-10-26 | Defaults only; none of the code lanes for Q1–Q3 finished |
| D10 | PC is the workplace from now on; cloud usage exhausted. | 2026-10-26 | This handoff |
| D12 | **Attendance rule, clarified by the owner (latest message):** only a player who **JOINED the session first** and then reviews counts as played (attendance + leaderboard XP). A guest, an unmatched reviewer, or anyone who did not join the session gets **no** attendance. Implemented exactly so: `apply_review_attendance` requires a `joined` participant row (not waitlist, not host); guest reviews are `not_member` no-ops. The verified-email guest match (D2) only upgrades a guest to a member review when the verified account **had joined**. | 2026-10-26 | Implemented + smoke-tested live (rolled back) |
| D13 | "Apply the migrations" — authorization to apply the pending league + claims migrations, and to push everything so Lovable picks it up. | 2026-10-26 | Migrations `140000`, `140100`, `140150`, `140200`, `140300`, `160000` APPLIED live (md5-verified); push to `main` see HANDOFF |
| D11 | (coordinator, live change) `cron.alter_job(362 …)` now calls the session-articles hook with `timeout_milliseconds := 60000` (pg_net default 5 s was timing out every enrichment run). Not in git. | 2026-10-26 | LIVE |
| D14 | **Spec 025 — the four store decisions, answered by the owner 2026-10-29** ("Answer the four store decision lines"). He authorised the recommended defaults in `specs/025-store-future-proof/decisions.md`: **S003 YES** — a bulk product plan carries a `plan_hash` that must still match at apply time, refused as `stale_preview` with nothing written when a product changed in between. **S004 YES** — a refund confirm carries a token bound to order + amount + idempotency key; a different amount or order is `stale_preview` with no provider call, and a replay with the same key still returns the recorded result. **S005 REFUSE + YES** — a second article for a taken slot is refused with `slot_taken` (not silently queued), and both `published` and `scheduled` need a confirm token. **S014 NO + NO + YES + YES** — `store_manager` may NOT import or retry an import, MAY attach media to an existing product and MAY read channel feed status. | 2026-10-29 | S003 implemented + green (`025-bulk-update-binding`); S004/S005/S014 in this window |
| D15 | **S005 slot interpretation (recorded, not invented silently).** The `articles` table has no `slot` column; AGENTS.md defines drip as "one per slot via `published_at`". Implemented as: the slot is the **UTC date of `published_at`**, and the refusal fires only when the article is **newly taking** that date (its own `published_at` was null or a different date). An article already sitting on a date is never blocked by a sibling, so legacy same-day pairs stay editable instead of becoming permanently stuck. | 2026-10-29 | Applies to `store_set_article_status` only; session story pages keep their own rule |

## D. Still open — ask the owner ONCE, in one message, plain words

1. ~~"Saturation"~~ — **CLOSED by the owner: it was stray speech-to-text words, "out of nowhere". Ignore it.**
2. **"The other fee"** — probably the product **feeds** (Google XML, Meta CSV, TikTok CSV)? The feed-diff false-mismatch fix is on `main` but needs Publish to verify.
3. Review-attendance details: (a) the **attendance leaderboard** counts only QR `attended_at`, so review-claimed players are not on it — confirm that is intended (recommended: yes); (b) should a review-claimed attendance **keep a streak alive** (recommended: no, until you decide); (c) `review_attendance` XP waits for the staff pass (review status `visible`) — confirm.
4. Waitlist backfill (backlog Q4): build the T-60 confirmation + arrival-time prompt now? Needs exact copy/timing. Escalation stops at messaging (no player-facing calls).
5. **Local build**: AGENTS.md forbids local `vite build` on the PC. With the cloud out, do you allow `node scripts/build-gate.cjs --run` on the PC once (needs ≥10 GiB free memory), or should Lovable's own Publish be the only build?
6. Marketing email sender (spec 023 T27): approve sender code with test-send to yourself only? (recommended: yes, no campaign send.)
7. Store (spec 025): S004 refund confirm not token-bound (money path), S003, S005, S013–S015 — need his go/no-go.
8. Spec 024 defaults: O-1 (both captains confirm, then staff publish), O-2 (red = 3 yellows fair-play), O-3 (MVP per match + season board) and whether a staff-published result may replace the two-captain rule.
9. Who is the native-speaker reviewer for ms/ar/id/tr/ur/fr copy (priority ar, ur)?
10. CUJ-2 test fixture: seed one open session near KL (or a standing test session for the QA member)?
11. Disposable Postgres for the 9 skipped session suites (CI service container or a provided URL)?
12. GitHub **Actions are dead** (every run fails in ~3 s, `runner_id` 0): check GitHub → Settings → Billing and plans / Actions spending limit.
13. **Publish** in Lovable, and Bing Webmaster / Google Search Console setup for the session stories.
