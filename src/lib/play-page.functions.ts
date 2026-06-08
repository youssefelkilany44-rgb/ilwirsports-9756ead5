import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type PlayPageStats = {
  playerCount: number | null;
  sessionCount: number | null;
  degraded?: boolean;
} | null;

/**
 * Public, unauthenticated stats for the /play landing page.
 *
 * Failure policy: this fn must NEVER throw. /play is a public marketing
 * surface and a 500 here would crash the route. On Supabase / network
 * failures we log a structured line and return either a partial result
 * (one count present, the other null + `degraded: true`) or `null`.
 */
export const getPlayPageStats = createServerFn({ method: "GET" }).handler(
  async (): Promise<PlayPageStats> => {
    const startedAt = Date.now();
    try {
      // Dynamic import keeps service-role bundle out of the client graph.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const [players, sessions] = await Promise.all([
        supabaseAdmin.from("profiles").select("*", { count: "exact", head: true }),
        supabaseAdmin.from("sessions").select("*", { count: "exact", head: true }),
      ]);

      const playerErr = players.error;
      const sessionErr = sessions.error;

      if (playerErr || sessionErr) {
        // eslint-disable-next-line no-console
        console.error(
          JSON.stringify({
            kind: "play_stats_partial_error",
            at: new Date().toISOString(),
            ms: Date.now() - startedAt,
            playerError: playerErr
              ? { message: playerErr.message, code: (playerErr as any).code ?? null }
              : null,
            sessionError: sessionErr
              ? { message: sessionErr.message, code: (sessionErr as any).code ?? null }
              : null,
          }),
        );
        // Partial fallback: render whatever side succeeded.
        if (playerErr && sessionErr) return null;
        return {
          playerCount: playerErr ? null : players.count ?? 0,
          sessionCount: sessionErr ? null : sessions.count ?? 0,
          degraded: true,
        };
      }

      return {
        playerCount: players.count ?? 0,
        sessionCount: sessions.count ?? 0,
      };
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(
        JSON.stringify({
          kind: "play_stats_failure",
          at: new Date().toISOString(),
          ms: Date.now() - startedAt,
          error: err instanceof Error ? err.message : String(err),
          stack: err instanceof Error ? err.stack ?? null : null,
        }),
      );
      // Silent fallback — /play renders without the stats row.
      return null;
    }
  },
);
