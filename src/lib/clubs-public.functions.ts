import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

/**
 * Public club browse for signed-out visitors (advisor review 26 Dec, item 8):
 * visitors can see public clubs — name, sport, city, description — and only
 * signing in is needed to join or see members-only content.
 *
 * `listClubs` in clubs.functions.ts keeps its auth middleware for the
 * signed-in browse. This mirrors it with the service-role client and the same
 * public filters (is_public, not suspended, community listing), projecting only
 * card fields. No member data, chat, join or private club is reachable here.
 */
const PUBLIC_CLUB_COLUMNS =
  "id, name, slug, logo_url, banner_url, region, city, member_count, sport_id, is_recruiting, featured, description, reliability_pct, listing_kind, join_policy, sport:sports(id, slug, name)";

const PUBLIC_CLUB_COLUMNS_PRE_LISTING_KIND =
  "id, name, slug, logo_url, banner_url, region, city, member_count, sport_id, is_recruiting, featured, description, reliability_pct, sport:sports(id, slug, name)";

async function attachDivisions(admin: any, rows: any[]): Promise<any[]> {
  const ids = Array.from(new Set(rows.map((r) => r?.id).filter(Boolean)));
  if (ids.length === 0) return rows;
  const { data: rankings } = await admin
    .from("club_rankings")
    .select("club_id, current_division")
    .in("club_id", ids);
  const byClub = new Map<string, string | null>();
  for (const r of rankings ?? []) {
    if (!r?.club_id) continue;
    const existing = byClub.get(r.club_id as string);
    if (!existing && r.current_division) {
      byClub.set(r.club_id as string, r.current_division as string);
    }
  }
  return rows.map((r) => ({
    ...r,
    current_division: byClub.get(r?.id) ?? null,
  }));
}

async function attachNextSession(admin: any, rows: any[]): Promise<any[]> {
  const ids = Array.from(new Set(rows.map((r) => r?.id).filter(Boolean)));
  if (ids.length === 0) return rows;
  const nowIso = new Date().toISOString();
  const { data: sessions, error } = await admin
    .from("sessions")
    .select("id, club_id, title, start_at")
    .in("club_id", ids)
    .eq("status", "scheduled")
    .neq("visibility", "private")
    .gte("start_at", nowIso)
    .order("start_at", { ascending: true })
    .limit(200);
  if (error) return rows.map((r) => ({ ...r, next_session: null }));

  const byClub = new Map<string, { id: string; title: string; start_at: string }>();
  for (const s of sessions ?? []) {
    const clubId = s?.club_id as string | null;
    if (!clubId || byClub.has(clubId)) continue;
    byClub.set(clubId, {
      id: s.id as string,
      title: (s.title as string) ?? "",
      start_at: s.start_at as string,
    });
  }
  return rows.map((r) => ({ ...r, next_session: byClub.get(r?.id) ?? null }));
}

export const listPublicClubs = createServerFn({ method: "GET" })
  .inputValidator((d) =>
    z
      .object({
        search: z.string().max(80).optional(),
        sport_id: z.string().uuid().optional(),
        region: z.string().max(80).optional(),
        city: z.string().max(80).optional(),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data }) => {
    const admin = supabaseAdmin as any;
    let q = admin
      .from("clubs")
      .select(PUBLIC_CLUB_COLUMNS)
      .eq("is_public", true)
      .eq("suspended", false)
      .eq("listing_kind", "community");
    if (data.search) q = q.ilike("name", `%${data.search}%`);
    if (data.sport_id) q = q.eq("sport_id", data.sport_id);
    if (data.region) q = q.eq("region", data.region);
    if (data.city) q = q.ilike("city", data.city);
    const { data: rows, error } = await q.order("member_count", { ascending: false }).limit(60);
    if (error) {
      if ((error as any).code === "42703") {
        const { data: fallback } = await admin
          .from("clubs")
          .select(PUBLIC_CLUB_COLUMNS_PRE_LISTING_KIND)
          .eq("is_public", true)
          .eq("suspended", false)
          .order("member_count", { ascending: false })
          .limit(60);
        return attachNextSession(admin, await attachDivisions(admin, (fallback ?? []) as any[]));
      }
      throw new Error(error.message);
    }
    return attachNextSession(admin, await attachDivisions(admin, (rows ?? []) as any[]));
  });
