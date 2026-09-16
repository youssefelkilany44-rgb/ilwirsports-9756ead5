# T084 / T085 — auth-required deep link and access-state honesty

Branch: `implement/spec-kit-phase-b-2026-09-16`
Date: 2026-09-16
Status: **SOURCE_READY / CI_PENDING** — no runner has executed any of this.

## T084 — AUTH_REQUIRED from real auth state, with the deep link intact

### The problem

`SessionDetailRecovery` shipped an `AUTH_REQUIRED` surface in T083, but the
classifier could never produce it. T080 proved `getSessionDetail` returns a
closed error set — `CONFIG_MISSING`, `QUERY_FAILED`, `NOT_FOUND`,
`SERVICE_FAILED` — with no `UNAUTHORIZED` member. A signed-out or
session-expired visitor therefore landed on a generic failure screen, and the
only "sign in" path in the route (`navigate({ to: "/login", search: { redirect:
`/sessions/${sessionId}` } })`) **dropped the `?invite=` token**. An invited
player who signed in came back to a session they were no longer allowed to open.

### What changed

`src/lib/session-access-gate.ts` (new, pure, no React):

```ts
sessionSignInRedirect({ sessionId, invite })
// -> "/sessions/<id>"                      when invite is null/empty/whitespace
// -> "/sessions/<id>?invite=<encoded>"     otherwise
```

Wired in three places in `src/routes/sessions.$sessionId.tsx`:

1. `beforeLoad` — `requireAuthClient({ from: sessionSignInRedirect(…) })`, so the
   pre-route redirect keeps the invite.
2. The `!s` branch — if real auth state (`useAuth()`) has settled and there is no
   user, render `kind="AUTH_REQUIRED"` with `signInRedirect`, before the
   classifier switch. Auth truth is told by the auth layer, not guessed from a
   payload that cannot express it.
3. The join handler's `UNAUTHORIZED` response — same redirect helper.

Every settled non-success branch now renders `SessionDetailRecovery` with its
own `kind`, so copy, tone, `aria-live` severity and affordance match the real
failure, and `retrying` reflects an in-flight refetch.

## T085 — UNKNOWN is not DENIED

### The problem

The join CTA computed:

```ts
hasInvite: accessState?.hasInvite ?? false
```

`accessState` comes from the `["session-access-state", …]` query, which is
configured `retry: false`. One failed or still-running probe therefore produced
a hard, terminal-looking **"Invite required"** plus a `mailto:` "request access"
prompt — shown to players who already had access. A UI that denies on missing
information is worse than one that asks the server.

### What changed

```ts
type SessionAccessGate = "ALLOWED" | "INVITE_REQUIRED" | "CHECKING" | "UNKNOWN";
resolveSessionAccessGate({ isLoading, isError, hasData, inviteRequired })
```

Only `hasData === true` can produce a denial. The route now passes
`accessLoading` / `accessError` into `SessionDetailActionBar`, which renders:

| Gate | CTA |
| --- | --- |
| `INVITE_REQUIRED` | unchanged denial + request-access affordance |
| `CHECKING` | disabled "Checking access", `aria-busy`, polite status line |
| `UNKNOWN` | normal Join CTA + "We couldn't confirm your access just now — you can still try to join." |
| `ALLOWED` | normal Join CTA |

No RLS was widened and no access is granted client-side. `UNKNOWN` defers to the
server, which still rejects the join if it must — the difference is that the
player gets a truthful attempt instead of a false wall.

## Tests

`src/test/session-access-gate.test.ts`:

- redirect preserves `/sessions/$sessionId`;
- redirect preserves and URL-encodes `?invite=`, proven by parsing the result
  back with `URLSearchParams`;
- blank / whitespace / null invites produce no query string;
- the redirect can never become absolute or off-site;
- **negative control**: all 8 combinations of `isLoading` × `isError` ×
  `inviteRequired` with `hasData: false` assert that `INVITE_REQUIRED` is
  unreachable and `isPositivelyDenied` is false;
- stale data still denies honestly during a concurrent refetch error.

Registered in the existing focused vitest step of `typecheck.yml` — no duplicate
CI job was created.

## T088 guard extension

`scripts/guard-session-detail-integration.mjs` now also fails on:

- `SOURCE_TRUNCATED` / `SOURCE_UNBALANCED` — any checked file that ends on a
  partial token or loses 3+ brackets. This is the 2026-09-16 incident encoded as
  an invariant: the route was committed ending on
  `className="text-center text-[11px] text-m`. The negative control reproduces
  that exact tail.
- `ROUTE_AUTH_STATE_NOT_REAL` — `AUTH_REQUIRED` rendered without reading real
  auth state.
- `ROUTE_SIGNIN_REDIRECT_MISSING` / `ROUTE_SIGNIN_REDIRECT_UNVERIFIED` — a
  hand-built sign-in redirect that can silently drop the invite.
- `CTA_DENIAL_WITHOUT_GATE` / `CTA_DENIAL_NOT_GATED` / `CTA_CHECKING_STATE_MISSING`
  — the T085 defect shape.
- `GATE_DENIAL_WITHOUT_DATA` / `GATE_UNKNOWN_STATE_MISSING` — the pure gate
  losing its UNKNOWN state.

Coverage now spans the route, the classifier, the action bar and the gate, with
completeness also enforced on `SessionDetailParts.tsx`.

## Evidence classes (no upgrades)

| Item | Class |
| --- | --- |
| Route is structurally complete (read back after commit) | `PROVEN_SOURCE` |
| T084 redirect construction and wiring | `CODE_READY` |
| T085 gate + CTA behaviour | `CODE_READY` |
| Access-gate unit tests | `CODE_READY` (written, never executed) |
| Guard extensions incl. self-tests | `CODE_READY` |
| Typecheck / vitest / guard results | `UNKNOWN` — `ACTIONS_INFRA=OWNER_GATED`, no runner |
| Browser proof of the CTA states | `EXTERNAL_BLOCKED` (OG-8) |

## Not done

- No compiler has seen this branch. `lucide-react` icon names, the
  `<Link to="/login" search={… as never}>` typing and the Tailwind arbitrary
  values remain unverified until a runner attaches.
- `SessionDetailParts.tsx` still contains a literal `\u2026` escape in the
  offline retry copy ("come back\u2026"); cosmetic, tracked, not yet fixed.
- T087 (responsive/interaction proof) stays `EXTERNAL_BLOCKED`; T089 stays open;
  Phase 8 is **not** converged.
