import { createServerFn } from "@tanstack/react-start";

export type PlayPageStats = { playerCount: number; sessionCount: number } | null;

export const getPlayPageStats = createServerFn({ method: "GET" }).handler(
  async (): Promise<PlayPageStats> => {
    try {
      // Dynamic import keeps service-role bundle out of the client graph.
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const [players, sessions] = await Promise.all([
        supabaseAdmin.from("profiles").select("*", { count: "exact", head: true }),
        supabaseAdmin.from("sessions").select("*", { count: "exact", head: true }),
      ]);
      if (players.error || sessions.error) return null;
      return {
        playerCount: players.count ?? 0,
        sessionCount: sessions.count ?? 0,
      };
    } catch (err) {
      console.error("[play-page] getPlayPageStats failed:", err);
      // Silent fallback — /play renders without the stats row.
      return null;
    }
  },
);
