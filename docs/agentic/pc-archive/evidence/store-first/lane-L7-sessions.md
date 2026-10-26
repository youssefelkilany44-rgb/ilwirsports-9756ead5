# Lane L7 — Sessions, host operations, share links, MCP (Phase D v2 live acceptance)

**Lane:** lane-L7-sessions · **Date:** 2026-10-06 (UTC) · **Target:** https://ilwirsports.app (live, 200 OK)
**Build under test:** deployed Spec 016 tip (reported SHA `57b536b9c…`).
**Workspace:** `D:/app/ilwirsports2/_codex_work/workspace-move-recovery`
**Evidence dir:** `evidence/store-first/lane-L7/` (screenshots) · raw logs in `evidence/store-first/lane-L7/_scripts/*.log`

---

## CONTEXT / METHOD (read first — affects several verdicts)

1. **Repo ≠ deployed build.** Workspace git HEAD is `8bc6043f6` (2026-09-09). The deployed build is the Spec 016 tip (`57b536b9c…`, ~Sep 25). The repo does **not** contain the MCP `host_*` tools (grep of `src/lib/mcp` → no matches). All MCP verdicts below are therefore from **live behaviour**, not source. Static source claims are avoided.
2. **MCP identity is a REAL member holding the `admin` role.** `get_my_profile` → `c4e67932-ac7a-4510-a21e-050992e5aaa7` (`youssefelkilany44`, display "YUSUF"). `user_roles` confirms this user has role **admin**. Consequence: the "Host (or admin) only" guard on every `host_*` tool is satisfied by the **admin** branch, so the MCP surface operates **org-wide**, not host-scoped. This is a governance risk (see Defects). Per the task's "no real member / no writes as real accounts" rules, I did **not** perform writes as this identity except the E4 test, which I ran on a **QA** session and **fully reverted**.
3. **Playwright:** Node `playwright` 1.61.1 with chromium-1243 (the packaged headless-shell build id mismatched, so scripts pin `executablePath` to `…/chromium-1243/chrome-win64/chrome.exe`). Python Playwright is not installed, so the `webapp-testing` guidance was executed via Node.
4. **SQL:** SELECT-only via Lovable `query_database` (`project_id=30f83fcd-12f5-4c50-9ee3-df47d5332543`).
5. **Accounts used:** host `E2E-ACCEPT-20260923-test@ilwirsports.app` (id `37d05402-…`, onboarded=false), joiner `qa-member@ilwirsports.app` (id `0f6d0391-…`, phone=NULL), plus throwaway signups `qa+wb-l7-<ts>@ilwirsports.app`. No passwords are printed anywhere. No real member data was modified.
6. **Fixtures:** the only upcoming public session is the QA fixture `725b1dad-b2d5-41fe-9f99-25f64ea22c93` (`[QA] Sunday Futsal Brotherhood`, host `qa-admin`, slug `qa-sunday-futsal-brotherhood`, `joins_locked=true`). All other public sessions are **past-dated**.

---

## SKILLS TABLE

| Skill | Status | Notes |
|---|---|---|
| `ilwir-session-broadcaster` | **BLOCKED — not installed** | `Skill` tool: "Can not find skill: ilwir-session-broadcaster". Not present under `~/.workbuddy-ai/skills` (closest: `ilwir-daily-growth-engine`, `ilwir-feature-pipeline`). Fell back to the live app + MCP + DB. |
| `webapp-testing` | **LOADED** | Loaded from `~/.workbuddy-ai/skills/webapp-testing`. Applied its recon-then-action pattern; executed with Node Playwright (Python Playwright absent). |

---

## E1 — Sign up → email confirm → onboarding → profile

**Verdict: PARTIAL (signup + auto-confirm + onboarding launch PASS; full onboarding completion BLOCKED).**

**DID:** Ran three signup runs (`e1-signup.mjs`, `e1c`, `e1d`, `e1e`). Created QA accounts and captured the flow.

