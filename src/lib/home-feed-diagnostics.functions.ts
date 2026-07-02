/**
 * Admin-only home-feed diagnostics.
 *
 * Runs the five carousel queries (clubs, sessions, tournaments, sponsors,
 * whatsapp_groups) as the authenticated caller and reports success/count
 * or the exact Supabase error (permission denied, RLS, missing grant, …).
 *
 * Gated by has_role(_role='admin').
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type HomeFeedDiagRow = {
  table: string;
  ok: boolean;
  count: number;
  latencyMs: number;
  code?: string | null;
  message?: string | null;
};

export const getHomeFeedDiagnostics = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ rows: HomeFeedDiagRow[] }> => {
    const { supabase, userId } = context;

    const { data: isAdmin, error: roleErr } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (roleErr) throw new Error(roleErr.message);
    if (!isAdmin) throw new Error("Forbidden: admin role required");

    const probes: Array<{ table: string; run: () => PromiseLike<any> }> = [
      { table: "clubs", run: () => supabase.from("clubs").select("id", { count: "exact", head: true }) },
      { table: "sessions", run: () => supabase.from("sessions").select("id", { count: "exact", head: true }) },
      { table: "tournaments", run: () => supabase.from("tournaments").select("id", { count: "exact", head: true }) },
      { table: "sponsors", run: () => supabase.from("sponsors").select("id", { count: "exact", head: true }) },
      { table: "whatsapp_groups", run: () => supabase.from("whatsapp_groups").select("id", { count: "exact", head: true }) },
    ];

    const settled = await Promise.allSettled(probes.map((p) => p.run()));
    const rows: HomeFeedDiagRow[] = settled.map((r, i) => {
      const table = probes[i].table;
      if (r.status === "rejected") {
        return { table, ok: false, count: 0, message: String((r.reason as any)?.message ?? r.reason) };
      }
      const v: any = r.value;
      if (v?.error) {
        return {
          table,
          ok: false,
          count: 0,
          code: v.error.code ?? null,
          message: v.error.message ?? String(v.error),
        };
      }
      return { table, ok: true, count: Number(v?.count ?? 0) };
    });

    return { rows };
  });
