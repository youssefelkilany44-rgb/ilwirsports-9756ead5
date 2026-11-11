# Spec 036 — owner continuation, A61–A64 (11 Nov 2026 MYT)

Append-only supplement to `owner-60-acceptance-20261111.md`; preserve A01–A60. These owner requests arose from the selected History and article-product screenshots plus the session-review/agent workflow description.

| ID | Surface | Acceptance contract | Implementation evidence | Current status |
| --- | --- | --- | --- | --- |
| A61 | My Sessions → History | Newest session end date at top, across cancelled/completed/archived; fallback start date and dedupe, no July cancellations outranking November | `src/lib/sessions-list-derive.ts`, `src/test/022-se-sessions-filter-perf.test.tsx` (24/24 focused) | SOURCE TESTED; needs guarded integration + live mobile |
| A62 | Public session review reading page | Small premium gold/emerald auto-synced store product cards after story, before review/recap links; physical, digital and free; exclude XP power-ups; real product URLs, no hardcoded inventory/price, focus on review | `src/lib/review-store-products*`, `src/components/reviews/ReviewStoreSpotlight.tsx`, review reader/route; 6/6 new/store/reader focused tests | SOURCE TESTED; needs TypeScript, release, production browser |
| A63 | Session review identity + rewards | Guest reads story but must sign in before submitting. Existing email uses sign in, not duplicate account. Authenticated reviewer earns +10 once. Joined, genuine/approved participant is eligible for +40 attendance-related XP only through separately attested authority; no fabricated QR attendance/leaderboard. Preserve photos via gallery, 14-day window, host exclusion, moderation, privacy, idempotence. | Review page sign-in CTA and server auth middleware added; read-only production `apply_review_attendance` currently no-op, production XP function currently credits +10 only to QR-verified review. | PARTIAL / P0 DATABASE GATE OPEN; do not mark attendance complete |
| A64 | ChatGPT/Gemini/Antigravity MCP Article Agent | All editorial categories and current counts/status visible; usable read/create/update/publish/unpublish/archive tooling; source-backed SEO/AEO, audited confirmations; hero generation, GSC, GA access distinguished by installed connector reality. | Existing lifecycle MCP tools reused; new `admin_article_editorial_overview` and `article-editorial-categories` give taxonomy (session/store/guide), latest counts, hero state, GSC snapshot, exact tool names. | SOURCE TESTED; direct MCP hero trigger and independent GA auth still open |

## Verified live source baseline and risk controls
- GitHub main and Lovable source were synchronized at `d627ef53d43fcc5a6963df945f70463fe3a4d5bf` at start. That is not served production-SHA proof.
- Live read-only SQL on 11 Nov reports 49 published and 6 drafts, 48 published session stories, 1 published product story.
- Live `apply_review_attendance(uuid)` returns `separate_attendance_proof_required`; live `xp_on_session_review_created` awards +10 to `verified_attendance=true` only, not signed-in non-attendees. Source migration 20261109110000 differs, so reconciliation and staging SQL tests are mandatory.
- Never derive identity from an email string. Use authenticated, verified account session; guest uploads/reviews must not get XP. Do not invent reviews or attendance.
- Google Search Console provides observations; sitemaps cannot force indexing. Google Analytics requires independent authenticated access. Existing admin hero worker is not yet a direct MCP tool.
- Worktree `D:/app/ilwirsports2/_codex_work/spec036-history-review-products-20261111` branch `fix/036-history-latest-review-products-20261111` was isolated to preserve interrupted worktrees. Do not merge without the protected release guard, approved migrations and current bot commit reconciliation.
- The old A01–A60 acceptance rows remain unchanged. None of these new rows is marked live just because source tests pass.

## Phase A→B→C→D remainder
- A: reconcile current owner description with old 2026-10-26 review-attendance claim and later 2026-11-09 safety no-op; specify whether +40 rewards a QR-verified attendance or moderated joined-session claim, never fake the QR `attended_at` stamp.
- B: TypeScript + focussed UI/MCP/XP regression, disposable PostgreSQL check with signed-in nonjoined, joined, paid-pending, paid-approved, guest, duplicate and concurrent-review cases. Verify media policies.
- C: review exact diff/security, compare origin/main and Lovable bot, release guard, apply only approved forward-only migrations with lock/timeouts and live function verification, no force push.
- D: live SHA, guest and signed-in mobile review journey, new-account email return, two rewards and leaderboard, store cards after a newly published catalog item, MCP admin/denied role, and browser/SEO/accessibility QA. Unverified stays NOT DONE.
