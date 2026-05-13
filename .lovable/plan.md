
# Sessions Tab Redesign — Sportall UX × ILWIR Luxury

Scope: only the Sessions page shell (`src/routes/_tabs.sessions.tsx`), a new fullscreen map route, and one new floating mini-card component. Session cards, bottom nav, colors, and theme tokens are untouched.

---

## 1. New Page Hierarchy

Replace the current 8-tab pill row + stacked filter rows with a clean 4-zone layout:

```text
┌──────────────────────────────────────────┐
│ Header (logo · barakah · notifications)  │  ← unchanged
├──────────────────────────────────────────┤
│ [🔍 Search premium glass field]  [🗺]    │  ← search + map button only
├──────────────────────────────────────────┤
│ All  Football  Badminton  Basketball ... │  ← single sport row, h-scroll
├──────────────────────────────────────────┤
│  ▌ My Sessions ▐    Nearby Sessions      │  ← primary segmented control
│   [ Active ] [ All ]                     │  ← secondary mini pills
├──────────────────────────────────────────┤
│ Session list (existing PremiumSessionCard│
│  + EmptyState — no card redesign)        │
└──────────────────────────────────────────┘
```

Removed from page: `WHEN_OPTIONS` (Anytime/Today/Tomorrow/Week) row, `FEE_OPTIONS` row, "Filters" advanced sheet button, inline `SessionMapView`, the 8-tab `SESSION_TABS` strip.

Kept logic (still wired, just not surfaced as visible filters): fee/when/skill/gender/visibility/radius state — defaults remain `any` so existing queries behave the same. Advanced filter sheet code stays in repo, simply unmounted from this page.

---

## 2. Tab Model

Two-level structure driven by URL search params (`?tab=mine|nearby&sub=…`):

| Primary | Secondary | Source data |
|---|---|---|
| My Sessions | Active · All | `listMySessionsGrouped` — Active = `grouped.active`, All = active+upcoming+hosting+invited de-duped |
| Nearby Sessions | Nearby · Trending | `listNearbySessions` — Nearby = current sort, Trending = sort by `joined_count` desc client-side |

Default tab: `nearby / nearby` (matches today's behavior).

---

## 3. Search & Sport Row

- Search bar: rounded-full, `bg-[var(--surface-glass)]`, hairline-soft border, subtle emerald inset glow on focus, leading `Search` icon, trailing clear `×` when filled.
- Map button: round 44px glass icon button with `MapPinned` icon to the right of the search field. Tap → navigates to new fullscreen route.
- Sport row: horizontal scroller using existing data from `sports` query. `[All]` chip prepended. Active chip uses emerald gradient + `glow-emerald-sm` already in tokens. `scroll-snap-type: x mandatory`, `snap-align: center`. Reuses `motion` + `LayoutGroup` for the active indicator.

---

## 4. Primary + Secondary Tabs

- Primary: reuse `Segmented` component (`src/components/ui/ilwir/Segmented.tsx`) — already has the sliding pill indicator, perfect Sportall feel. Two items: My / Nearby.
- Secondary: smaller compact pill row (`h-8`, `text-[11px] uppercase tracking-wider`) matching Segmented styling at `size="sm"`, swapped per primary tab.

---

## 5. Fullscreen Map Experience

New route: `src/routes/sessions.map.tsx` (page route, not a child of `_tabs`, so no bottom nav and full bleed).

Structure:

```text
┌──────────────────────────────────────────┐
│ ◀ Back  [🔍 search]  [Active][Football…] │  ← floating glass overlay
│                                          │
│                                          │
│         🟢 emerald pins                  │
│         🟡 gold featured pins            │
│            (clustered)                   │
│                                          │
│                                          │
│ ╭──────────────────────────────────────╮ │
│ │ ━━ Nearby Sessions  (drag handle)    │ │  ← bottom sheet
│ │ compact list synced w/ pins          │ │
│ ╰──────────────────────────────────────╯ │
└──────────────────────────────────────────┘
```

Behavior:
- Cinematic open: route transition fades preview then scales map in (`PageTransition` + custom `initial={{opacity:0,scale:1.04,filter:"blur(8px)"}}`).
- Reuses `SessionMapView` extended with: dark luxury tile layer (CartoDB `dark_all` URL), gold tone for `featured` markers, leaflet.markercluster (already-installed leaflet only — add cluster via simple radius grouping in JS to avoid new dep; if a dep is needed, `leaflet.markercluster` would be added).
- Tap pin → opens new `FloatingSessionMiniCard` component (glassmorphism, ~280px, title/sport/time/slots/distance/Quick Join CTA linking to `/sessions/$sessionId`).
- Bottom sheet: draggable using `framer-motion` drag with snap points (peek 96px / mid 50% / full 88%). Tapping a list row pans+zooms map and highlights pin.
- Floating top chips: `Active`, `Upcoming`, `Football` (current sport), `Friends` — drive same nearby query filters.
- Back arrow returns to `/sessions` preserving prior tab.

---

## 6. Interactions & Motion

- All tab swaps: `LayoutGroup` shared `layoutId` indicator (already used).
- List enter: existing `cardEnter` + staggered children.
- Sport chip tap: `whileTap={tap}` from `motion.ts`.
- Map open/close: `dur.cinematic` + `ease.spring`.
- Bottom sheet: `transitions.springSoft`.
- Empty states: `EmptyState` component with sport-aware copy ("No nearby football sessions tonight." / "Start one and bring athletes together." → CTA to `/sessions/new`).

---

## 7. Files to Touch

Edit:
- `src/routes/_tabs.sessions.tsx` — replace top section + tab system; keep grouped/nearby queries, realtime hook, infinite scroll, virtualizer, and `PremiumSessionCard` rendering exactly as-is.

Create:
- `src/routes/sessions.map.tsx` — fullscreen map route.
- `src/components/sessions/FloatingSessionMiniCard.tsx` — pin tap card.
- `src/components/sessions/MapBottomSheet.tsx` — draggable nearby list.
- `src/components/sessions/SessionsSearchBar.tsx` — extracted premium search field with map button slot.
- `src/components/sessions/SportChipsRow.tsx` — horizontal snap row with `[All]` + sports.

Untouched (per user directive):
- `PremiumSessionCard`, `SessionCard` and all chips/CTAs.
- `BottomNav`, theme tokens in `styles.css`.
- Existing filter persistence (still saves background defaults).

---

## Technical Notes

- URL contract: `?tab=mine|nearby` + `?sub=active|all|nearby|trending` + existing `?sport`, `?q`. Removed from URL surface (kept in localStorage only): `fee`, `when`, `skill`, `gender`, `visibility`.
- Trending sort: client-side `[...list].sort((a,b)=>(b.joined_count??0)-(a.joined_count??0))` — no server change.
- Dark map tiles: swap tile URL inside `SessionMapView` only when a new `theme="dark"` prop is passed (default keeps OSM for any other consumer).
- Cluster strategy: simple grid-bucketing in `mapMarkers` memo (no new deps) — pins within ~40px screen distance combine to a numeric badge marker.
- Auth lapse + realtime hooks remain identical.
- No DB migrations, no server function changes.
