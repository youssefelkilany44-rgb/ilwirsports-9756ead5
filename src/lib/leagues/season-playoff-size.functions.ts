/**
 * C3-E slice 1 (2026-10-25) — the organizer console's entry point for a season's playoff size.
 *
 * A thin, authenticated wrapper: it resolves the actor from the request session and hands the
 * work to setSeasonPlayoffSizeForActor, so the console and the staff MCP tool share one guard,
 * one write and one audit row. Nothing is authorised here — the guard is server-side in the
 * module, not in this wrapper, so a second caller cannot bypass it by skipping the wrapper.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SetSeasonPlayoffSizeInput } from "@/lib/leagues/playoff-size";
import { setSeasonPlayoffSizeForActor } from "@/lib/leagues/season-playoff-size.server";

export const setSeasonPlayoffSize = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => SetSeasonPlayoffSizeInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: unknown; userId?: string | null };
    if (!userId) {
      return {
        ok: false as const,
        code: "forbidden" as const,
        message: "Sign in to change this playoff size.",
      };
    }
    return setSeasonPlayoffSizeForActor(supabase as never, { ...data, actorId: userId });
  });
