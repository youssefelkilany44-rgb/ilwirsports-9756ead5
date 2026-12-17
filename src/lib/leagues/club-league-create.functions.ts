/**
 * Spec 024 US7 (T048, FR-029, FR-030): the server functions behind /leagues/new.
 *
 * The gate itself lives in club-league-create.ts. This file wires it to the real clients: the caller's session
 * for role checks, and the service role for the feature flag and atomic league creation.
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
    mayOrganize: async () => {
      await assertMayCreateLeague(supabase, userId);
    },
    authorize: () => assertMayCreateLeague(supabase, userId),
    createLeague: async (input, grant) => {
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
        grant,
      });
      return { id: row.id, reviewStatus: grant.reviewStatus };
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
    const deps = depsFor(supabase, userId);
    // A league attached to a club must belong to a club the caller runs. The
    // gate only proves the caller may organise at all, so club_id used to reach
    // the create engine unchecked. Competition staff may attach to any club.
    if (data.club_id && !(await deps.isStaff())) {
      const { data: runsClub, error: clubErr } = await supabase.rpc("is_club_admin", {
        _club_id: data.club_id,
        _user_id: userId,
      });
      if (clubErr) throw new Error("club_authority_check_failed");
      if (runsClub !== true) throw new Error("club_authority_required");
    }
    return createClubLeagueForCaller(deps, {
      name: data.name,
      sport: data.sport,
      city: data.city || null,
      description: data.description || null,
      clubId: data.club_id ?? null,
    });
  });
