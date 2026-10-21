# Phase D — lanes D5, D6, D7, D8, D9, D11, D13 (second pass, 2026-10-21)

All rows below are `DEPLOYED_BROWSER_PROVEN` unless stated otherwise. Signed-in
lanes used `D:/qa-auth/admin.json` (`qa-admin@ilwirsports.app`, admin + elite);
auth lanes used a **clean signed-out context**, because with a session present the
login/signup routes redirect and that is a different path.

Scripts: `scripts/qa/d678-d13-sweep.mjs <d6|d5|d8|d13> <state|none>`,
`scripts/qa/d11-inp.mjs`, `scripts/qa/d4f2-notif-probe.mjs`.

---

## D5 — Sessions (paid path)

Fixture: `8e138526-f7ee-4207-ad18-82e8e2081f7c` — "FUTSAL 5v5 @ RSX", **MYR 5.00**,
public, 5v5, men only, indoor, kickoff 8:45–11:00 pm MYT on 2026-10-21.

| Route | Result |
|---|---|
| `/sessions/<id>` | **PASS** — full page: sport/format/price MYR 5.00, OPEN, INDOOR, 5V5, ALL LEVELS, MEN ONLY, RUBBER, MEDIUM, CASUAL, PUBLIC · ANYONE CAN DISCOVER, HOSTED BY YUSUF, KICKOFF 8:45 pm – 11:00 pm, "Starts in 4…" countdown |
| `/sessions/<id>/info` | **PASS (renders)** — but see D5-F2 |
| `/sessions/<id>/host` | **PASS** — correctly refuses: "Host access only — Only the session host can open Host Operations." (the signed-in user is admin, not host) |
| `/sessions/<id>/payments` | **PASS** — resolves to the session page for a non-host (no leaked host payment surface) |
| `/sessions/<id>/requests` | **PASS** — same, no leaked join-request queue |
| `/sessions/<id>/recap` | **PASS (renders)** — but see D5-F2 |
| `/sessions?tab=mine` | **PASS** — 1 563 c, "Pick a session near you and tap Join", onboarding step 2 of 7 |

**D5-F2 (P2) — internal scaffold copy is customer-visible.** `/sessions/<id>/info`
and `/sessions/<id>/recap` render a "HOST OPERATOR" header with
`SOURCE PENDING`, `MAIN SOURCE — Source verification pending`, `FRESHNESS — Unknown`
and a literal **`DO NEXT — Audit this surface and …`** block. That is developer
instructions, shipped. Either gate these surfaces behind staff or replace the copy.

**D5-F3 (P3) — transient auth race.** `/sessions/<id>` emitted one console error:
`[query-error] ["sessions", …, …] Account changed while loading sessions`. The page
still rendered correctly, so this is a noisy race rather than a broken screen.

**NOT DONE in D5:** the *paid join* path itself (payment QR / host payment decision
/ refund on a paid seat) and the **waitlist** were not exercised end-to-end. The
private/free lifecycle was already proven in the first pass.

---

## D6 — Flex league

Live data (this is the blocker):

```
leagues           5
  flex_singles    3  (KL Tennis, Subang Jaya Pickleball, PJ Badminton)
  flex_doubles    1  (Selangor Padel)
  team            1  (QA Team League v4)
league_fixtures   6  — ALL six belong to the team league
flex_standings    6
```

| Route | Result |
|---|---|
| `/leagues/<team>` | **PASS** — tabs OVERVIEW · HONOURS · FIXTURES · TEAMS · SCORERS · MVP |
| `/leagues/<flex>` | **PASS** — "KL Tennis Singles Flex League", FLEX SINGLES LEAGUE, RANKED, Glicko-rated across E/A/B/C/V |
| `/leagues/<team>/console` | **PASS** — ORGANIZER CONSOLE: Published — visible in Compete, Unpublish, SEASONS, NEW SEASON, END OF SEASON |
| `/flexmatch/<team>/<fixture>` | **PASS (graceful)** — "Match not found." No error surface, no console error |
| `/flexmatch/<flex>/<uuid>` | **PASS (graceful)** — "Match not found." |
| `/admin/flex-disputes` | **PASS** — 2 141 c |
| `/admin/leagues` | **PASS** — 2 574 c |
| `/admin/competitions` | **PASS** — 2 429 c |

