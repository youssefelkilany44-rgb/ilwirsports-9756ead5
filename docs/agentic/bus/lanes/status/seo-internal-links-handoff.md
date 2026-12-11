# Handoff — the sport grid links 11 hubs that do not exist

**Status:** not applied. Written 12 Dec 2026, 01:35, by the merge/publish lane after locating the
defect and choosing not to apply it at the end of a run. Needs a watched window (daylight), not a
queue.

**Why it matters:** the "Trending sports" rail is server-built in
`src/lib/discovery-rails.functions.ts` and rendered on /discover and the landing pages. It links
`sports` whose `/sports/{sport}` hub does not exist, because the hub route is content-gated at
runtime and the rail never asks that question:

- `src/routes/sports.$sport.tsx:39` throws `notFound()` when `!data.hasContent`.
- `hasContent = sessions.length > 0 || clubs.length > 0 || articles.length > 0`
  (`src/lib/sports-hub.functions.ts:133`), per sport.
- Live check 12 Dec: football, futsal, basketball, badminton, padel, pickleball answer 200;
  running and volleyball answer 404 and are linked from /discover today.

Do **not** fix this with a static list. `HUB_SPORTS` in `src/lib/dead-url-policy.ts` is exactly that
and it was wrong in both directions (it listed running and volleyball, and omitted padel). It is
also dead code: nothing calls `classifyDeadSportCity`.

## The edit

`src/lib/discovery-rails.functions.ts`, one helper plus four call sites.

### 1. Module-level helper, beside `buildFallbackPayload`

```ts
/**
 * Sports whose /sports/{sport} hub can answer 200. The hub route is content-gated
 * (src/routes/sports.$sport.tsx throws notFound when the sport has no sessions,
 * clubs or articles), so a rail must ask the same question before it links one.
 * Returns null when the probe fails: callers then keep today's behaviour rather
 * than dropping the rail, because a refusal must not look like an empty rail.
 */
async function servedSportHubSlugs(): Promise<Set<string> | null> {
  const [sessionsRes, clubsRes, articlesRes] = await Promise.all([
    supabaseAdmin.from("sessions").select("sports!inner(slug)")
      .eq("visibility", "public").eq("status", "scheduled")
      .gte("start_at", new Date().toISOString()).limit(500),
    supabaseAdmin.from("clubs").select("sports!inner(slug)")
      .eq("is_public", true).limit(500),
    supabaseAdmin.from("articles").select("sport_slug")
      .eq("status", "published").limit(500),
  ]);
  if (sessionsRes.error || clubsRes.error || articlesRes.error) return null;
  const set = new Set<string>();
  const take = (v: any) => {
    const slug = Array.isArray(v) ? v[0]?.slug : v?.slug;
    if (slug) set.add(slug);
  };
  for (const row of (sessionsRes.data ?? []) as any[]) take(row.sports);
  for (const row of (clubsRes.data ?? []) as any[]) take(row.sports);
  for (const row of (articlesRes.data ?? []) as any[]) if (row.sport_slug) set.add(row.sport_slug);
  return set;
}
```

The `sports!inner(slug)` embed is the same join the hub uses (`sports!inner(name)` at
`sports-hub.functions.ts:277`) and is already used elsewhere in the codebase
(`src/lib/venues.functions.ts`). If PostgREST returns the embed as an object, `take` handles it; if
it errors, the helper returns null and nothing changes.

### 2. Main handler

After the existing `Promise.all` settles and before `trendingSports` is built:

```ts
const servedHubs = await servedSportHubSlugs();
```

Then filter both rails:

```ts
// trendingSports (the map that produces { s, score }):
.filter(({ s }) => !servedHubs || servedHubs.has(s.slug))
// relatedSports:
.filter((s) => !servedHubs || servedHubs.has(s.slug))
```

### 3. Fallback path (no database)

In `buildFallbackPayload`, both sport arrays currently build `href: \`/sports/${s.slug}\``. Replace
with `href: \`/discover?sport=${s.slug}\``. The fallback cannot prove a hub exists, and
`/discover?sport=...` always answers. A rail with three tiles where there were eight looks broken; a
filtered list that always answers looks intentional.

## Verification

1. Publish, then wait for the chunk to swap. Click-to-swap has been 7 to 12 minutes; the served
   chunk is unchanged for the first 8 of those, so minute 8 means "in flight", not "not applied".
2. Fetch `https://ilwirsports.app/discover` and collect every `href="/sports/..."`. Each must answer
   200, and no tile may point at running or volleyball.
3. Fetch one article and one landing page and repeat, because the rail renders there too.
4. If the rail is empty or shorter than before in a way that looks wrong, the probe returned null and
   the filter fell back — check the embed before assuming the data is thin.

## Also queued, same class

The four Malaysia landing pages (/sports-malaysia, /sports-app-malaysia, /muslim-sports-app,
/find-sports-partner-malaysia) link nine `/sports-{city}` URLs that 404. `keepServedLink` from
`src/lib/served-sport-city.ts` covers those; it does not cover `/sports/{sport}` hubs.

## Principle worth carrying

A refusal must not look like an empty rail. The same rule showed up in the LES offline banner, the
join-request console and the surau row: silence and "nothing here" are read as facts by the person
looking at the screen.