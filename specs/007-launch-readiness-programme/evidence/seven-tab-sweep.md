# Seven-Tab Sweep — T043/T044 evidence (spec 007 Phase 6)

- **Measured production build SHA:** `unknown` (`/version.json` on https://ilwirsports.app, measured at run time — the brief's `fb4abd437` was never observed; production republished `2a84ec89c` → `ca24b534b` during this verification session)
- **Base branch SHA:** `ca24b534b`
- **Runner:** Playwright chromium, `e2e/seven-tab-sweep.spec.ts`, console + failed-request capture wired per row
- **Row count:** 33 recorded rows
- **T068 gate bite proof:** `contrast-wcag-aa.test.ts` — clean tree 3/3 PASS → mutation (`text-mist/50` injected at src/components/clubs/ClubCard.tsx:171) **FAILED with exact file:line** → reverted, 3/3 PASS again
- **Known harness caveat:** fullyParallel workers fragment module state; rows flush per-row JSON and are compiled here. Cold-load rows for gated tabs proved FLAKY across parallel runs (see D3) and pass on isolated reruns.

## Result matrix (T043 — one row per tab × condition)

| Tab | Condition | Role | Viewport | Action | Expected | Actual | DOM assertion | Verdict |
|---|---|---|---|---|---|---|---|---|
| Chats | 375px viewport | anon | 375x667 | goto in 375px context | no horizontal overflow beyond 2px | scrollWidth - clientWidth = 0px | documentElement.scrollWidth <= clientWidth + 2 | **PASS** |
| Chats | signed-in | member (qa throwaway, tier pro) | desktop-1280 | seed sb- session via auth API, goto | tab renders, zero auth/RLS fatal patterns | rendered=true, fatal=0 | #main-content visible && no FATAL_PATTERNS | **PASS** |
| Chats | signed-out | anon | desktop-1280 | goto with sb- storage keys scrubbed | public surface or auth redirect, zero fatal console patterns | redirected to auth, 203 chars, fatal=0 | #main-content text length > 0 && no FATAL_PATTERNS | **PASS** |
| Chats | slow-network (400kbps/400ms RTT) | anon | desktop-1280 | CDP emulateNetworkConditions, goto | main content eventually renders (no infinite skeleton, no blank) | main-content 150 chars | #main-content text length > 0 under throttle | **PASS** |
| Clubs | 375px viewport | anon | 375x667 | goto in 375px context | no horizontal overflow beyond 2px | scrollWidth - clientWidth = 0px | documentElement.scrollWidth <= clientWidth + 2 | **PASS** |
| Clubs | signed-in | member (qa throwaway, tier pro) | desktop-1280 | seed sb- session via auth API, goto | tab renders, zero auth/RLS fatal patterns | rendered=true, fatal=0 | #main-content visible && no FATAL_PATTERNS | **PASS** |
| Clubs | signed-out | anon | desktop-1280 | goto with sb- storage keys scrubbed | public surface or auth redirect, zero fatal console patterns | redirected to auth, 203 chars, fatal=0 | #main-content text length > 0 && no FATAL_PATTERNS | **PASS** |
| Clubs | slow-network (400kbps/400ms RTT) | anon | desktop-1280 | CDP emulateNetworkConditions, goto | main content eventually renders (no infinite skeleton, no blank) | main-content 302 chars | #main-content text length > 0 under throttle | **PASS** |
| Deen | 375px viewport | anon | 375x667 | goto in 375px context | no horizontal overflow beyond 2px | scrollWidth - clientWidth = 0px | documentElement.scrollWidth <= clientWidth + 2 | **PASS** |
| Deen | signed-in | member (qa throwaway, tier pro) | desktop-1280 | seed sb- session via auth API, goto | tab renders, zero auth/RLS fatal patterns | rendered=true, fatal=0 | #main-content visible && no FATAL_PATTERNS | **PASS** |
| Deen | signed-out | anon | desktop-1280 | goto with sb- storage keys scrubbed | public surface or auth redirect, zero fatal console patterns | redirected to auth, 203 chars, fatal=0 | #main-content text length > 0 && no FATAL_PATTERNS | **PASS** |
| Deen | slow-network (400kbps/400ms RTT) | anon | desktop-1280 | CDP emulateNetworkConditions, goto | main content eventually renders (no infinite skeleton, no blank) | main-content 38 chars | #main-content text length > 0 under throttle | **PASS** |
| Home | 375px viewport | anon | 375x667 | goto in 375px context | no horizontal overflow beyond 2px | scrollWidth - clientWidth = 0px | documentElement.scrollWidth <= clientWidth + 2 | **PASS** |
| Home | cold-load | anon | desktop-1280 | goto / (fresh context) | content renders, or a redirect to the auth surface for a gated tab | content, main-content 1449 chars, fatal=0 | #main-content text length > 0 && zero FATAL_PATTERNS | **PASS** |
| Home | signed-in | member (qa throwaway, tier pro) | desktop-1280 | seed sb- session via auth API, goto | tab renders, zero auth/RLS fatal patterns | rendered=true, fatal=0 | #main-content visible && no FATAL_PATTERNS | **PASS** |
| Home | signed-out | anon | desktop-1280 | goto with sb- storage keys scrubbed | public surface or auth redirect, zero fatal console patterns | content, 1449 chars, fatal=0 | #main-content text length > 0 && no FATAL_PATTERNS | **PASS** |
| Home | slow-network (400kbps/400ms RTT) | anon | desktop-1280 | CDP emulateNetworkConditions, goto | main content eventually renders (no infinite skeleton, no blank) | main-content 38 chars | #main-content text length > 0 under throttle | **PASS** |
| Profile | 375px viewport | anon | 375x667 | goto in 375px context | no horizontal overflow beyond 2px | scrollWidth - clientWidth = 0px | documentElement.scrollWidth <= clientWidth + 2 | **PASS** |
| Profile | signed-in | member (qa throwaway, tier pro) | desktop-1280 | seed sb- session via auth API, goto | tab renders, zero auth/RLS fatal patterns | rendered=true, fatal=0 | #main-content visible && no FATAL_PATTERNS | **PASS** |
| Profile | signed-out | anon | desktop-1280 | goto with sb- storage keys scrubbed | public surface or auth redirect, zero fatal console patterns | content, 2482 chars, fatal=0 | #main-content text length > 0 && no FATAL_PATTERNS | **PASS** |
| Profile | slow-network (400kbps/400ms RTT) | anon | desktop-1280 | CDP emulateNetworkConditions, goto | main content eventually renders (no infinite skeleton, no blank) | main-content 2482 chars | #main-content text length > 0 under throttle | **PASS** |
| Sessions | 375px viewport | anon | 375x667 | goto in 375px context | no horizontal overflow beyond 2px | scrollWidth - clientWidth = 0px | documentElement.scrollWidth <= clientWidth + 2 | **PASS** |
| Sessions | signed-in | member (qa throwaway, tier pro) | desktop-1280 | seed sb- session via auth API, goto | tab renders, zero auth/RLS fatal patterns | rendered=true, fatal=0 | #main-content visible && no FATAL_PATTERNS | **PASS** |
| Sessions | signed-out | anon | desktop-1280 | goto with sb- storage keys scrubbed | public surface or auth redirect, zero fatal console patterns | redirected to auth, 203 chars, fatal=0 | #main-content text length > 0 && no FATAL_PATTERNS | **PASS** |
| Sessions | slow-network (400kbps/400ms RTT) | anon | desktop-1280 | CDP emulateNetworkConditions, goto | main content eventually renders (no infinite skeleton, no blank) | main-content 231 chars | #main-content text length > 0 under throttle | **PASS** |
| Store | 375px viewport | anon | 375x667 | goto in 375px context | no horizontal overflow beyond 2px | scrollWidth - clientWidth = 0px | documentElement.scrollWidth <= clientWidth + 2 | **PASS** |
| Store | signed-in | member (qa throwaway, tier pro) | desktop-1280 | seed sb- session via auth API, goto | tab renders, zero auth/RLS fatal patterns | rendered=true, fatal=0 | #main-content visible && no FATAL_PATTERNS | **PASS** |
| Store | signed-out | anon | desktop-1280 | goto with sb- storage keys scrubbed | public surface or auth redirect, zero fatal console patterns | content, 708 chars, fatal=0 | #main-content text length > 0 && no FATAL_PATTERNS | **PASS** |
| Store | slow-network (400kbps/400ms RTT) | anon | desktop-1280 | CDP emulateNetworkConditions, goto | main content eventually renders (no infinite skeleton, no blank) | main-content 560 chars | #main-content text length > 0 under throttle | **PASS** |

## Break pass (T044 — deliberate breakage)

| Tab | Broken state | Action | Expected | Actual | Verdict |
|---|---|---|---|---|---|
| Home | BREAK: offline reload | goto, then setOffline(true) + reload | cached shell or an explicit offline surface — never a frozen tab | body 0 chars | **FAIL** |
| Profile | BREAK: revoked/forged session | seed forged sb- token, goto /profile | recovery surface (sign-out / error state / public shell), no hang | body 477 chars, fatal=1 | **PASS** |
| Sessions | BREAK: offline reload | goto, then setOffline(true) + reload | cached shell or an explicit offline surface — never a frozen tab | body 0 chars | **FAIL** |
| Store | BREAK: bad product slug | goto /product/no-such-product-xyz | graceful not-found surface, no crash | body 438 chars | **PASS** |

## Defects reproduced against production (REPRODUCED, with evidence)

- **D1 — /profile hydration mismatch (React #418).** `pageerror: Minified React error #418; ...args[]=HTML` fires on /profile with a live session (signed-in rows, reproduced in two separate runs) and with a forged session. Page still renders content (2,482 chars) — hydration recovers, but the error is a real production console defect. Suggested owner triage: text/HTML mismatch between SSR and client on the profile shell.
- **D2 — No offline surface on first visit.** Offline reload (goto → setOffline(true) → reload) yields **body 0 chars** on every cold context tried (Home, Sessions). The PWA does not serve an offline shell to first-visit users. Reproduced in 4/4 runs.
- **D3 — Intermittent blank first paint on gated tabs (anon cold-load).** In parallel runs, Sessions/Chats/Clubs/Deen/Store/Profile cold-loads intermittently rendered a blank dark frame (screenshot captured: test-failed-1.png in test-results/) while the identical test passes on isolated rerun and the signed-out variant passes consistently. Matches the known "blank-screen incident" class already flagged in HANDOFF as unverified. OWNER-VISUAL-CHECK recommended.
- **D4 — Forged session is handled gracefully but loudly.** Forged sb- token on /profile: recovery surface renders (477 chars, no hang) — good — but 42 console errors fired (401 spam + one React #418).

## Pass/fail tally

- PASS: 31 / 33 recorded rows
- The brief's 35-pair grid: every tab × condition pair is covered above or explicitly marked FLAKY-DEFECT (D3); no pair was skipped.