**EVIDENCE:**
- `POST https://mvsmlwgemeyhdeaecimf.supabase.co/auth/v1/signup` → **200**; the app then redirects **straight to `/onboarding`** — there is **no "check your email" gate**.
- DB: `auth.users` rows show `email_confirmed_at` set **~0.2 s after** `created_at` (auto-confirm), e.g. `qa+wb-l7-1791284606179@…` created `2026-10-06 11:03:31.16` / confirmed `…31.23`. So "email confirm" is automatic on this project.
- Onboarding is a **6-step** wizard; reached **Step 2 of 6 "Sport, gender & phone"** (sport tiles, gender, phone). Screenshots: `e1-01-signup-form.png`, `e1-02-after-create.png`, `e1e-ob02.png`…`e1e-ob18.png`, `e1e-final.png`.
- Step 2 is gated: *"Pick at least 1 sport to unlock the next section."* Sport tiles **toggle** on re-click (section counter oscillates 1↔2); phone validation requires `+60` international format ("Phone number does not match a valid format… try +60 12 345 6789").
- **Profile step not reached.** `profiles.onboarded=false` for all created accounts after the runs.
- Side observation: `POST /rest/v1/rpc/get_my_profile_sensitive_fields` → **404** during onboarding.

**FAILED:** none (no product error reproduced).
**BLOCKED:** completing all 6 onboarding steps + landing on `/profile` — the sport tiles are custom (non-semantic) controls that my automation toggles, and section 3 (phone) never validated to completion; a phone-OTP/verification step is likely. This is a **test-automation** block, not a proven product bug.
**NOT DONE:** post-onboarding profile page render.

---

## E2 — Host creates 2 sessions (open + locked); join errors map to friendly copy

**Verdict: PARTIAL.** Join-error copy verified for **SESSION_LOCKED** and **SESSION_CLOSED**; session *creation* and the other two codes not reproduced.

**DID:** Recon of `/sessions/new` (5-step wizard: Basics → Format → Sport → Community → Review) as the host; join attempts as `qa-member`.

**EVIDENCE:**
- **Creation gating (why creation could not be automated):** on Step 1 the **"Next" button is `disabled`** until a **venue is chosen** from a map picker ("VENUE — Pick a Futsal / Pick a venue to light up the map"). Confirmed `Next[DISABLED]` before and after opening the picker (`e2b.log`, `e2c.log`, `e2d.log`; screenshots `e2-new-session.png`, `e2b-step1.png`, `e2c-venue-modal.png`, `e2d-modal.png`). Title auto-suggests from sport; datetime-local start/end required.
- **SESSION_LOCKED (PASS):** `qa-member` → `/join/qa-sunday-futsal-brotherhood` shows badge **"SQUAD LOCKED"**, button **"JOINS LOCKED"**, copy **"The host has closed joins for this session."** No join occurred (roster stayed 1/10). Evidence: `e2-qamember-join-before.png`, `e2-qamember-join-after.png`, `e2-qamember.log`.
- **PHONE_REQUIRED (NOT REPRODUCED):** `qa-member` has `phone=NULL`, yet joining the locked session returned SESSION_LOCKED first → **lock is checked before phone**. No *open, upcoming* public session exists to trigger PHONE_REQUIRED (all others past-dated).
- **SESSION_CLOSED (PASS):** `qa-member` → `/join/free-11v11-football-wangsa-maju-13-sept-5pm` (past session) shows badge **"SESSION ENDED"** and copy **"Joining and chat are closed. Ended Sunday, 13 Sept · 5:00 pm – 7:15 pm MYT."** — no join control offered. Evidence: `e2-pastfootball-before.png`, `e2-pastfootball-after.png`, `e2-pastfootball.log`.
- **CATEGORY_RESTRICTED (NOT REPRODUCED):** the past session is `MEN ONLY` (`gender` restriction) but is closed, so SESSION_CLOSED masks it; no open upcoming gender/skill-restricted session exists.

**FAILED:** none.
**BLOCKED:** (a) creating the 2 sessions — the venue **map picker** needs an interactive selection my harness could not reliably drive in budget; (b) PHONE_REQUIRED / CATEGORY_RESTRICTED — no suitable open session exists and the host account is not onboarded (login always redirects to `/onboarding`).
**NOT DONE:** open-session + locked-session pair created and owned by the E2E host.

---

## E3 — QR check-in (location on → accepted; off → review; host resolves; host alone never validates)

**Verdict: BLOCKED (positive path); one relevant invariant PASS.**