**D6-F1 (P1) — the Flex match flow cannot be proven, because no flex fixture exists.**
All four flex leagues have a season but **zero fixtures**. `flexmatch.$leagueId.$matchId`
therefore always resolves to "Match not found." and the score-entry / dispute / sheet
flow is unreachable. This is the same root as §4 row 10 ("season close readiness says
READY with 0 fixtures"). To close D6 someone must either seed a real flex fixture, or
the readiness gate must refuse to report READY on an empty season. **The empty state
itself is correct** — that is the one thing this pass proves.

---

## D7 — Team league & tournaments

| Route | Result |
|---|---|
| `/leagues/<team>` | **PASS** — 672 c, "QA Team League v4", FUTSAL, Kuala Lumpur, OPEN, TEAM LEAGUE, description, 6 tabs |
| `/leagues/<team>/console` | **PASS** — organizer console with season creation (Entry (RM), Max teams) and END OF SEASON → "seeds the top 8 teams into a knockout playoff" |
| `/tournaments` | **PASS** — "Compete. Lead. Lift the cup.", a real tournament "klklkk", Single Elimination · max 8, OPEN, INDEPENDENT |
| `/admin/competitions` | **PASS** |
| `/admin/leagues` | **PASS** |

**NOT DONE in D7:** creating a fixture, submitting a team sheet, and confirming a
result through the organizer console. The 12 FR-047 rows remain unproven.

---

## D8 — Clubs, Deen, Profile, Membership

| Route | Result |
|---|---|
| `/membership` | **PASS** — "CHOOSE YOUR LEVEL.", Monthly/Yearly toggle ("2 MONTHS FREE"), Free tier, ILWIR+ RM12/mo, "Under RM3 a week", **YOU · ILWIR+** badge for this account |
| `/membership/billing` | **PASS — real provider data.** CURRENT PLAN **Elite ACTIVE**, "Renews on 2 Dec 2026, 10:28 am", Cancel auto-renew, HISTORY: 2 Sept 2026, ELITE, monthly, **RM 59.00, hitpay, COMPLETED** |
| `/verify/pro` | **PASS** — "VERIFIED · PRO — An ILWIR Pro member." |
| `/settings/account` | **PASS** — ACCOUNT, QA Admin, @qa-admin, ILW-428C162C, Edit profile, Change password, Login sessions, Connections |

The billing surface reading a real HitPay transaction (RM 59.00, COMPLETED) is the
strongest evidence in this lane: it is not a stub.

**D8-F2 fixed this pass** (cancelled plan no longer labelled "Active"). Note
`/membership/billing` correctly still shows **Elite ACTIVE** for `qa-admin`, whose
elite row *is* active until 2026-12-02 — the fix is scoped to `cancelled` rows only.

**NOT DONE in D8:** purchasing a membership (needs HitPay sandbox checkout), and the
club create/join flow.

---

## D9 — MCP connector

| Check | Result |
|---|---|
| `/.lovable/oauth/consent` with no `authorization_id` | **PASS (graceful)** — "Connection request failed — Missing authorization_id", 353 c, no error surface |

**D9-F2 (P3)** — that route logs one console error (`Error: Missing authorization_id`
thrown in `beforeLoad`) even though it renders a clean message. Throw-then-render is
noisy; a guard returning the error state would keep the log clean.

**BLOCKED:** the consent page with a *real* `authorization_id`, and allow/deny →
grant behaviour, need the owner to approve registering one MCP OAuth test client
(§4 row 21). 110 tools are inventoried and the `[code]` error contract is proven.

---

## D11 — Performance, accessibility, SEO (INP only)

INP measured with a `PerformanceObserver({type:"event"})` and **real Playwright
clicks** (synthetic `dispatchEvent` produces no Event Timing entries — the first
attempt returned zero events for that reason). Threshold: ≤200 ms good, ≤500 ms NI.

| Page | Interactions | Events | Median | p98 | Max | Verdict |
|---|---|---|---|---|---|---|
| `/store` | 3 | 16 | 136 ms | 136 ms | 136 ms | **GOOD** |
| `/sessions` | 3 | 40 | 144 ms | **1 232 ms** | 1 232 ms | **POOR** |
| `/` | 0 (no eligible above-fold control) | — | — | — | — | not measured |
| `/leagues` | 2 | 0 | — | — | — | not measured |

**D11-F1 (P2) — `/sessions` has a 1.2 s interaction.** Median is a healthy 144 ms but
the tail reaches 1 232 ms, i.e. one click blocked the main thread for over a second
(six times the "good" budget). `/store` is clean at 136 ms, so this is specific to the
sessions surface — most likely the map/list hydrate or a filter re-render.

`/` and `/leagues` produced no Event Timing entries (controls below the fold or
covered by the bottom bar), so they remain **UNVERIFIED** for INP rather than passing.

---

## D13 — Accounts & auth

13 routes, **13/13 render, 0 error surfaces, 0 console errors** (except D9-F2 above).

| Route | Final URL | Result |
|---|---|---|
| `/signup` | `/login?tab=signup` | **PASS** — "Join the movement. Create your ILWIR Sports account.", SIGN IN / SIGN UP tabs, **PREMIUM CONSENT** with Terms / Privacy / Community checkboxes (V2026.05.19) |
| `/login` | `/login` | **PASS** — "Welcome back.", SIGN IN / SIGN UP / FORGOT PASSWORD, OR, **CONTINUE WITH GOOGLE**, **CONTINUE WITH APPLE** |
| `/forgot-password` | `/forgot-password` | **PASS** — "Enter your email and we'll send a secure link to reset it." |
| `/reset-password` (no token) | `/reset-password` | **PASS** — **"Link expired. This reset link is invalid or has already been used."** + "RESET LINK NO LONGER VALID — reset links expire after a short time and can only be used once." This is the §3.3 "expired or reused link is refused politely" requirement, satisfied |
| `/onboarding/gender` | `/onboarding?section=gender` | **PASS** — "Step 2 of 6, Sport, gender & phone, 0 of 3 sections complete", 2/6, "01 · WHAT DO YOU PLAY?" |
| `/onboarding/phone` | `/onboarding?section=phone` | **PASS** — same shell, section routed correctly (resume works) |
| `/settings/phone` | `/settings/phone` | **PASS** — "Mobile number — No number on file", "Only your captain and ILWIR see it. Never shared." |
| `/settings/data/export` | `/settings/data/export` | **PASS** — "Data & Security — Own your data", Export my data, JSON |
| `/settings/data/delete` | `/settings/data/delete` | **PASS** — same VAULT surface, delete path present |
| `/admin/login` | `/admin/login` | **PASS** — "Admin console — Restricted area · staff only", "Unauthorized access is prohibited", Google option |
| `/admin/forgot-password` | `/admin/forgot-password` | **PASS** — "Reset password — Admin console recovery" |
| `/admin/auth-emails` (signed out) | `/admin/login?redirect=%2Fadmin%2Fauth-emails` | **PASS — admin gate holds**, deep-link preserved |
| `/.lovable/oauth/consent` | same | **PASS (graceful)** — see D9 |

**OWNER-ONLY, still not done (all require typing a password/OTP or reading an inbox):**
submitting a real sign-up; entering a real OTP; wrong-OTP / expired-OTP / resend
messages; the confirmation email arriving within 60 s; a real password-reset round
trip (old password fails, new works); sign-out-everywhere and the two-device test;
phone verification. **These are not agent-doable and must not be marked PASS.**
