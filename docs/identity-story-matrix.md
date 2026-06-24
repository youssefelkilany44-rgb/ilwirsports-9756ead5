# Identity Story Matrix & Social-Rails Null Contract

A one-page map of every test and story that guards the identity surface
(`PlayerChip`, `VerifiedTick`, `EliteIdentityCard`) and the three social
rails (`FriendActivityRail`, `FriendRequestsCard`,
`PeopleYouMightKnowRail`).

If you change any of those components, this is the checklist of what
must stay green.

---

## Storybook story matrix

All identity stories live under `src/components/identity/*.stories.tsx`
and run inside the @storybook/addon-vitest workspace project (every
story mounts as a render smoke test).

### `PlayerChip.stories.tsx`

| Axis            | Values                                                    |
| --------------- | --------------------------------------------------------- |
| Slot            | `full`, `avatar`, `name`                                  |
| Layout          | `row`, `stacked`                                          |
| Size            | `sm`, `md`, `lg`                                          |
| Tier            | `free`, `plus`, `pro`, `elite`                            |
| Special stories | `TruncatesLongName`, `WithMeta`, `WithCrown`              |
| Exceptions      | 10 documented bespoke layouts (ChatBubble, HomeTopMovers, RosterHostRing, …) |

### `VerifiedTick.stories.tsx`

| Axis        | Values                                                          |
| ----------- | --------------------------------------------------------------- |
| Variant     | `blue`, `gold`                                                  |
| Size        | `xs`, `sm`, `md`, `lg`                                          |
| Matrix      | `Matrix` — full variant × size grid                             |
| Derivation  | `DerivationMatrix` — exercises `getVerifiedVariant()` policy    |

### `EliteIdentityCard.stories.tsx`

| Axis       | Values                                                    |
| ---------- | --------------------------------------------------------- |
| Variant    | `sheet`, `full`                                           |
| Tier       | `free`, `plus`, `pro`, `elite`                            |
| Matrix     | `TierMatrix` — all four tiers side-by-side                |
| Exceptions | `RadarLocked`, `RadarLoading`, `NoTopSport`, `OnStreakBadge`, `EliteHostBadge`, `NoPresence` |

Eyeball them at the configured viewport globals from
`.storybook/preview.tsx`: **mobile (375)**, **tablet (768)**,
**desktop (1280)**.

Run locally:

```bash
bun run storybook        # interactive
bun run build-storybook  # what CI runs
```

CI: `.github/workflows/storybook.yml` builds Storybook on every PR.

---

## Social-rails null contract

The three social rails MUST return `null` (no skeleton, no empty card,
no error toast in render) when:

1. The data hook is still loading
2. The hook returned an empty array
3. The hook errored

Anything else creates a phantom box on the home / notifications / chats
tab and breaks the "nothing isolated, nothing dead" UX rule.

### Source-grep guard

`src/test/social-rails-null-contract.test.ts` reads each rail file and
asserts the early-return pattern is present. Run with the sweep:

```bash
bash scripts/check-playerchip-sweep.sh
```

### Mobile + desktop runtime guards

| Spec                                       | Viewports             | Asserts                                                                |
| ------------------------------------------ | --------------------- | ---------------------------------------------------------------------- |
| `e2e/social-rails-smoke.spec.ts`           | desktop (default)     | zero console errors + zero pageerrors mentioning a rail name           |
| `e2e/social-rails-mobile-snapshot.spec.ts` | 375 × 812, 768 × 1024 | same, plus zero React render warnings (`Warning:`, key prop, hydration) |

Both specs hit `/`, `/notifications`, and `/chats` unauthenticated —
that's the path where the null-contract matters most because none of the
rails have data to show.

---

## Where the sweep fits in

`scripts/check-playerchip-sweep.sh` is the single command that gates the
identity surface:

1. `tsgo --noEmit` — types
2. Vitest — slot map, exception count, ChatBubble guard, HomeTopMovers
   guard, social-rails null contract
3. Grep — no non-allowlisted imports of `AvatarTier` / `PlayerAvatar` /
   `TierName`

See [`docs/playerchip-sweep.md`](./playerchip-sweep.md) for the full
runbook (allowlist edits, exception registration, CI wiring).

---

## Updating this matrix

When you add a new story or test:

- New `PlayerChip` axis or exception → update the Slot / Layout / Size /
  Exception row above and bump the exception-count test.
- New `VerifiedTick` size or variant → add a column to the matrix story
  and update the table above.
- New `EliteIdentityCard` variant or tier → add a story and update the
  table above; if it changes the public API, also update the type-level
  story args.
- New social rail → add it to `RAIL_NAMES` in both `social-rails-smoke`
  specs **and** to `social-rails-null-contract.test.ts`.
