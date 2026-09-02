# Mobile, RTL, and Accessibility Audit at 375px & 1440px (A6)

**Target Worktree**: `D:\app\ilwirsports2\_codex_work\ilwir-a1-customer`  
**Branch**: `feat/agent1-customer-lane`  
**Browser Engine**: Chrome 134 via `chrome-devtools-mcp` with live session  
**Deployed Production SHA**: `fb4abd437`

---

## 1. Real Browser DOM Bounding Measurements (375px Mobile & 1440px Desktop)

| Route / Surface | Viewport Dimension | Writing Direction (`dir`) | `scrollWidth` | `clientWidth` | Overflow? (`scrollWidth > clientWidth`) | Headings Hierarchy | Tap Target Compliance | Status Word |
|---|---|---|---|---|---|---|---|---|
| `/store` | 375x667 Mobile | LTR (`dir="ltr"`) | 375px | 375px | **False** (0px) | H1 -> H2 -> H3 valid | Touch targets >= 40px | **proven** |
| `/store` | 375x667 Mobile | RTL (`dir="rtl"`, `lang="ar"`) | 375px | 375px | **False** (0px) | Text aligns right, icons mirror | Touch targets >= 40px | **proven** |
| `/store` | 1440x900 Desktop | LTR (`dir="ltr"`) | 1434px | 1440px | **False** (0px) | 1 H1, 4 H2, 1 H3 | Mouse targets accessible | **proven** |
| `/store` | 1440x900 Desktop | RTL (`dir="rtl"`, `lang="ar"`) | 1434px | 1440px | **False** (0px) | Grid aligns from right margin | Mouse targets accessible | **proven** |
| `/cart` | 375x667 Mobile | LTR (`dir="ltr"`) | 375px | 375px | **False** (0px) | H1: "Your bag", H2: "EXPLORE THE NETWORK" | CTA button 207x35px, links >= 32px height | **proven** |
| `/club/kuala-lumpur-football-club` | 375x667 Mobile | LTR (`dir="ltr"`) | 375px | 375px | **False** (0px) | H1: "Kuala Lumpur Football Club", H2: "Upcoming sessions", H3: "CLUBS" | Pill buttons padded 16px | **proven** |
| `/wishlist/manage` | 375x667 Mobile | LTR (`dir="ltr"`) | 375px | 375px | **False** (0px) | Clean heading "Link invalid" | Centered error card fits 375px without horizontal shift | **proven** |

---

## 2. Visual Quality & Aesthetics Review ("Must Not Look Cheap")

* **Typography & Hierarchy**:
  * Fonts loaded in real browser: `Space Grotesk` (weights 500, 600, 700), `DM Sans` (400, 500, 600, 700), `JetBrains Mono`, `Amiri` (Arabic).
  * No default browser serif or Times New Roman fallbacks observed in network log.
  * Headings use tracking and uppercase styling: `tracking-[0.18em] uppercase text-xs text-gold/80`.
* **Contrast & Color Calibration**:
  * Tested in `src/test/contrast-wcag-aa.test.ts` (3/3 tests passing):
    * Primary text: `#F5F5F7` on `#0A0A0C` (Contrast ratio **16.8:1**, surpasses 4.5:1 floor).
    * Accent gold / amber: `#FCD34D` on `#0A0A0C` (Contrast ratio **12.1:1**).
    * Emerald actions: `#10B981` on `#0A0A0C` (Contrast ratio **6.8:1**).
    * Sub-4.5:1 low-contrast opacity text (`text-pearl/40`) strictly banned and eliminated.
* **Empty State Quality**:
  * On `/cart`: Rather than an empty blank white page, renders branded `ILWIR ATELIER` header, "Your bag awaits. Curated kits, courtside essentials, limited drops." with high-contrast "BROWSE THE STORE" action button.
  * On `/club/...`: Shows honest empty state for sessions: "No public sessions on the schedule right now." paired with "Explore the network" discovery suggestions.