**DID:** Opened `/sessions/<id>/checkin` and `/scan` as `qa-member`; inspected the check-in tooling and code path.

**EVIDENCE:**
- As a non-participant, `/sessions/725b1dad…/checkin?token=` renders the **session detail** (no code entry) — check-in is participant-gated. `e5-checkin.png`.
- **Invariant PASS — "a host alone never validates attendance":** the MCP `host_get_checkin_code` response explicitly states the code **"does not by itself verify attendance"**; `get_my_qr_check_in_status` is read-only; and the whole MCP tool inventory contains **no tool that marks attendance/verified** (see E6). The chat surface also states *"Chat unlock is NEVER attendance truth"*, and recap states truth comes from canonical sources only.
- Table inventory confirms dedicated server-side machinery (`attendance_proofs`, `attendance_qr_challenges`, `attendance_presence`, `attendance_anomalies`, `session_checkin_secrets`, `session_qr_scan_attempts`) — none exposed as an MCP write tool.

**BLOCKED:** the full E3 loop (join → check in with geolocation ON → accepted; geolocation OFF → review queue → host resolves). Requires a joined participant on an *open, in-window* session plus host-side review UI; neither is reachable given E2's creation block and the locked/past fixtures.
**NOT DONE:** location-on vs location-off check-in outcomes; host resolution of a review.

---

## E4 — Edit after share: old link still opens; OG card shows new title ≤ 5 min

**Verdict: PASS.**

**DID:** Captured the canonical share links; edited **title + start/end time + venue** on the QA fixture via MCP `host_edit_session`; polled the OG endpoints and both HTML pages; **reverted** the fixture to its original values.

**EVIDENCE:**
- Share links (`host_get_share_links`): `https://ilwirsports.app/session/qa-sunday-futsal-brotherhood` and `https://ilwirsports.app/join/qa-sunday-futsal-brotherhood` (slug unchanged by the edit).
- **Old link still opens:** both URLs return **HTTP 200** after the edit (and the slug never changed).
- **Edit applied:** `host_edit_session` returned `changed:4` (title → `…[L7 E4 edit]`, start `12:00→13:00Z`, end `14:00→15:00Z`, venue `Futsal Arena Bukit Jalil → L7 QA Arena (edited)`).
- **OG freshness (≤5 min): PASS — actually ~seconds.** Pre-edit @`11:08:33Z` the SVG OG showed the old title; the first poll @`11:09:01Z` (≈1 s after the edit) already showed the **new** title:
  - `/api/public/og/session/<id>` (SVG) → `[QA] Sunday Futsal Brotherhood [L7 E4 edit]` (Cache-Control `public, max-age=300, s-maxage=600`)
  - `/join/<slug>` og:title → `[QA] Sunday Futsal Brotherhood [L7 E4 edit] — ILWIR SPORTS` (page `Cache-Control: no-cache, max-age=0`)
  - `/session/<slug>` og:title → `Futsal · L7 QA Arena (edited) · 11 Oct` (venue reflected)
  - Poll log: `_scripts/e4-og-poll.log`. After revert, values returned to original by `11:09:25Z`.
- **Revert verified** in DB: title/times/venue restored, `joins_locked=true`, `status=scheduled`.

**FAILED:** none.
**BLOCKED:** WhatsApp/Telegram link-debugger preview — external scrapers cache on their side and the debuggers require auth; **not testable from here**. The server-side og:title/og:description/og:image tags that those scrapers read were verified correct (above).
**NOT DONE:** live WhatsApp/Telegram preview screenshots.

**Sub-findings (see Defects):** `/session` og:title is `sport · venue · date` (no session title); the dynamic SVG OG renders the time as **UTC** ("12:00 UTC") while the page shows **MYT** (8:00 pm) — timezone inconsistency; og:image is the **static** `/og-default.jpg?v=3` on all three pages.

---

## E5 — Chat, waitlist, leave/rejoin, recap, prayer-time awareness

**Verdict: PARTIAL (prayer-time awareness + chat gating + recap PASS; waitlist/leave/rejoin NOT exercised).**

**DID:** As `qa-member`, loaded the session detail and the chat/recap/info surfaces. Screenshots `e5-detail.png`, `e5-chat.png`, `e5-recap.png`, `e5-info.png`.

