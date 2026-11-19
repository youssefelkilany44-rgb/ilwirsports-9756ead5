/**
 * Read-only Postgres evidence preflight for editorial publication.
 * No successful source read -> no AI claim, no article and no guessed facts.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  summarizeEditorialSessionSnapshot,
  type EditorialSessionSnapshot,
} from "@/lib/article-editorial-snapshot";

export async function readEditorialPublicSessionEvidence(
  db: typeof supabaseAdmin,
  sport: string,
  now: Date = new Date(),
): Promise<EditorialSessionSnapshot | null> {
  if (!Number.isFinite(now.getTime())) return null;
  try {
    const { data: sportRow, error: sportError } = await db.from("sports")
      .select("id").eq("slug", sport).maybeSingle();
    if (sportError || !sportRow?.id) return null;

    // An exact count catches backend pagination. Never publish a partial city
    // table and present it as the whole public inventory.
    const { data, count, error } = await db.from("sessions")
      .select("city", { count: "exact" })
      .eq("sport_id", sportRow.id)
      .eq("visibility", "public")
      .eq("status", "scheduled")
      .gt("start_at", now.toISOString())
      .limit(500);
    if (error || !Array.isArray(data) || count === null || count !== data.length) return null;
    return summarizeEditorialSessionSnapshot(sport, now.toISOString(),
      data.map(row => (row as { city?: unknown }).city));
  } catch {
    return null;
  }
}
