
# Add a dedicated Hosting tab inside My Sessions

Scope: only `src/routes/_tabs.sessions.tsx` plus one tiny badge component. Cards, layout, sport row, primary segmented, nearby tab, and host creation flow are untouched. No backend changes — `listMySessionsGrouped` already returns `active`, `upcoming`, `hosting`, `invited`, `completed`, `archived`.

---

## 1. Sub-tab model

In `_tabs.sessions.tsx`, replace:

```ts
const MINE_SUBS = [
  { value: "active", label: "Active" },
  { value: "all",    label: "All" },
];
type MineSub = "active" | "all";
```

with:

```ts
const MINE_SUBS = [
  { value: "active",  label: "Active" },
  { value: "hosting", label: "Hosting" },
  { value: "history", label: "History" },
];
type MineSub = "active" | "hosting" | "history";
```

Update the `subTab` derivation (line 85-87) and the `setSubTab` URL contract accordingly. Default remains `active`. Stale `?sub=all` from old links falls back to `active`.

The pill row already uses `Segmented`-style markup with the shared `layoutId="sub-pill"` indicator (lines 600-617), so the third pill animates in for free with the existing emerald glow + spring transition.

## 2. Bucket mapping (drives `mineList`)

Replace the current `mineList` memo (lines 396-411) with a switch on the new `subTab`:

| Sub-tab  | Source buckets                                  |
|----------|-------------------------------------------------|
| active   | `active` ∪ `upcoming` ∪ `invited` (dedupe by id) |
| hosting  | `hosting` (already includes upcoming + live hosted; sorted asc by `start_at`) |
| history  | `completed` ∪ `archived`, sorted by `start_at` desc, plus past joined sessions already living in `completed` |

`hosting` rows in `listMySessionsGrouped` come from `sessions.host_id = userId`, so any newly created or edited session shows up after the next query refresh. The existing realtime invalidation block already invalidates `["my-sessions-grouped"]` on participant changes; we'll add a lightweight realtime listener on `sessions` rows where `host_id = me` (postgres_changes filter) so create / edit / cancel propagate live without manual refetch. If a generic invalidate is simpler, we'll just listen to any row in `sessions` for the current user and call `qc.invalidateQueries({ queryKey: ["my-sessions-grouped"] })`.

## 3. HOSTING badge on cards

Cards are not redesigned. We add a tiny absolute-positioned chip rendered as a sibling overlay inside the existing `SessionRow` (lines 769-804), only when `s.is_host === true` OR the session is rendered inside the Hosting sub-tab.

New file: `src/components/sessions/HostingBadge.tsx` — a 22px-tall pill, uppercase 10px tracking, emerald glow background with a subtle gold hairline outline, positioned `top-3 left-3` over the card image. Pure presentation, uses existing tokens (`--emerald-glow`, `--gold`, `glow-emerald-sm`).

```tsx
<span className="rounded-full border border-[color:color-mix(in_oklab,var(--gold)_55%,transparent)] bg-emerald-core/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow shadow-[0_0_14px_-4px_var(--emerald-glow)]">
  Hosting
</span>
```

In `SessionRow`, render it inside a non-interactive wrapper above the link overlay so taps still route to the detail page.

## 4. Hosting empty state

Reuse the existing `tabCopy` map in `SessionsList` (lines 966-974). Add/replace:

```ts
hosting: {
  title: "Bring athletes together.",
  description: "You haven’t hosted a session yet.",
},
history: {
  title: "Your history is empty",
  description: "Completed and past sessions will live here.",
},
```

The CTA already links to `/sessions/new` (host creation flow) — no change needed; just ensure the button label reads "Host Session" when `emptyTab === "hosting"`. Pass an optional `actionLabel` through `SessionsList`.

## 5. Animations

Wrap the sub-tab content area in `<AnimatePresence mode="wait">` with a `motion.div` keyed on `subTab` doing a 180ms `opacity + y:6` fade. Sub-pill indicator already animates via `layoutId="sub-pill"` (springSoft). No other motion changes — the directive forbids broader redesign.

## 6. Smart behavior

- New session → after `/sessions/new` create, the existing flow already invalidates `["my-sessions-grouped"]`; since `hosting` reads from that bucket, the new card appears immediately on tab return.
- Edit/cancel hosted session → handled by the new `sessions` realtime listener (Section 2).
- Cancelled hosted session moves from Hosting → History (because `archived` flows into `history`).

---

## Files

Edit:
- `src/routes/_tabs.sessions.tsx` — sub-tab list, `mineList` memo, `SessionsList` empty copy + optional action label, badge render in `SessionRow`, optional realtime hook on hosted sessions.

Create:
- `src/components/sessions/HostingBadge.tsx` — 30-line presentational chip.

Untouched:
- `PremiumSessionCard`, primary segmented, sport row, nearby flow, filter sheet, host creation flow, theme tokens, bottom nav.

## Out of scope (per directive)

- New host creation flow.
- Card redesign.
- Sessions layout redesign.
- Any change to nearby tab, filters, or backend functions.
