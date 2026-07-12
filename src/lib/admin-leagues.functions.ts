/**
 * Admin-scoped league/season management server fns.
 *
 * Every fn re-checks has_role('admin') against the authenticated caller —
 * UI gating is not sufficient. Reuses createFlexLeague/createFlexSeason
 * for inserts; this module adds list / update / archive / delete.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Best-effort audit writer — never throws, never blocks the mutation.
 * Loads supabaseAdmin lazily so this module stays client-bundle-safe.
 */
async function audit(args: {
  actorUserId: string;
  action: string;
  targetTable: string;
  targetId: string;
  before: unknown;
  after: unknown;
  metadata?: Record<string, unknown>;
}) {
  try {
    const { writeAdminAudit } = await import("@/lib/admin-audit.server");
    await writeAdminAudit(args);
  } catch (e) {
    console.warn("[admin-leagues] audit failed", e);
  }
}

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error) throw new Error(`role_check_failed: ${error.message}`);
  if (!data) throw new Error("Forbidden: admin role required");
}

// ─── List ────────────────────────────────────────────────────────────────
export const adminListLeagues = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    const { data: leagues, error } = await supabase
      .from("leagues")
      .select("id,name,slug,sport,format,status,city,region,created_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);

    const ids = (leagues ?? []).map((l: any) => l.id);
    if (ids.length === 0) return { leagues: [] };

    const [{ data: seasons }, { data: players }] = await Promise.all([
      supabase.from("league_seasons").select("league_id").in("league_id", ids),
      supabase
        .from("flex_players")
        .select("season_id,league_seasons!inner(league_id)")
        .in("league_seasons.league_id", ids),
    ]);
    const seasonCount = new Map<string, number>();
    (seasons ?? []).forEach((s: any) =>
      seasonCount.set(s.league_id, (seasonCount.get(s.league_id) ?? 0) + 1),
    );

    // simpler player count: count flex_players per season then sum per league
    const { data: seasonsWithIds } = await supabase
      .from("league_seasons")
      .select("id,league_id")
      .in("league_id", ids);
    const seasonToLeague = new Map<string, string>();
    (seasonsWithIds ?? []).forEach((s: any) => seasonToLeague.set(s.id, s.league_id));
    const seasonIds = (seasonsWithIds ?? []).map((s: any) => s.id);
    const playerCount = new Map<string, number>();
    if (seasonIds.length > 0) {
      const { data: fp } = await supabase
        .from("flex_players")
        .select("season_id")
        .in("season_id", seasonIds);
      (fp ?? []).forEach((row: any) => {
        const leagueId = seasonToLeague.get(row.season_id);
        if (leagueId) playerCount.set(leagueId, (playerCount.get(leagueId) ?? 0) + 1);
      });
    }

    return {
      leagues: (leagues ?? []).map((l: any) => ({
        ...l,
        seasonCount: seasonCount.get(l.id) ?? 0,
        playerCount: playerCount.get(l.id) ?? 0,
      })),
    };
  });

// ─── Get one league + seasons + divisions ────────────────────────────────
export const adminGetLeague = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ leagueId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    const [{ data: league }, { data: seasons }, { data: divisions }] = await Promise.all([
      supabase.from("leagues").select("*").eq("id", data.leagueId).maybeSingle(),
      supabase
        .from("league_seasons")
        .select(
          "id,name,starts_at,ends_at,entry_fee_cents,currency,max_teams,status,code_of_conduct_md,created_at",
        )
        .eq("league_id", data.leagueId)
        .order("created_at", { ascending: false }),
      supabase
        .from("league_divisions")
        .select("id,code,name,min_rating,max_rating,sort")
        .eq("league_id", data.leagueId)
        .order("sort"),
    ]);
    if (!league) throw new Error("not_found");

    const seasonIds = (seasons ?? []).map((s: any) => s.id);
    const playersBySeason = new Map<string, number>();
    if (seasonIds.length > 0) {
      const { data: fp } = await supabase
        .from("flex_players")
        .select("season_id")
        .in("season_id", seasonIds);
      (fp ?? []).forEach((row: any) =>
        playersBySeason.set(row.season_id, (playersBySeason.get(row.season_id) ?? 0) + 1),
      );
    }
    return {
      league,
      seasons: (seasons ?? []).map((s: any) => ({
        ...s,
        playerCount: playersBySeason.get(s.id) ?? 0,
      })),
      divisions: divisions ?? [],
    };
  });

