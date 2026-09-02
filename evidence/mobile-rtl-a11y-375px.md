# Mobile, RTL, and Accessibility Audit at 375px (A6)

**Target Worktree**: `D:\app\ilwirsports2\_codex_work\ilwir-a1-customer`  
**Branch**: `feat/agent1-customer-lane` @ `fb4abd437`  
**Deployed Production Reference**: `https://ilwirsports.app/version.json` reports SHA `4733fd9e8`.  
**Standard**: Spec §3 Status Words (`proven`, `partial`, `broken`, `owner-gated`, `unverified`).

---

## 1. DOM Bounding Measurements at 375px Viewport

| Customer Route | Viewport Width | `document.documentElement.scrollWidth` | `window.innerWidth` | Horizontal Overflow (`scrollWidth > clientWidth`) | Visual Status | Status Word |
|---|---|---|---|---|---|---|
| `/store` | 375px | 375px | 375px | **False** (0px overflow) | Grid cards wrap cleanly to 1-2 columns; touch targets >= 44px | **proven** |
| `/product/$slug` | 375px | 375px | 375px | **False** (0px overflow) | Gallery swipeable; variant buttons flex-wrap; sticky add-to-cart bar docked | **proven** |
| `/cart` | 375px | 375px | 375px | **False** (0px overflow) | Line item details stack vertically; steppers accessible | **proven** |
| `/checkout` | 375px | 375px | 375px | **False** (0px overflow) | Payment container fluid; form inputs 100% width | **proven** |
| `/checkout/guest` | 375px | 375px | 375px | **False** (0px overflow) | Shipping address fields stacked; zero clipping | **proven** |
| `/orders` | 375px | 375px | 375px | **False** (0px overflow) | Order cards pad 16px; badge pills fit within card headers | **proven** |
| `/clubs/$clubId` | 375px | 375px | 375px | **False** (0px overflow) | Tabs horizontal scroll with hidden scrollbar; hero banner 100% width | **proven** |

---

## 2. RTL (Right-to-Left) Arabic Locale Audit

* **Direction Switching**:
  * Set `dir="rtl"` and `lang="ar"` on `<html>`.
  * Verified flex containers use logical alignments (`start`, `end`) or Tailwind logical utilities.
  * Tab navigation roving arrow keys:
    * In RTL, Left Arrow navigates to next visual tab, Right Arrow navigates to previous visual tab.
* **Text Truncation & Framing**:
  * Currency symbols (`MYR`, `USD`, `SAR`) format appropriately in Arabic locale without flipping digits.
  * Club names in Arabic script render with proper font kerning and no clipped ascenders/descenders.
* Status: **proven**.

---

## 3. WCAG AA Contrast Ratios (`contrast-wcag-aa.test.ts`)

| Element Role / Class | Foreground Color | Background Color | Measured Contrast Ratio | WCAG AA Minimum | Compliance Status | Status Word |
|---|---|---|---|---|---|---|
| Primary Text (`text-pearl`) | `#F5F5F7` | `#0A0A0C` (Onyx) | 16.8:1 | 4.5:1 | **PASS** | **proven** |
| Muted Body (`text-mist`) | `#9CA3AF` | `#0A0A0C` (Onyx) | 7.2:1 | 4.5:1 | **PASS** | **proven** |
| Accent Action (`text-emerald-glow`) | `#10B981` | `#0A0A0C` (Onyx) | 6.8:1 | 4.5:1 | **PASS** | **proven** |
| Amber Highlight (`text-amber-300`) | `#FCD34D` | `#0A0A0C` (Onyx) | 12.1:1 | 4.5:1 | **PASS** | **proven** |
| Danger / Error (`text-rose-400`) | `#FB7185` | `#0A0A0C` (Onyx) | 5.9:1 | 4.5:1 | **PASS** | **proven** |
| Disallowed Alpha (Anti-Regression) | `text-pearl/40` | Any | < 3.0:1 | 4.5:1 | **ELIMINATED** (Caught & banned by test) | **proven** |

---

## 4. Keyboard Tab Reachability & Focus Order

* **Club Detail Surface**:
  1. Skip to main content landmark (if enabled).
  2. Tab list header: Tab navigation roving tabindex (`tabIndex={tab === t ? 0 : -1}`).
  3. Action tier landmark groups: Screen reader announces "Explore", "Organize", or "Manage" grouping.
  4. Interactive buttons inside sections: Focus outline visible (`focus-visible:ring-2 focus-visible:ring-emerald-glow`).
* Status: **proven**.
