import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SESSION_LIST_WITH_SPORT } from "@/lib/sessions-list-projection";
import { readSessionOccupancy } from "@/lib/session-occupancy";
import { eligibleHostedMapSessions, hostedMapLocations } from "@/lib/sessions/host-map-derive";

/**
 * Authenticated /sessions/map Hosting mode. Never reuse the public nearby
 * list and filter its first page by host; that loses distant, private and
 * future sessions. Supabase RLS + host_id self-scope both constrain the read.
 */
export const listMyHostedMapSessions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    if (data != null && (typeof data !== "object" || Array.isArray(data) || Object.keys(data).length)) {
      throw new Error("Invalid hosted map request");
    }
    return {};
  })
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const now = new Date();
    // A nullable end_at uses the same 3h assumed duration as My Sessions.
    const nullEndCutoff = new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from("sessions")
      .select(SESSION_LIST_WITH_SPORT)
      .eq("host_id", userId)
      .neq("status", "cancelled")
      .neq("status", "completed")
      .or(`end_at.gte.${now.toISOString()},and(end_at.is.null,start_at.gte.${nullEndCutoff})`)
      .order("start_at", { ascending: true })
      .limit(201);
    if (error) throw new Error("Unable to load your hosted sessions");
    const candidates = (data ?? []) as any[];
    const eligible = eligibleHostedMapSessions(candidates, userId, now.getTime());
    const items = eligible.slice(0, 200);
    let counts: Map<string, number> = new Map();
    try {
      counts = await readSessionOccupancy(supabase, items.map((row) => row.id));
    } catch {
      // Unknown occupancy is shown as a dash, never incorrectly reported zero.
    }
    return {
      items: items.map((row) => ({
        ...row,
        joined_count: counts.has(row.id) ? counts.get(row.id) : null,
        distance_km: null, // Host view is worldwide, not a location query.
      })),
      mappable: hostedMapLocations(items).length,
      truncated: eligible.length > 200,
    };
  });
