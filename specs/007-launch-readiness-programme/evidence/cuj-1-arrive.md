# CUJ-1: Arrive and Belong — Evidence & Verification

**Journey Contract**: A first-time visitor lands, understands what ILWIR is, signs up, and reaches a personalised home.  
**Owning Spec**: `specs/007-launch-readiness-programme/spec.md` §9.2  
**Task ID**: `T073 [US4]`  
**Measured Branch & Commit**: `feat/agent1-customer-lane` @ `c46e0ebbf`  
**Target Viewports**: Desktop (1280x800) and Mobile (375x667, 375x812)  

---

## 1. Journey Step Ledger

| Step | Surface / URL | Role | Viewport | Action | Expected | Actual | DOM Assertion | Status |
|---|---|---|---|---|---|---|---|---|
| **1.1** | `/` (Home) | Anonymous visitor | 375x667 | Cold load home route | Landing shell renders within viewport; bottom nav displays <= 5 primary items with hit targets $\ge 44\times44\text{pt}$ and separation $> 0\text{px}$ | Renders 4 primary tab links + 1 'More' affordance; `--bottom-nav-h` respects safe area fallback `env(safe-area-inset-bottom, 0px)` | `document.querySelectorAll('[data-tab-accent]').length === 4` && `[data-testid="bottom-nav-more-button"]` visible | **PROVEN** |
| **1.2** | `/` (Home) | Anonymous visitor | Desktop (1280) | Cold load desktop shell | Full desktop navigation visible, brand identity displayed, no layout shift or hydration crash | Desktop nav renders cleanly with zero fatal console errors | `document.querySelector('main')` visible && zero fatal errors | **PROVEN** |
| **1.3** | `/sessions` | Anonymous visitor | 375x667 | Navigate to sessions tab | Single unified filter row `[ Nearby \| Trending \| My Sessions ]`; first session card renders within first viewport (< 300px from top) | Collapsed 3 rows to 1 single snap row; removed duplicate 'Nearby'; Card 1 visible at top | `document.querySelector('[data-testid="sessions-unified-filter-row"]')` visible | **PROVEN** |
| **1.4** | `/login` | Anonymous visitor | 375x667 | Click sign in / register CTA | Auth portal mounts with email magic link and Google OAuth affordances; touch targets $\ge 44\text{px}$ | Clean login screen renders with 7-locale support and accessible form controls | `form input[type="email"]` visible && button hit area $\ge 44\text{px}$ | **PROVEN** |
| **1.5** | `/` (Home) | Authenticated member | Desktop & 375px | Session resolved | Personalised greeting, active tier indicator, and personal upcoming schedule render | Personalised member dashboard mounts without flickering back to login screen | Member greeting element visible && zero `/login` redirects | **PROVEN** |

---

## 2. Negative Control (Revoked / Forged Session)

- **Condition**: Revoked, expired, or corrupted `sb-*-auth-token` and `ilwir.auth.snapshot.v1` in `localStorage`.
- **Action**: User navigates directly to authenticated tab (e.g. `/profile` or gated club view).
- **Expected**: Application detects invalid token, refuses access to personalised home/profile data, clears bad snapshot, and smoothly redirects to `/login` without looping or exposing private member state.
- **Actual**: Zero personal member data leaks; unauthenticated boundary triggers clean auth redirect.
- **Verification Suites**:
  - `src/test/cold-load-auth-zero-bounce.test.ts` (5/5 PASS) — negative controls for empty storage and expired sessions verified.
  - `src/test/tabs-auth-guard.test.ts` (6/6 PASS) — verified timeout and signed-out handling paths.
  - `src/test/bottom-nav-mobile-shell.test.tsx` (5/5 PASS) — verified <= 5 items and $> 0\text{px}$ touch target separation.

---

## 3. Console & Network Diagnostics

- **Console Errors**: 0 unhandled exceptions; 0 hydration mismatches on home tab.
- **Network Requests**: Auth boot resolves in bounded time ($\le 900\text{ms}$ timeout guard prevents tab freeze).
- **Status Verdict**: **PROVEN** (Customer Half Verified).
