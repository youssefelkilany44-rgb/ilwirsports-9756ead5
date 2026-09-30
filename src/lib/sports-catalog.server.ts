import { createClient } from "@supabase/supabase-js";
import { getFromEdgeCache, putInEdgeCache, invalidateEdgeCache } from "@/lib/edge-cache";
import { parsePublicSports, type PublicSport } from "@/lib/sports-catalog";

const NAMESPACE = "sports:public";
const VERSION = { version: 1, locale: "canonical", filter: "all" };
let generation = 0;
let pending: Promise<PublicSport[]> | undefined;

/**
 * `sports` is public reference data: anon + authenticated hold SELECT and RLS
 * has explicit public-read policies. Read it with the publishable (anon) key so
 * the Sessions/Home/Map/Create screens never depend on the service-role secret
 * (a missing/rotated service key previously crashed those whole screens).
 */
function publicSportsClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Sports are unavailable. Please try again.");
  return createClient(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
  });
}

/** Call after a legitimate catalogue write in this instance; other instances expire within 60s. */
export function invalidatePublicSportsCatalog() {
  generation++;
  pending = undefined;
  invalidateEdgeCache([NAMESPACE]);
}

export async function readPublicSportsCatalog(): Promise<PublicSport[]> {
  const hit = getFromEdgeCache<PublicSport[]>(NAMESPACE, VERSION);
  if (hit) return hit.map((sport) => ({ ...sport }));
  if (pending) return (await pending).map((sport) => ({ ...sport }));
  const started = generation;
  const request = (async () => {
    const { data, error } = await publicSportsClient().from("sports")
      .select("id,name,slug").order("name", { ascending: true })
      .abortSignal(AbortSignal.timeout(8_000));
    if (error) throw new Error("Sports are unavailable. Please try again.");
    const sports = parsePublicSports(data);
    if (started !== generation) throw new Error("Sports changed while loading. Please try again.");
    putInEdgeCache(NAMESPACE, VERSION, sports, [NAMESPACE]);
    return sports;
  })();
  pending = request;
  try { return (await request).map((sport) => ({ ...sport })); }
  finally { if (pending === request) pending = undefined; }
}