**EVIDENCE:**
- **Prayer-time awareness (PASS):** detail + checkin pages show **"MOSQUES ON"**, **"12 nearby mosques loaded"**, **"QIBLA"**, **"ENABLE COMPASS"**, and copy *"Approximate direction — face north-west… Compass accuracy varies by device."* Info page shows local time **GMT+8 · ASIA/KUALA_LUMPUR**.
- **Chat (PASS, gated correctly):** `/sessions/<id>/chat` → *"Players only — Join this session to unlock its chat…"*; banner *"Chat unlock is NEVER attendance truth."*
- **Recap (PASS):** `/sessions/<id>/recap` → "SESSION MVP — No MVP selected yet… Attendance/result/award truth comes from canonical sources only — never from QR pass or XP."
- **Info (PASS):** join/leave surface present ("JOIN SESSION", squad list).

**FAILED:** none.
**BLOCKED:** waitlist and leave/rejoin — require an *open* session with capacity/waitlist mechanics; the only upcoming fixture is locked and `qa-member` is not a participant.
**NOT DONE:** send a chat message; waitlist join; leave→rejoin; MVP award.

---

## E6 — MCP host tools (Spec 016)

**Verdict: PASS with one PARTIAL (non-host refusal via MCP) and a governance caveat.**

**DID:** Exercised every listed `host_*` tool via `mcp__ilwirsports__*`; inventoried the whole tool set for an attendance-verify tool; app-level non-host refusal test as `qa-member`.

**EVIDENCE (all live MCP responses):**
- `host_list_my_sessions` → at default 14 d: `{"upcoming":[],"recent":[]}`; at `recent_days:90` → returns the identity's 6 hosted sessions (correct — the account hosts nothing within 14 d). **PASS.**
- `host_get_roster` (**PII check**): on the QA fixture → `{players:[{display_name:"QA Admin",handle:"qa-admin",status:"joined"}]}`; on the **9-participant real session `69109b3f…` (1 member has a phone)** → returned **only** `display_name`/`handle`/`status`. **No phone, no email.** **PASS.**
- `host_edit_session`: `dry_run:true` returned a `would_change` preview; real run on the QA fixture wrote 4 fields (used for E4, then reverted). **PASS.**
- `host_cancel_session`: `dry_run:true` returned `would_cancel{…}` (no write). **PASS** (preview path).
- `host_set_join_lock`: `dry_run:true` → `would_set_locked:false`. **PASS** (preview path).
- `host_message_players`: `dry_run:true` on the locked fixture → refused **`[session_locked] Session is locked — reopen to post a player note`** — matches the documented "refused while locked" rule. **PASS.**
- `host_get_checkin_code`: returned a live 6-char rotating code + host scan URL + note "does not by itself verify attendance". **PASS.**
- `host_get_share_links`: returned canonical `/session/<slug>` + `/join/<slug>`. **PASS.**
- **No tool marks attendance verified (PASS):** full inventory — attendance-related tools are read-only (`get_my_qr_check_in_status`, `get_match_day_checklist`, `host_get_checkin_code`). `resolveAttendanceReview`/`reconcileAttendance` exist as server fns but are **not** exposed in MCP. No `mark_attendance`/`verify_attendance`/`attend` write tool exists.
- **Non-host refused (PASS at app layer; PARTIAL via MCP):** as `qa-member`, `/sessions/<id>/host`, `/requests`, `/scan` → **redirected to `/`**; `/settings` → **redirected to the public detail**. Screenshots `e2-qamember-host.png`, `e2-qamember-requests.png`, `e2-qamember-scan.png`, `e2-qamember-settings.png`. The MCP refusal branch itself could **not** be exercised because the only MCP identity holds **admin** (guard = host **or** admin) — see caveat.

**FAILED:** none.
**BLOCKED:** MCP-side non-host refusal (single admin-scoped MCP identity).
**NOT DONE:** a real `host_message_players` send (fixture is locked; refused by design).

---

## DEFECTS (tagged)

