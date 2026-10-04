# ILWIR SPORTS — Phase C Report (Spec 015) — 2026-10-04

Worktree `D:\app\ilwirsports2\_codex_work\phase-c-0929`, branch `feat/015-omni-store`.
Lovable project `30f83fcd-12f5-4c50-9ee3-df47d5332543`.

## Verdict
**READY FOR OWNER PUBLISH → then Phase D.** Code is pushed, the 11 Spec-015 migrations are applied
live and verified, and the P0/P1 defects the expert review found are fixed. **Not** ready for
HitPay live until Phase D passes (see the end).

## 1. What Phase C did

| Step | Result |
|---|---|
| Phase B conversion check | All 94 ledger tasks `[x]`; HEAD `72490c19d` == origin/main == Lovable `latest_commit_sha` at start. Live DB had **none** of the 015 objects. |
| Expert code review | 2 WorkBuddy experts (paths below) + ledger audit. 12 findings; 2 P0 + 6 P1 fixed, rest fixed or documented. |
| Fixes | commit `96f92af4e` (review fixes) + `2d7ce0b71` (free user list) |
| SQL apply | 11/11 applied live 12:49–12:58 UTC, **dry run first (rolled back)**, sha256 verified in-DB. Evidence `SQL_APPLY_2026-10-04.md`. |
| Gates | tsc 0 · 24/24 PGlite harnesses · 805/805 wide focused tests + 8 new · production build exit 0 · diff-check clean |

## 2. Expert review — findings and verdicts

Experts used (WorkBuddy, on this PC):
- `C:\Users\joo\.workbuddy-ai\plugins\cache\experts\engineering-assurance-team\1.0.0\agents\code-reviewer.md`
- `C:\Users\joo\.workbuddy-ai\plugins\cache\experts\gstack\1.0.0\agents\gstack-security-officer.md`
- `C:\Users\joo\.workbuddy-ai\plugins\cache\experts\gstack\1.0.0\skills\review\`

| ID | Sev | Finding (verified) | Verdict |
|---|---|---|---|
| C1 | **P0** | Admin product editor sent `billing_model: "paid"`; schema + DB CHECK allow only free/one_time/subscription → **no paid product could be saved** (blocks digital PDF creation too) | **Fixed** → `one_time`; test now parses the payload |
| C2 | P1 | MCP `store_create_product_draft` enum had `paid` | **Fixed** |
| C3 | **P0** | "My library" Download was a bare link; session is in localStorage → no bearer token → **every signed-in download 401** | **Fixed** → `getLibraryDownloadUrl` server fn behind auth middleware, same `authorizeDownload` |
| C4 | P1 | Guest who paid for a PDF: entitlement stayed `user_id NULL` after account link → invisible in library, no download link anywhere | **Fixed** → link entitlements with the order; guest receipt lists downloads |
| C5 | P1 | Guest free claim had no `guest_token` → could never download | **Fixed** (migration 102000 before apply) → 30-day token, returned + replay-safe |
| C6 | P2 | Receipt query used non-existent `order_items.product_id` → "Open my library" never shown | **Fixed** |
| C7 | P1 | Flex issuer location reported once; scan trusts it 10 min → late scans all "review" | **Fixed** → re-report every 2 min |
| C8 | P1 | Flex "an organizer will confirm" — no such queue exists | **Copy fixed** (rescan with location on). Organizer queue = backlog |
| C9 | P2 | View replace would drop live `security_barrier=true` | **Fixed** before apply (verified live: still true) |
| C10 | P2 | Best-seller cron reschedule could silently fail | **Fixed** |
| C11 | P2 | Asset replace not transactional | Accepted (rare; admin alert fires) |
| C12 | P2 | Free physical claims don't notify admins | Accepted → Phase D to observe |
| — | gap | **Flex doubles**: server accepted partners, UI said "coming soon" | **Built** partner/opponent/opponent-partner picker + server guards + partner notifications |
| — | gap | **Free user list**: no way to list free users | **Built** `/admin/users` → Membership: Free users / Paid members (live: 84 free, 4 paid) |

## 3. Requirements ledger (3 months) — 236 rows audited
Sources: `OWNER_REQUIREMENTS_LEDGER.md`, `LEDGER_UPDATE_2026-10-02.md`, `OWNER_REQUEST_LEDGER.md`,
`phase-c-review-0929/OWNER_REQUIREMENTS_DELTA_2026-10-03.md`.

| Status | Rows |
|---|---|
| Done & proven live (Phase D 10-02) | 34 |
| Done in code | 90 (+13 NEEDS-SQL rows now unblocked by today's apply) |
| Partial | 47 |
| Missing | 21 (2 closed today: doubles picker, free user list) |
| Owner action | 12 |
| Out of scope / process rules | 19 |

**Still open, ranked by money/user impact** (not fixed in Phase C — honest list):
1. Membership revenue unproven: no tier bought end-to-end live; Pro discount not re-checked → **Phase D must buy each tier in sandbox**.
2. Flex "DEUCE-grade": doubles now works; **no "find a partner/opponent" matchmaking** beyond the division list; no organizer review queue for Flex scans.
3. Admin push/email for new orders/support not proven on a real device.
4. Prayer-aware scheduling only shows on session detail; session create / match propose do not check prayer times.
5. Clubs redesign, SEO articles, light mode/Arabic RTL audit — partial.

## 4. Live DB facts after apply
11 history rows · 14 new tables · products: 9 capability cols, 4 kinds · `store-digital` bucket private ·
entitlement triggers on orders · join_session stable codes · flex scan v2 · 5 cron jobs ·
view keeps security_barrier · authenticated cannot run system functions · 0 raw coordinate columns ·
0 orphan entitlements · row counts unchanged (products 12, orders 67/10 paid, sessions 38, catalogue 4).

Live data Phase D must create (does not exist yet): **0 future sessions, 0 Flex players, 0 Flex matches,
0 digital products, 0 free products.** Leagues exist: KL Tennis Singles Flex, Selangor Padel **Doubles**
Flex, Subang Pickleball Singles Ladder, PJ Badminton Singles (all active) + 1 draft team league.

## 5. Owner actions now
1. **Publish** in Lovable (the front end must ship to use the new columns — checkout reads
   `requires_package` with no fallback, and the DB now has it).
2. Run the Phase D prompt: `evidence/store-first/PHASE_D_PROMPT_2026-10-04.md`.
3. Keep HitPay in **sandbox** until the Phase D report says GO.
4. Decide the 3 open items: Flex geo retention (24 h), repeat free claim with same email, splash scope.
5. Rotate the QA admin password exposed in commit `cec57111f`.