// ─── Update league ───────────────────────────────────────────────────────
export const adminUpdateLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        leagueId: z.string().uuid(),
        patch: z.object({
          name: z.string().trim().min(2).max(120).optional(),
          sport: z.string().trim().min(2).max(40).optional(),
          city: z.string().trim().max(80).nullable().optional(),
          region: z.string().trim().max(80).nullable().optional(),
          description: z.string().trim().max(2000).nullable().optional(),
          format: z.enum(["team", "flex_singles", "flex_doubles"]).optional(),
          status: z.enum(["draft", "active", "archived", "completed"]).optional(),
          logo_url: z.string().url().nullable().optional(),
        }),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    const { data: before } = await supabase
      .from("leagues")
      .select("*")
      .eq("id", data.leagueId)
      .maybeSingle();
    const { error } = await supabase.from("leagues").update(data.patch).eq("id", data.leagueId);
    if (error) throw new Error(error.message);
    const { data: after } = await supabase
      .from("leagues")
      .select("*")
      .eq("id", data.leagueId)
      .maybeSingle();
    await audit({
      actorUserId: userId,
      action: "league.update",
      targetTable: "leagues",
      targetId: data.leagueId,
      before,
      after,
      metadata: { patch: data.patch },
    });
    return { ok: true };
  });

// ─── Update season (entry fee, dates, status, etc.) ──────────────────────
export const adminUpdateSeason = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        seasonId: z.string().uuid(),
        patch: z.object({
          name: z.string().trim().min(2).max(120).optional(),
          starts_at: z.string().datetime().nullable().optional(),
          ends_at: z.string().datetime().nullable().optional(),
          entry_fee_cents: z.number().int().min(0).max(10_000_00).optional(),
          currency: z.string().length(3).optional(),
          max_teams: z.number().int().min(2).max(256).optional(),
          status: z.enum(["draft", "open", "active", "completed", "archived"]).optional(),
          code_of_conduct_md: z.string().max(8000).nullable().optional(),
        }),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    const { data: before } = await supabase
      .from("league_seasons")
      .select("*")
      .eq("id", data.seasonId)
      .maybeSingle();
    // Guard: don't allow entry_fee_cents change while season is active
    if (typeof data.patch.entry_fee_cents === "number") {
      if (before?.status === "active")
        throw new Error("Cannot change entry fee while season is active");
    }
    const { error } = await supabase
      .from("league_seasons")
      .update(data.patch)
      .eq("id", data.seasonId);
    if (error) throw new Error(error.message);
    const { data: after } = await supabase
      .from("league_seasons")
      .select("*")
      .eq("id", data.seasonId)
      .maybeSingle();
    const priceChanged =
      typeof data.patch.entry_fee_cents === "number" &&
      before?.entry_fee_cents !== after?.entry_fee_cents;
    await audit({
      actorUserId: userId,
      action: priceChanged ? "season.price_update" : "season.update",
      targetTable: "league_seasons",
      targetId: data.seasonId,
      before,
      after,
      metadata: { patch: data.patch },
    });
    return { ok: true };
  });

// ─── Archive league (soft) ───────────────────────────────────────────────
export const adminArchiveLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ leagueId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    await assertAdmin(supabase, userId);
    const { data: before } = await supabase
      .from("leagues")
      .select("*")
      .eq("id", data.leagueId)
      .maybeSingle();
    const { error } = await supabase
      .from("leagues")
      .update({ status: "archived" })
      .eq("id", data.leagueId);
    if (error) throw new Error(error.message);
    const { data: after } = await supabase
      .from("leagues")
      .select("*")
      .eq("id", data.leagueId)
      .maybeSingle();
    await audit({
      actorUserId: userId,
      action: "league.archive",
      targetTable: "leagues",
      targetId: data.leagueId,
      before,
      after,
    });
    return { ok: true };
  });
