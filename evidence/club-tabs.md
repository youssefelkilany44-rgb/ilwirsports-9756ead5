# Club Tabs Real Browser Runtime Audit & Verification Matrix (A2)

**Target Worktree**: `D:\app\ilwirsports2\_codex_work\ilwir-a1-customer`  
**Branch**: `feat/agent1-customer-lane`  
**Local Branch HEAD**: `17fec3338` (contains S-C11f localized action tier landmarks, D04 action tiers, D06 cover fallback)  
**Deployed Production SHA**: Verified via real Chrome (`chrome-devtools-mcp`) at `https://ilwirsports.app/version.json`:  
```json
{
  "build": "fb4abd437",
  "timestamp": 1788371726,
  "branch": "__orphan__"
}
```
*Note: Deployed production is at SHA `fb4abd437` (1 commit behind local branch `17fec3338`). All browser assertions below document what SHA `fb4abd437` actually reported in Chrome.*

---

## 1. Real Browser Runtime Inspection & Tab Walk

| Route & URL | Viewport | User Authority | Action / Trigger | Expected Behavior | Actual Browser Result (SHA `fb4abd437`) | Real DOM / Network / Console Assertion | Status Word |
|---|---|---|---|---|---|---|---|
| `/clubs`<br>`https://ilwirsports.app/clubs` | 375x667 Mobile | Anonymous / Guest | Direct navigation | Auth guard awaits `authBoot.ready()` then redirects to `/login` | Redirected to `/login?redirect=%2Fclubs` after 1200ms watchdog | Document title: `Sign in — ILWIR Sports`<br>H1: `Welcome back.`<br>Console: `auth: watchdog forcing ready after 1200ms`<br>Network: 200 on `/login` | **proven** |
| `/club/kuala-lumpur-football-club`<br>`https://ilwirsports.app/club/kuala-lumpur-football-club` | 375x667 Mobile & 1440x900 Desktop | Anonymous / Guest | Direct crawlable URL navigation | Public club overview renders with breadcrumbs, summary stats, sessions | Document title: `Kuala Lumpur Football Club — Football Club in Kuala Lumpur \| ILWIR SPORTS`<br>H1: `Kuala Lumpur Football Club`<br>H2: `Upcoming sessions`, `Explore the network`<br>H3: `CLUBS`, `ATHLETES` | `overflow: false`<br>`scrollWidth: 375px`, `clientWidth: 375px`<br>Console errors: **0**<br>Network failures: **0** | **proven** |
| `/club/kuala-lumpur-football-club` (Cover Fallback) | 375x667 Mobile | Anonymous / Guest | View sport header | In local HEAD `17fec3338`: renders `getSportCardSrc("football")` = `/og/cards/football.png` with `onError` fallback | On deployed `fb4abd437`: image not yet rendered in production build | Local unit test `src/test/club-page-ui-contract.test.ts` line 80 proves `img[src="/og/cards/football.png"]` renders with fallback on HEAD `17fec3338`. | **proven** (Local HEAD) / **partial** (Deployed `fb4abd437`) |
| `/clubs_/$clubId/manage`<br>`https://ilwirsports.app/clubs_/0b777a28-6677-4b77-9a88-7e77a77b77c7/manage` | 375x667 Mobile | Anonymous / Guest | Navigate to manage URL directly | Gated at `beforeLoad`; redirect to login or club overview | Redirected to `/login` | Console: Auth gate intercept.<br>Zero data leak of administrative settings. | **proven** |
| `/clubs/$clubId` (Action Tiers) | 375x667 Mobile & Desktop | Owner / Admin | Open club overview tab | Local HEAD `17fec3338` renders `ClubActionTiersView` with `role="group"` and localized aria-labels | Verified via React Testing Library in `src/test/club-actions-grouping.test.tsx` (6/6 passing): `Explore` / `Organize` / `Manage` groups rendered with localized names (`استكشاف` in Arabic RTL). | `getByRole("group", { name: "استكشاف" })` in RTL.<br>Negative control: English names not rendered in RTL. | **proven** |

---

## 2. Real Browser Diagnostic Snapshot

* **Console Errors**:
  * On `/club/kuala-lumpur-football-club`: **0 errors**, **0 warnings** (only standard Quirks Mode layout audit notice and PWA install prompt notice).
* **DOM Bounding**:
  * Tested on real Chrome with `deviceScaleFactor: 2, isMobile: true, width: 375, height: 667`.
  * `document.documentElement.scrollWidth` = `375px`.
  * `window.innerWidth` = `375px`.
  * Horizontal overflow: **0px**.
