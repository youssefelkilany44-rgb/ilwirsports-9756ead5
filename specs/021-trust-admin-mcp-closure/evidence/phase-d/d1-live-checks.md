# D1 — Re-check the live defects fixed in Phase C (spec 021, Phase D)

Date: 2026-10-20. Lane D1 per `PHASE_D_PROMPT.md` §D1 ("Re-check the live defects fixed in Phase C").
Live app under test: **https://ilwirsports.app** (production, HitPay SANDBOX). Checkout: `D:\app\ilwirsports2\_codex_work\phase-c-0929`
@ `fix/017-launch-blockers`. Evidence classes per the Phase D convention: SOURCE_READY / LOCAL_TESTED /
LIVE_DB_PROVEN / DEPLOYED_BROWSER_PROVEN. Test accounts were used with the owner's explicit authorisation
("do use these account and create account also ok"); no passwords are recorded in this file or in the repo.

## 1. Verdict summary

| # | D1 check (per §D1) | Verdict | Evidence class |
| --- | --- | --- | --- |
| 1a | Push: A enables push, signs out, B on the same phone enables push → no error banner | **PASS** | DEPLOYED_BROWSER_PROVEN |
| 1b | DB: one `fcm_tokens` row for that token, `user_id = B` | **PASS** | LIVE_DB_PROVEN |
| 1c | DB: A's topic subs for that token gone | **PASS** | LIVE_DB_PROVEN |
| 2a | Category join — player with no category → "Which sessions are yours?" → Men → joined | **PASS** | DEPLOYED_BROWSER_PROVEN + LIVE_DB_PROVEN |
| 2b | Category mismatch → refusal copy, **nothing written** | **PASS** | DEPLOYED_BROWSER_PROVEN + LIVE_DB_PROVEN |
| 2c | Host view: Cancel / SCAN QR, never Join | **PASS (source)** — browser view blocked (founder password is owner-only) | SOURCE_READY |
| 3a | MCP join tool — no phone → `phone_required` | **PASS live** | LIVE_DB_PROVEN |
| 3b | MCP join tool — category → `category_restricted` | **BLOCKED by data** (precondition documented §5) | SOURCE_READY + characterization test |

## 2. Push handoff on a shared phone (D1 rows 1a–1c)

Tooling: `scripts/qa/d1-push-check.mjs` (new, committed with this lane). It drives a **persistent** Chrome
profile with `permissions: ["notifications"]` and hands the browser between A and B with an in-place auth-token
swap in one context, because the FCM token belongs to the browser profile's service worker, not the account.

Live DB timeline for token **T4** (FCM token, masked here — full value stayed in the run log; it is a device
identifier, not a credential, and does not authenticate anyone):

| Time (live) | Event | Proof |
| --- | --- | --- |
| 22:06:52 | A (`youssefelkilany44`, founder) boot claims T4 | `fcm_tokens` row created |
| 22:09:43 | QA fixture topic-sub `d1-push-test` inserted **for A** on T4 | `fcm_topic_subscriptions` row |
| 22:10:01 | B (`e2e_tester_0924`, id `2810a713-0bda-48c7-9b75-0fd13e954f0c`) boot claims T4 | `claim_fcm_token` fires |
| — | Exactly **one** `fcm_tokens` row for T4, `user_id = 2810a713…` (B) | row count = 1 |
| — | A's fixture topic-sub **deleted** (0 rows left) | `claim_fcm_token` deletes `token = _token AND user_id <> _uid` |
| — | B taps Unsubscribe on `/settings/notifications` → row deleted | RLS delete policy `auth.uid() = user_id` proves B owned it |

No error banner was shown to B at any step. The mechanism is proven from the live function body (read via
`pg_get_functiondef`): `claim_fcm_token(_token, _platform, _user_agent)` upserts
`ON CONFLICT (token) DO UPDATE SET user_id = EXCLUDED.user_id` and then
`DELETE FROM fcm_topic_subscriptions WHERE token = _token AND user_id <> _uid`.

**"Before" evidence from the live log** (the defect this replaced): `client_errors` 2026-10-18 06:51 —
`new row violates row-level security policy (USING expression) for table "fcm_tokens"` (user `627beb42`) — the
old blind-upsert path that the claim fix removed.

### 2.1 Informational findings from the push lane (routed, not defects)

1. **Cached token vs DB row can contradict each other.** In one run the card showed "device registered"
   (client-cached token) while **no `fcm_tokens` row existed** — the exact contradiction the code comments warn
   about. The row landed on the next boot's self-heal. The DB is authoritative; the card's cached token is not.
   Feeds D8 (notifications) as a UX-honesty item, not a D1 fail.
2. **Token rotation.** A `deleteToken`/unregister invalidates the client token; the next boot mints a new one and
   stale rows persist until claimed/deleted. Candidate for a sweeper; no user impact observed today.
3. **Testing-tooling note (not a product defect).** Chrome refuses the Push API in Playwright's incognito
   contexts (crbug.com/41124656); the `Registration failed - permission denied` ×3 in `client_errors` are from
   this session's first (incognito) attempt. Persistent contexts work. No product change needed.

### 2.2 Cleanup

Fixtures and stale rows were removed through audited `admin_delete` (traces `phase-d-d1-push-fixture-cleanup`,
`phase-d-d1-push-token-cleanup`): the 2 QA topic-sub fixture rows and 2 stale A token rows. B's pre-existing
2026-09-24 token row was left untouched. B's final unsubscribe already removed the T4 row in-session.

