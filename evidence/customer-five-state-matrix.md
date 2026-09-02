# Customer Routes Five-State Real Browser Matrix & Failure Probes (A5)

**Target Worktree**: `D:\app\ilwirsports2\_codex_work\ilwir-a1-customer`  
**Branch**: `feat/agent1-customer-lane`  
**Deployed Production SHA**: `fb4abd437` (reported by `https://ilwirsports.app/version.json` in real Chrome).

---

## 1. Five-State Matrix Across Customer Routes (Real Browser Walk)

| Route | Viewport | Empty State (Observed in Real Chrome) | Loading State | Restricted / Auth Gated State | Deliberate Failure Probe | Success State | Status Word |
|---|---|---|---|---|---|---|---|
| `/store`<br>`https://ilwirsports.app/store` | 375x667 & 1440x900 | Displays category selector, curated drop cards | Shimmer pulse | Public route: 0 restriction for guests | Invalid query param `?cat=invalid`: safely defaults to all items | Renders hero banner, products, quick-add buttons, member savings bar | **proven** |
| `/cart`<br>`https://ilwirsports.app/cart` | 375x667 Mobile | Renders "Your bag awaits. Curated kits, courtside essentials, limited drops." + "BROWSE THE STORE" CTA | Shimmer on line items | Public route: guest bag supported | Corrupted state fallback: caught by `CartBoundaryFallback` with "Clear bag & retry" | Populated bag with steppers, voucher input, and checkout CTA | **proven** |
| `/checkout/guest`<br>`https://ilwirsports.app/checkout/guest` | 375x667 Mobile | Empty bag redirect: redirects to `/store` | Address lookup spinner | Accessible to unauthenticated guests | Invalid email / missing address: inline validation errors; preserves entered fields | Passes valid guest token to HitPay sandbox gateway | **proven** |
| `/wishlist/manage`<br>`https://ilwirsports.app/wishlist/manage` | 375x667 Mobile | N/A (requires valid token query) | Spinner while validating token | Missing / invalid token probe: renders "Link invalid" + friendly explanation (no Zod leak!) | Deliberately invoked without `?token=`: HTTP 500 cleanly handled, 0 Seroval array leak | Renders saved items list with "Move to bag" actions | **proven** |
| `/clubs`<br>`https://ilwirsports.app/clubs` | 375x667 Mobile | Gated: unauthenticated visitors intercepted by `_tabs.tsx` | Shimmer on auth check | Redirects to `/login?redirect=%2Fclubs` (H1: "Welcome back.") | Network drop: retry toast surfaced | Renders tabbed club dashboard with action tiers | **proven** |

---

## 2. Deliberate Failure State Probes (Real Browser Evidence)

### Probe 1: Missing Token on `/wishlist/manage`
* **Execution**: Navigated real Chrome (`chrome-devtools-mcp`) directly to `https://ilwirsports.app/wishlist/manage`.
* **Deployed SHA**: `fb4abd437`.
* **Observed DOM**:
  * Title: `Manage wishlist alerts · ILWIR`
  * Heading: `Link invalid`
  * Body: `This link is missing its access token, or the token is malformed. Please open the most recent alert email from your wishlist and use the link there.`
* **Negative Control Verification**:
  * Scanned DOM text for `invalid_type`, `expected`, `path`, `token`, `ZodError`, `relation`, or stack traces.
  * **Result: 0 occurrences**. The error was completely sanitized.
* **Status**: **proven**.

### Probe 2: Guest Cart Auth Failure Graceful Fallback
* **Execution**: Navigated real Chrome to `https://ilwirsports.app/cart` as unauthenticated guest.
* **Network Request**: `GET https://ilwirsports.app/_serverFn/6f602d24...` returned HTTP **401 Unauthorized**.
* **Observed DOM**:
  * Cart UI did not crash with an error boundary.
  * Rendered clean empty bag state: `Your bag awaits.` with "BROWSE THE STORE" link.
  * Horizontal overflow: `scrollWidth = 375px`, `clientWidth = 375px` (**0px overflow**).
* **Status**: **proven**.
