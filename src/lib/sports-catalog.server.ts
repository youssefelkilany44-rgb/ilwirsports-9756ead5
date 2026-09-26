import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { getFromEdgeCache, putInEdgeCache, invalidateEdgeCache } from "@/lib/edge-cache";
import { parsePublicSports, type PublicSport } from "@/lib/sports-catalog";

const NAMESPACE = "sports:public";
const VERSION = { version: 1, locale: "canonical", filter: "all" };
let generation = 0;
let pending: Promise<PublicSport[]> | undefined;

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
    const { data, error } = await supabaseAdmin.from("sports")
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
