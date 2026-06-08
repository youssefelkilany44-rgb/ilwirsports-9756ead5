import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export const getPlayPageStats = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const [players, sessions] = await Promise.all([
      supabaseAdmin.from("profiles").select("*", { count: "exact", head: true }),
      supabaseAdmin.from("sessions").select("*", { count: "exact", head: true }),
    ]);
    return { playerCount: players.count ?? 0, sessionCount: sessions.count ?? 0 };
  } catch {
    return null;
  }
});
