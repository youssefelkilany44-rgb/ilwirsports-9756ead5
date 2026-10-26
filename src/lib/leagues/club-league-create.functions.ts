/**
 * Spec 024 US7 (T048, FR-029, FR-030): the server functions behind /leagues/new.
 *
 * The gate itself lives in club-league-create.ts. This file wires it to the real clients: the caller's session
 * for role checks, and the service role for the feature flag and the pending step. The pending step uses a
 * draft-only update, so it can never publish or re-approve anything.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { hasCompetitionRole } from "@/lib/competition-roles";
import {
  assertMayCreateLeague,
  createLeagueWithLifecycleAudit,
  defaultTeamLeaguePlayFormat,
  defaultTeamLeagueSportConfig,
} from "@/lib/leagues/lifecycle-create.server";
import {
  createClubLeagueForCaller,
  getClubCreatePolicy,
  readClubCreateFlag,
  type ClubCreateDeps,
  type FlagReadClient,
} from "@/lib/leagues/club-league-create";

/** The caller's session as this file uses it: the has_role RPC and the create engine's role check. */
interface CallerRpc {
  rpc(
    name: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

const SPORTS = ["futsal", "football", "basketball", "volleyball"] as const;

function slugify(s: string) {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

/** The side effects for one caller. Built per request, so every check runs against that caller's session. */
function depsFor(supabase: CallerRpc, userId: string): ClubCreateDeps {
  return {
    isStaff: () =>
      hasCompetitionRole((role) =>
        Promise.resolve(supabase.rpc("has_role", { _user_id: userId, _role: role })),
      ),
    flagOn: () => readClubCreateFlag(supabaseAdmin as unknown as FlagReadClient),
    mayOrganize: () => assertMayCreateLeague(supabase, userId),
    createDraft: async (input) => {
      const row = await createLeagueWithLifecycleAudit({
        name: input.name,
        slug: slugify(input.name) + "-" + Math.random().toString(36).slice(2, 6),
        sport: input.sport,
        format: "team",
        city: input.city,
        region: null,
        description: input.description,
        clubId: input.clubId,
        actorId: userId,
        sportConfig: defaultTeamLeagueSportConfig(input.sport),
        playFormat: defaultTeamLeaguePlayFormat(input.sport),
      });
      return { id: row.id };
    },
    markPendingReview: async (leagueId) => {
      // Draft-only: this can only move the league this request just created out of the approved default.
      const { data, error } = await supabaseAdmin
        .from("leagues")
        .update({ review_status: "pending_review" })
        .eq("id", leagueId)
        .eq("status", "draft")
        .select("id");
      if (error || !data || data.length === 0) throw new Error("pending step did not apply");
    },
    discardDraft: async (leagueId) => {
      await supabaseAdmin.from("leagues").delete().eq("id", leagueId).eq("status", "draft");
    },
  };
}

/** The policy the create page renders: OFF, not eligible, or may create. */
export const getClubLeaguePolicy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as unknown as { supabase: CallerRpc; userId: string };
    return getClubCreatePolicy(depsFor(supabase, userId));
  });

/** Creates a league through the gate. OFF refuses with no write; ON saves pending_review; staff save approved. */
export const createClubLeague = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        name: z.string().trim().min(2).max(80),
        sport: z.enum(SPORTS),
        city: z.string().trim().max(80).optional().nullable(),
        description: z.string().trim().max(2000).optional().nullable(),
        club_id: z.string().uuid().optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as unknown as { supabase: CallerRpc; userId: string };
    return createClubLeagueForCaller(depsFor(supabase, userId), {
      name: data.name,
      sport: data.sport,
      city: data.city || null,
      description: data.description || null,
      clubId: data.club_id ?? null,
    });
  });
