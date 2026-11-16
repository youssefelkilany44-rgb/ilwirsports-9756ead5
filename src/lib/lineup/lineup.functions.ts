/**
 * 023 T12: createServerFn wrappers for the session lineup. Logic lives in lineup.server.ts; these
 * functions only check the signed-in user, validate input, and pass the caller's client through.
 * The public view is the one exception: it has no sign-in and reads through the service-role client
 * only after the session's visibility is checked (see loadPublicSessionLineup).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SPLIT_HALVES_RELEASE_ENABLED } from "@/lib/sessions/split-halves";
import {
  claimSpot,
  getPrivateLinks,
  hostMoveSpot,
  joinAndClaimSpot,
  loadPublicSessionLineup,
  loadSessionLineup,
  loadSessionTeamSheets,
  releaseSpot,
  saveLineupSettings,
  setWhatsappLink,
} from "@/lib/lineup/lineup.server";

const uuid = z.string().uuid();
const teamIndex = z.number().int().min(0).max(3);
const slotKey = z
  .string()
  .trim()
  .regex(/^[A-Z][A-Z0-9]{0,7}$/);
/** FR-011: up to 24 characters after trimming. A blank name means "use the default for this team". */
const teamName = z.object({ name: z.string().trim().max(24) }).strict();

export const getSessionLineup = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ session_id: uuid }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    // Public sessions use a trusted status read so RLS cannot hide a different
    // participant's approval from a non-host. Private sessions stay caller-scoped.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const lineup = await loadSessionLineup(supabase, data.session_id, userId, supabaseAdmin);
    return { ok: true as const, lineup };
  });

/** No sign-in. Names show only for a public session; a private session gets counts only. */
export const getPublicSessionLineup = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ session_id: uuid }).strict().parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const lineup = await loadPublicSessionLineup(supabaseAdmin, data.session_id);
    return { ok: true as const, lineup };
  });

export const claimLineupSpot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ session_id: uuid, team_index: teamIndex, slot: slotKey }).strict().parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as { supabase: any };
    return claimSpot(supabase, {
      sessionId: data.session_id,
      teamIndex: data.team_index,
      slot: data.slot,
    });
  });

/** Player: give back my own spot. Only my row is removed, and I stay joined. */
export const releaseMyLineupSpot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ session_id: uuid }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context as { supabase: any };
    return releaseSpot(supabase, { sessionId: data.session_id });
  });

export const joinAndClaimLineupSpot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ session_id: uuid, team_index: teamIndex, slot: slotKey }).strict().parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as { supabase: any };
    return joinAndClaimSpot(supabase, {
      sessionId: data.session_id,
      teamIndex: data.team_index,
      slot: data.slot,
    });
  });

/** A102: atomic selected-package join and pitch claim; legacy RPC is unchanged. */
export const joinAndClaimSplitLineupSpot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    session_id: uuid, team_index: teamIndex, slot: slotKey,
    halves_selected: z.number().int().min(1).max(4),
  }).strict().parse(d))
  .handler(async ({ data, context }) => {
    if (!SPLIT_HALVES_RELEASE_ENABLED) {
      return { ok: false as const, code: "SPLIT_HALVES_NOT_RELEASED",
        message: "Package booking is not available yet." };
    }
    const { supabase } = context as { supabase: any };
    const { data: joined, error } = await supabase.rpc("join_and_claim_split_halves_spot", {
      p_session_id: data.session_id,
      p_team_index: data.team_index,
      p_slot_key: data.slot,
      p_halves_selected: data.halves_selected,
    });
    if (error) {
      const stableCode = String(error.message ?? "").match(
        /SLOT_TAKEN|NO_FREE_SPOT|PHONE_REQUIRED|CATEGORY_RESTRICTED|SESSION_CLOSED|SPLIT_HALVES_CHOICE_(INVALID|LOCKED|REQUIRED)/,
      )?.[0] ?? "JOIN_FAILED";
      return { ok: false as const, code: stableCode, message: "Could not confirm that package and pitch spot. Please refresh and retry." };
    }
    return { ok: true as const, status: String(joined?.status ?? "joined"),
      teamIndex: data.team_index, slot: data.slot };
  });

export const saveSessionLineupSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        session_id: uuid,
        team_count: z.number().int().min(2).max(4),
        formation: z.string().trim().min(1).max(40),
        teams: z.array(teamName).max(4).optional(),
        enabled: z.boolean().optional(),
        /** Host-chosen bench size per team. Omitted keeps the derived SUB cap. */
        bench_per_team: z.number().int().min(0).max(99).optional(),
        /** Booking capacity after the lineup change. Active lineups derive this from formation and bench. */
        capacity: z.number().int().min(2).max(200).optional(),
      })
      .strict()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    return saveLineupSettings(supabase, userId, {
      sessionId: data.session_id,
      teamCount: data.team_count,
      formation: data.formation,
      teams: data.teams,
      enabled: data.enabled,
      benchPerTeam: data.bench_per_team,
      capacity: data.capacity,
    });
  });

export const hostMoveLineupSpot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ session_id: uuid, user_id: uuid, team_index: teamIndex, slot: slotKey })
      .strict()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    return hostMoveSpot(supabase, userId, {
      sessionId: data.session_id,
      userId: data.user_id,
      teamIndex: data.team_index,
      slot: data.slot,
    });
  });

export const getSessionPrivateLinks = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ session_id: uuid }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const { supabase } = context as { supabase: any };
    return getPrivateLinks(supabase, data.session_id);
  });

export const setSessionWhatsappLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({ session_id: uuid, url: z.string().max(300).nullable() })
      .strict()
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase } = context as { supabase: any };
    return setWhatsappLink(supabase, { sessionId: data.session_id, url: data.url });
  });

export const getSessionTeamSheets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ session_id: uuid }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const teams = await loadSessionTeamSheets(supabaseAdmin, data.session_id, {
      viewerId: userId,
      allowPrivate: true,
    });
    return { ok: true as const, teams };
  });

export const getPublicSessionTeamSheets = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ session_id: uuid }).strict().parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const teams = await loadSessionTeamSheets(supabaseAdmin, data.session_id, {
      viewerId: null,
      allowPrivate: false,
    });
    return { ok: true as const, teams };
  });
