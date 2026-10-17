import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

/**
 * Polling feed for the admin Live View globe.
 *
 * Composes REAL recent rows only — no synthetic events, no fabricated
 * coordinates. City attribution uses profiles.city via the same static city
 * index as the Growth Atlas; unmapped cities are returned as null city so the
 * client never invents a location. Aggregate + coarse labels only, no PII:
 * no usernames, emails, or exact timestamps beyond what staff already see in
 * the Live Pulse tab.
 */
export type LiveGlobeFeedEvent = {
  id: string;
  /** signup | join | attendance | cart | checkout */
  type: "signup" | "join" | "attendance" | "cart" | "checkout";
  ts: string;
  action: string;
  city: string | null;
};

export const getLiveGlobeEvents = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d?: { limit?: number }) =>
    z
      .object({ limit: z.number().int().min(1).max(100).optional() })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    // Staff gate — mirrors assertStaffRole in admin-pulse.functions.
    let isStaff = false;
    // 021 T026 — admin authority includes super_admin; the other staff roles are unchanged.
    for (const role of ["admin", "super_admin", "moderator", "store_manager", "tournament_manager"] as const) {
      const { data: ok } = await supabase.rpc("has_role", { _user_id: userId, _role: role });
      if (ok) {
        isStaff = true;
        break;
      }
    }
    if (!isStaff) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { lookupCity } = await import("@/lib/admin-cities");

    const limit = data.limit ?? 40;
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString(); // last hour

    const [profilesRes, joinsRes, attRes, ordersRes, cartsRes, classRes] = await Promise.all([
      supabaseAdmin
        .from("profiles")
        .select("id, city, created_at")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(limit),
      supabaseAdmin
        .from("session_participants")
        .select("user_id, session_id, joined_at, status")
        .gte("joined_at", since)
        .order("joined_at", { ascending: false })
        .limit(limit),
      supabaseAdmin
        .from("session_participants")
        .select("user_id, session_id, attended_at")
        .not("attended_at", "is", null)
        .gte("attended_at", since)
        .order("attended_at", { ascending: false })
        .limit(limit),
      supabaseAdmin
        .from("orders")
        .select("id, user_id, created_at, status")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(limit),
      supabaseAdmin
        .from("carts")
        .select("id, user_id, created_at")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(limit),
      supabaseAdmin.from("account_classifications").select("user_id, account_kind").limit(50000),
    ]);

    const kindByUser = new Map<string, string>(
      ((classRes.data ?? []) as any[]).map((r) => [r.user_id, r.account_kind]),
    );
    // Real accounts only — matches the rest of the admin truth surfaces.
    const eligible = (uid: string | null | undefined) =>
      !!uid && kindByUser.get(uid) === "real";

    // City lookup needs profile rows for non-signup actors.
    const actorIds = new Set<string>();
    for (const r of (joinsRes.data ?? []) as any[])
      if (eligible(r.user_id)) actorIds.add(r.user_id);
    for (const r of (attRes.data ?? []) as any[])
      if (eligible(r.user_id)) actorIds.add(r.user_id);
    for (const r of (ordersRes.data ?? []) as any[])
      if (eligible(r.user_id)) actorIds.add(r.user_id);
    for (const r of (cartsRes.data ?? []) as any[])
      if (eligible(r.user_id)) actorIds.add(r.user_id);

    const cityByActor = new Map<string, string>();
    if (actorIds.size > 0) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id, city")
        .in("id", Array.from(actorIds));
      for (const p of (profs ?? []) as any[]) {
        if (p.city) cityByActor.set(p.id, p.city);
      }
    }

    const events: LiveGlobeFeedEvent[] = [];
    const push = (
      id: string,
      ts: string,
      type: LiveGlobeFeedEvent["type"],
      action: string,
      cityRaw: string | null,
    ) => {
      events.push({
        id,
        ts,
        type,
        action,
        city: cityRaw ? (lookupCity(cityRaw) ? cityRaw : null) : null,
      });
    };

    for (const p of (profilesRes.data ?? []) as any[]) {
      if (!eligible(p.id)) continue;
      push(`signup:${p.id}`, p.created_at, "signup", "New athlete signed up", p.city);
    }
    for (const r of (joinsRes.data ?? []) as any[]) {
      if (!eligible(r.user_id)) continue;
      push(
        `join:${r.user_id}:${r.session_id}:${r.joined_at}`,
        r.joined_at,
        "join",
        r.status === "waitlist" ? "Waitlisted for a session" : "Joined a session",
        cityByActor.get(r.user_id) ?? null,
      );
    }
    for (const r of (attRes.data ?? []) as any[]) {
      if (!eligible(r.user_id) || !r.attended_at) continue;
      push(
        `att:${r.user_id}:${r.session_id}:${r.attended_at}`,
        r.attended_at,
        "attendance",
        "Checked in to arena",
        cityByActor.get(r.user_id) ?? null,
      );
    }
    for (const r of (cartsRes.data ?? []) as any[]) {
      if (!eligible(r.user_id)) continue;
      push(`cart:${r.id}`, r.created_at, "cart", "Cart started", cityByActor.get(r.user_id) ?? null);
    }
    for (const o of (ordersRes.data ?? []) as any[]) {
      if (!eligible(o.user_id)) continue;
      push(
        `order:${o.id}`,
        o.created_at,
        "checkout",
        `Order placed (${o.status})`,
        cityByActor.get(o.user_id) ?? null,
      );
    }

    // Dedupe + newest first.
    const seen = new Set<string>();
    const unique = events.filter((e) => !seen.has(e.id) && seen.add(e.id));
    unique.sort((a, b) => (a.ts < b.ts ? 1 : -1));
    const trimmed = unique.slice(0, limit);

    // Events/min over the last 10 minutes (real rows, not extrapolated).
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const recentCount = trimmed.filter((e) => e.ts >= tenMinAgo).length;

    return {
      events: trimmed,
      summary: {
        windowStart: since,
        generatedAt: new Date().toISOString(),
      },
      eventsPerMinute: Math.round((recentCount / 10) * 10) / 10,
    };
  });
