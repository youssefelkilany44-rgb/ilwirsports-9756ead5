# PlayerChip Sweep — CI Contract & Runbook

The PlayerChip sweep keeps the identity surface consistent: every player
avatar / name / tier in the app must render through `<PlayerChip />` unless
the file is on a short, **documented exception list**. This doc explains
what the sweep enforces, how to run it locally, and how to update the
allowlist when a new exception is unavoidable.

---

## What the sweep enforces

`scripts/check-playerchip-sweep.sh` runs three layers in order:

### 1. `bunx tsgo --noEmit`
Full project TypeScript check. Catches type breakage from any PlayerChip
prop refactor or `DisplayTier` change.

### 2. Vitest suite
Four targeted source-grep test files:

| Test                                              | Asserts                                                                                |
| ------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `playerchip-slots.test.ts`                        | `slot=full/avatar/name`, `layout=row/stacked`, size map, 10 exception entries          |
| `chatbubble-playerchip-exception.test.ts`         | ChatBubble still uses raw `AvatarTier` (presence dot overlay can't be expressed)       |
| `home-top-movers-playerchip-exception.test.ts`    | HomeTopMoversRail keeps its bespoke stacked card with `ringClassName`                  |
| `social-rails-null-contract.test.ts`              | FriendActivityRail / FriendRequestsCard / PeopleYouMightKnowRail return null when empty |

### 3. Sweep grep
Greps `src/` for direct imports of the bypass primitives:

```text
from "@/components/identity/AvatarTier"
from "@/components/identity/PlayerAvatar"
from "@/components/identity/TierName"
```

Any hit **not on the allowlist** fails CI. The `asDisplayTier` /
`type DisplayTier` policy helpers are excluded — they aren't avatar/name
primitives.

---

## Running locally

```bash
bash scripts/check-playerchip-sweep.sh
```

Exit code:
- `0` — typecheck passes, all targeted tests pass, no non-allowlisted bypass imports.
- `1` — first failing layer aborts with a readable message.

---

## CI wiring

`.github/workflows/playerchip-sweep.yml` runs the script on:
- every PR touching `src/**` or the script itself
- every push to `main`

It uses `bun install --frozen-lockfile` to match the local dev shell.

---

## When you genuinely need a new exception

PlayerChip covers ~95 % of identity layouts. If you hit a real bespoke
case (presence overlay, ring color, Crown badge, stacked card with custom
typography, etc.):

1. **Confirm it can't be expressed** via existing PlayerChip props (`slot`,
   `layout`, `size`, `href`, `noOpen`, `className`). If a small PlayerChip
   prop addition would unblock it, prefer that over a new exception.
2. **Document the exception** in `src/components/identity/PlayerChip.tsx`
   header — append a numbered entry (`N. path/to/File.tsx — reason`).
3. **Bump the exception count test** in `playerchip-slots.test.ts`:

   ```ts
   it("documents every bespoke exception (10 numbered entries)", () => {
     for (let n = 1; n <= 10; n++) { /* update upper bound */ }
   });
   ```

4. **Add the file to the allowlist** in
   `scripts/check-playerchip-sweep.sh` under the `ALLOWLIST` variable.
   Match the existing escaping (`\.` for dots, character classes for
   alternation), e.g.:

   ```text
   src/routes/my_new_route\.tsx
   ```

5. **Re-run `bash scripts/check-playerchip-sweep.sh`** — it must come up
   green before merge.

### Removing an exception

When a file is migrated back to `<PlayerChip />`:

1. Delete the corresponding line from the `ALLOWLIST` and decrement the
   exception count loop in `playerchip-slots.test.ts`.
2. Remove the numbered entry from `PlayerChip.tsx` header (renumber
   subsequent entries).
3. Re-run the script.

---

## Related e2e coverage

`e2e/social-rails-smoke.spec.ts` visits the routes that mount the three
social rails and asserts they mount with zero console / page errors —
guarding the null-contract at runtime as well as in source.