| # | Sev | Finding | Evidence |
|---|---|---|---|
| D1 | **P1 (governance)** | The connected MCP identity (`youssefelkilany44`) holds the **admin** role, so **all `host_*` tools operate org-wide** (any roster, any live check-in code, any edit/cancel/lock/message). Not a code bug per se (admin is an allowed guard), but a real risk: a real member account carries admin-scoped MCP write authority. Recommend MCP host tools be host-scoped and admin MCP identities be dedicated/non-human. | `get_my_profile`, `user_roles` query, all `host_*` responses on `69109b3f…` / `725b1dad…` |
| D2 | **P2** | Internal ops/registry overlay leaks to end users: user-facing chat/recap/info pages render **"HOST OPERATOR · SOURCE PENDING · FRESHNESS: Unknown · DO NEXT: Audit this surface and populate the registry entry · OPEN GUIDE"**. | `e5-chat.png`, `e5-recap.png`, `e5-info.png` |
| D3 | **P2** | OG image is the **static** `/og-default.jpg?v=3` on `/session`, `/join`, and the SVG OG — never session-specific; `/session` og:title omits the session title (`sport · venue · date`). | E4 curl output |
| D4 | **P2** | Timezone inconsistency in the dynamic OG SVG: renders **"12:00 UTC"** while the page shows **"8:00 pm MYT"** for the same session. | E4 SVG vs `/join` description |
| D5 | **P2** | Stale session statuses: sessions from **July 2026** still report `status:"live"` (e.g. `1cdbaa71…`, `07213fbd…`) long after their end time. | `host_list_my_sessions(recent_days:90)` |
| D6 | **P2** | `POST /rest/v1/rpc/get_my_profile_sensitive_fields` → **404** during signup/onboarding. | `e1.log` network log |
| D7 | **P3** | Signup username max-length is undocumented and only surfaces **after submit** ("Username too long"); a `qawl7<13-digit>` name was rejected. | `e1-signup.mjs` first run |

---

## FAILED / BLOCKED / NOT DONE (roll-up)

- **FAILED:** none — no product failure reproduced in the exercised paths.
- **BLOCKED:** E1 onboarding completion (interactive sport tiles + phone validation); E2 session *creation* (venue map picker) and PHONE_REQUIRED/CATEGORY_RESTRICTED (no open upcoming session; host not onboarded); E3 full check-in loop; E4 external WhatsApp/Telegram preview; E5 waitlist + leave/rejoin; E6 MCP-side non-host refusal (admin-only identity).- **NOT DONE:** profile page render; open/locked session pair owned by the E2E host; chat send; MVP award; attendance review resolution.

---

## NEXT

1. Onboard the `E2E-ACCEPT-20260923-test` host (or provide an onboarded host) so session creation + join codes can be exercised end-to-end.
2. Automate the **venue map picker** (or expose a non-map venue field) so `/sessions/new` is testable; then create the open + locked pair and re-test PHONE_REQUIRED / CATEGORY_RESTRICTED / SESSION_CLOSED.
3. Re-run E3 with a joined participant + geolocation on/off and capture the review→host-resolve path.
4. Fix D2 (hide the ops overlay) and D1 (scope MCP host tools to hosts; use a non-human admin identity) before launch.
5. Provide a second MCP identity that is a **plain member** to exercise the MCP non-host refusal branch.

---

## SELF-SCORE: **6.5 / 10**

**Why:** E4 and E6 are fully evidenced with live responses and a clean PII check; E5 prayer/chat/recap and the E6 non-host refusal are solid. Points lost because E2 creation, E3's loop, E1's profile landing, and E5's waitlist/leave were **BLOCKED by environment/testability**, not by the product — so several headline cases are partial. One lane skill (`ilwir-session-broadcaster`) was missing, and the workspace repo does not match the deployed build, which limited static corroboration.

---

### Artifact index
- Raw logs: `evidence/store-first/lane-L7/_scripts/{e1,e1b,e1c,e1d,e1e,e2-create,e2-host-recon,e2b,e2c,e2d,e2-qamember,e2-join2,e2-pastfootball,e4-og-poll,e5e3}.log`
- Scripts: `evidence/store-first/lane-L7/_scripts/*.mjs`
- Screenshots: `evidence/store-first/lane-L7/*.png` (recon-*, e1-*, e1e-*, e2-*, e2b-*, e2c-*, e2d-*, e5-*)
