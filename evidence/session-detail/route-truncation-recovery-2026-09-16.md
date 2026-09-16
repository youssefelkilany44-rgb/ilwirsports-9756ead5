# Session detail route — truncation and recovery

Date: 2026-09-16
Branch: `implement/spec-kit-phase-b-2026-09-16`
File: `src/routes/sessions.$sessionId.tsx`

## 1. The defect

The branch copy of the route (blob `812e63a574f4007230c8937485041fab010e5a7b`,
79,601 B) was **truncated mid-JSX**. Verbatim tail of the broken file:

```
                        <span className="text-center text-[11px] text-m
```

No closing `span`, no closing `StickyBottomLayout`, no closing component, no
file tail. This was produced by a whole-file write through a channel that
caps content at roughly 80 KB; the write reported success, so the truncation
was silent. The same cap had already truncated one earlier attempt
(`177728a`), which is why the file had to be rewritten a second time.

Consequence: **T082 was NOT `CODE_READY`** while that blob was on the branch.
The classifier work was correct, but the route that consumed it could not
compile.

## 2. Recovery method (as executed)

1. Fetched the complete route from `origin/main` (`1aff5d5d`, blob
   `1e0b5d97c6827bd24e232e885c569756c92533e2`, 79,601 B — complete, ends with
   `AdminManageSessionDebug`).
2. Fetched the truncated branch route and `SessionDetailParts.tsx`.
3. Structural diff: the branch had intentionally extracted `Row`,
   `KickoffHero`, `ParticipantsSection`, `ReliabilityLegend`,
   `AdminManageSessionDebug` into `SessionDetailParts.tsx`, and had added the
   T082 settled-state machine.
4. Restored the missing tail from main.
5. Reapplied only the intentional T082 changes.
6. Split three self-contained blocks out of the route so the file can never
   again approach the write cap:
   - `src/components/sessions/SessionDetailActionBar.tsx` (the block that was
     truncated) — verbatim move, props only.
   - `src/components/sessions/HostQuickActions.tsx` — verbatim move.
   - `src/hooks/use-session-detail-realtime.ts` — verbatim move of the
     `postgres_changes` subscription (same channel name, filters, cache patch).

Resulting route: blob `af38fe2d459ed97ce2cb73e9e5fd2d0f992c526a`, **64,918 B**.

## 3. Source-integrity checks (performed by reading the committed blobs back)

| Check | Result |
| --- | --- |
| File does not end mid-token/string/JSX | PASS — ends `</div>\n  );\n}\n` |
| Component function closes | PASS — `SessionDetailPageInner` returns and closes |
| `StickyBottomLayout` opens and closes | PASS — inside `SessionDetailActionBar`, verified in its own read-back |
| Imported extracted components exist | PASS — `SessionDetailParts`, `SessionDetailActionBar`, `HostQuickActions`, `use-session-detail-realtime` all committed and read back complete |
| No duplicate component definitions | PASS — route defines only `SessionDetailPage` / `SessionDetailPageInner`; no local `Row`, `KickoffHero`, `ParticipantsSection`, `ReliabilityLegend`, `AdminManageSessionDebug`, `SessionDetailUnavailable` |
| Session actions preserved | PASS — `doJoin`, `doLeave`, `doCancel`, `doRequestAccess`, `doCancelRequest`, `savePosition`, `openHostOperations`, invite redemption, referral capture |
| Route sections preserved | PASS — header/privacy, validation notice, arena strip, golden strip, club fixture, left banner, staff chip, MVP banner, hero, details, map, prayer, RSVP/position, payment-gap callout, full moment, participants, payment stage/QR pass/thread, host attendance, host quick actions, manage sheet, invites, access requests, chat, share, dua modal, action bar |
| Payments / host / private-access functionality | PASS — unchanged from main |
| T082 classifier inputs intact | PASS — `isLoading, isError, error, payload, hasLastGood, missStreak, online, msSinceMount` |
| Skeleton only under LOADING | PASS — single `SessionDetailSkeleton` inside `case "LOADING"` |
| No raw backend error rendered | PASS — `error` is classified, never printed; `console.error` only |

## 4. Evidence boundary — what is still NOT proven

| Claim | Class |
| --- | --- |
| File is structurally complete and self-consistent | `PROVEN_SOURCE` (blob read back after commit) |
| TypeScript compiles | **NOT PROVEN** — `ACTIONS_INFRA=OWNER_GATED / NO_RUNNER_ALLOCATED`; no local toolchain |
| Bundle builds | **NOT PROVEN** — same gate |
| Runtime behaviour unchanged vs main | **NOT PROVEN** — needs a browser lane (OG-8) |
| T082 | `CODE_READY` again (route now complete), **not** `CI_GREEN` |
| T083 route wiring (`kind`, auth-derived `AUTH_REQUIRED`, `signInRedirect`) | **NOT DONE** — that is T084, deliberately not stacked on the broken file |

The three extracted files are prop-only moves, so the risk they add is limited
to import/type wiring, which the first real Typecheck run will surface.
