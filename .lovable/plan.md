## Problem

The home page (`/`) crashes with `Cannot read properties of undefined (reading 'sessions')` at `src/routes/_tabs.index.tsx`. The error originates from accessing `stats.sessions` (line 85) when the `stats` field on the home feed response is undefined — the server function `getHomeFeed` should always return a `stats` object, but if the underlying Supabase queries fail or the response shape drifts, the destructured fields are undefined and the render crashes.

## Fix

Make the destructuring in `HomePage` defensive so a missing/partial response from `getHomeFeed` falls back to safe defaults and the page renders empty states instead of throwing.

Change in `src/routes/_tabs.index.tsx` (~lines 54–64):

```tsx
const {
  sessions = [],
  liveCount = 0,
  liveSessionId = null,
  clubs = [],
  products = [],
  sponsors = [],
  whatsapp = [],
  stats = { sessions: 0, mvps: 0 },
  featuredTournament = null,
} = (data ?? {}) as any;
```

No other files need changes. Existing empty-state branches already cover the zero/empty cases.

## Verification

- Reload `/` — page renders without the error overlay.
- If `getHomeFeed` returns a partial payload, individual sections display their empty states.
