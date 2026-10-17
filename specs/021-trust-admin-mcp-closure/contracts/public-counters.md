# Contract — Public counters (FR-003, FR-004) · `src/lib/public-discovery-stats.server.ts`

```ts
export type CountState = "ok" | "zero" | "unknown" | "error" | "stale";
export interface OpenSessionSnapshot {
  snapshotId: string;            // `${definitionVersion}:${asOfBucket}`
  definitionVersion: "open-v1";
  asOf: string;                  // ISO, bucketed to 60 s
  expiresAt: string;             // asOf + TTL (60 s)
  scope: "global";
  openSessions: { state: CountState; value: number | null };
}
export function getOpenSessionSnapshot(opts?: { asOf?: Date }): Promise<OpenSessionSnapshot>;
```

Query (single exact head count, service role, read-only):
`sessions.select("id",{count:"exact",head:true}).eq("visibility","public").in("status",["scheduled","live"]).gte("start_at", asOf)`

Rules
- value is `null` unless the query succeeded; `0` ⇒ state `zero`; error ⇒ `error`; past `expiresAt` served from cache ⇒ `stale`.
- Home (`home.functions.ts`) and /play (`play-page.functions.ts`) call this function only; their old unfiltered counts are deleted.
- Players figure: not returned (OD-1). UI must not render a players tile until a definition is approved.
- Cache: in-memory per isolate keyed by `snapshotId`; existing `cachedGlobalStat` may wrap it, but key must include `definitionVersion`.
