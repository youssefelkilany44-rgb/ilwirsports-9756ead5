# D13 — Accounts & auth (spec 021, Phase D)

Date: 2026-10-20. Live `https://ilwirsports.app`, deployed build `556481d6`. Driven with the
throwaway QA account `qa-d13@ilwirsports.app` (`48e37e36-6fa4-4509-9765-ee46c2cf484c`) and
`qa-buyerpro@ilwirsports.app` (onboarded, 8 orders). Credentials are read from the environment and
never written to the repo.

Scripts: `scripts/qa/d13-auth.mjs` (scenario run), `scripts/qa/d13-triage.mjs` (validation
triage), `scripts/qa/d13-signout.mjs` (sign-out discovery).

---

## 1. What was proven live — PASS

| Scenario | Result |
| --- | --- |
| `/login` renders | "Welcome back. Sign in to continue your journey." |
| `/login` empty submit | refused with a validation message |
| `/login` malformed e-mail (`not-an-email`) | refused, stays on `/login` |
| `/login` wrong password | stays on `/login`, shows **"Incorrect email or password"**, no crash |
| `/login` correct password | leaves `/login`, lands on `/onboarding` (account has not onboarded) |
| authenticated `/orders` | does **not** bounce to `/login` |
| `/admin/login` renders | "Restricted area · staff only" |
| plain player opens `/admin/users` | redirected away (`/onboarding?redirect=%2F`) — no admin content |
| `/signup` renders + empty submit | **"Please accept all three agreements to continue."** |
| `/forgot-password` renders + empty submit | refused with a validation message |
| uncaught page errors across the run | **0** |

Note on the signup case: the submit button is **enabled** (not disabled-until-valid), and the page
answers with an explicit consent message rather than a field error. That is a deliberate order of
validation (consent first), not a silent submit — my first script flagged it only because its regex
did not include the word "accept".

## 2. Not verified — and why

| Scenario | Blocker |
| --- | --- |
| OTP entry after sign-up | needs a real inbox and the owner's ✍ step |
| reset e-mail actually sent | **writes an e-mail** → named approval required; the form validation was tested, the send was not triggered |
| sign-up submit with a fresh address | creates an account and sends a confirmation e-mail → owner ✍ |
| onboarding completion (gender, phone) | not reached: the QA account stops at `/onboarding` by design |
| logout | see D13-F1 — no sign-out control was found to click |
| `settings.account` change-password, connections, active sessions | change-password needs the owner's ✍; connections need OAuth providers |

These are **unverified, not passed**. The D13 exit criterion (every scenario) is therefore not met.

## 3. Finding

**D13-F1 (P3) — sign-out is not discoverable.**
On an onboarded account (`qa-buyerpro`), the header exposes exactly seven controls — Home, Sessions,
Chats, Clubs, Deen, Store, Profile — and `/profile` adds "Open settings". `/settings/account` renders
its own chrome (Back + the same seven) with **no "Sign out" control in view**, and a text scan of the
page found none. A user who wants to sign out has no obvious path; on a shared device that is a real
problem, not a cosmetic one. Fix: put "Sign out" on `/settings/account` (it is the expected place) or
in the Profile menu, and label it unambiguously.

## 4. Observations that shape the lane

- The admin console and the app share one Supabase session but **different login screens**
  (`/login` vs `/admin/login`), and a non-staff user is bounced out of `/admin/*` rather than shown a
  role error (consistent with D4-F4).
- A brand-new account is funnelled to `/onboarding` before it can reach `/orders` — correct, and it
  also explains why no sign-out control exists at that stage (the onboarding shell has no account
  menu).
- Wrong-password handling is honest: one generic message, no hint about whether the address exists,
  which is the right anti-enumeration behaviour.

## 5. Lane verdict

The core credential flow — validation, refusal, success, session persistence and the admin gate —
is **proven working live with zero page errors**. The rest of D13 (OTP, reset send, sign-up,
onboarding, change-password) cannot be completed without the owner's ✍ steps and a named approval
for the outbound e-mail, and sign-out has no reachable control. **D13 is partially verified; it is
not closed.**