## 3. Category join in the deployed browser (D1 row 2)

Tooling: `scripts/qa/d1-join-check.mjs` (new, committed with this lane). Target session:
`8e138526-f7ee-4207-ad18-82e8e2081f7c` (MEN ONLY, future, hosted by the founder). Three accounts, all PASS:

| Account | Path taken | Written to DB |
| --- | --- | --- |
| `qa-playerf` (female, `4678bada…`) | Opens the join flow, sees the "isn't in your category" mismatch copy, **no bypass buttons**, closes cleanly | **0 `session_participants` rows** (verified after) |
| `qa-member` (`gender: null`, `0f6d0391…`) | "Which sessions are yours?" sheet → **Men** → joined | `profiles.gender = male` + row `joined` |
| `tariq` (`tariq_ib`, `77e25b8c…`) | Phone sheet first → save → **"Join now"** → category sheet → Men → joined | `phone = +60198765432`, `gender = male`, row `joined` |

Final roster on the session: founder, `qa-member`, `tariq` — all `joined`.

**Gating order, proven live** (the `join_session` body read via `pg_get_functiondef`):
`SESSION_CLOSED` → `SESSION_LOCKED` → visibility/access → **`PHONE_REQUIRED` before `CATEGORY_RESTRICTED`**;
both checks are skipped when `_uid = _host`; existing `joined/attended/waitlist` rows return early with no
refusal. The browser chain matches the source comments at `src/routes/sessions.$sessionId.tsx:751-766`
(FR-017-60: a missing number opens the inline add-phone sheet instead of an error, then the player joins from
the same sheet — hence tariq's two-stage flow), and the sheet's "Join now" button
(`AddPhoneToJoinSheet`, testid `add-phone-join-now`) re-runs `doJoin()` to reach the category sheet.

**Host view (D1 row 2c).** Source-verified PASS: `SessionDetailActionBar.tsx:97-117` renders the host branch as
**Cancel** (danger) + **SCAN QR** (link to `/sessions/$sessionId/scan`) and the Join button branch (line 129+)
is only reachable when `!isHost && !myPart`; the host-only sections are correspondingly gated
(`sessions.$sessionId.tsx:1470-1627`, `HostQuickActions`). Browser-proving this needs a sign-in as the founder,
whose password is owner-only — recorded as a **precondition**, not a fail. The MCP identity on this box is the
founder/host, so the same host-view data is reachable through `get_my_session_detail` if the owner wants a
second surface.

## 4. MCP join tool (D1 row 3)

`phone_required` — **PASS live.** The founder's phone was cleared via audited `admin_update` (trace
`phase-d-d1-mcp-phone-clear`), then `join_session_with_confirmation` on
`bf4800e1-2723-46bd-9160-bc51a2cc464b` returned:

```
[phone_required] Add a mobile number before your first session: …
```

The phone was restored to `+60179242617` immediately after (trace `phase-d-d1-mcp-phone-restore`;
`phone_verified_at` was already null, so the restore is exact).

## 5. Blocked: MCP `category_restricted` (precondition, not a fail)

The MCP identity is the founder, whose `profiles.gender` is **null**, and:

- the **only** future gendered session is `8e138526` (MEN ONLY) — **his own hosted session**, and the host
  bypasses every join check (`_uid = _host`, proven in §3);
- every other gendered session is in the past, so `SESSION_CLOSED` fires before the category check;
- `admin_update` / `admin_insert` on `sessions` are refused by design, and hosting a new session in production
  needs named owner approval — not granted for this lane.

So the refusal cannot be provoked live without inventing data. What **is** proven: the mapping
`CATEGORY_RESTRICTED → category_restricted` in `src/lib/mcp/tools/join-session-with-confirmation.ts`
(source-read) plus the characterization test, and the identical, live-proven `phone_required` refusal
returning through the same wrapper (§4). Tracked for the owner: either run the one-click check as a
non-host gendered account (e.g. `qa-member` with `gender = male` against a future gendered session **he does
not host**), or accept the source + characterization evidence.

## 6. Committed with this lane

- `scripts/qa/create-qa-account.mjs` — QA account provisioning used for the lane's accounts.
- `scripts/qa/complete-onboarding.mjs` — onboarding completion (gender capture etc.) for those accounts.
- `scripts/qa/d1-join-check.mjs` — the three category-join browser flows above.
- `scripts/qa/d1-push-check.mjs` — the shared-phone push handoff checker (persistent profile + checkpoint file).
- `specs/021-trust-admin-mcp-closure/evidence/phase-d/d1-live-checks.md` — this file.

No secrets are committed: auth tokens are read at runtime from `D:/qa-auth/*.json` (outside the repo) and never
written into it. Five scratch probes used during the lane were deleted; other lanes' `scripts/_*.mjs` files were
left untouched.

## 7. Routed to other lanes

| Finding | Lane |
| --- | --- |
| Cached-token vs DB-row contradiction on the push card | D8 (notifications UX honesty) |
| Stale `fcm_tokens` rows after token rotation (sweeper candidate) | D8 / D11 |
| Incognito Push API limitation (test tooling, not product) | none — testing note |
| MCP `category_restricted` live proof (precondition §5) | owner decision / D9 re-check |
