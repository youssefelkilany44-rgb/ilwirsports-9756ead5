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
      {
        table: "clubs",
        run: () => supabase.from("clubs").select("id", { count: "exact", head: true }),
      },
      {
        table: "sessions",
        run: () => supabase.from("sessions").select("id", { count: "exact", head: true }),
      },
      {
        table: "tournaments",
        run: () => supabase.from("tournaments").select("id", { count: "exact", head: true }),
      },
      {
        table: "sponsors",
        run: () => supabase.from("sponsors").select("id", { count: "exact", head: true }),
      },
      {
        table: "whatsapp_groups",
        run: () => supabase.from("whatsapp_groups").select("id", { count: "exact", head: true }),
      },
    ];

    const timedProbes = probes.map(async (p) => {
      const started = Date.now();
      try {
        const value: any = await p.run();
        return { table: p.table, latencyMs: Date.now() - started, value, error: null as any };
      } catch (err) {
        return { table: p.table, latencyMs: Date.now() - started, value: null as any, error: err };
      }
    });
    const settled = await Promise.all(timedProbes);
    const rows: HomeFeedDiagRow[] = settled.map(({ table, latencyMs, value, error }) => {
      if (error) {
        return {
          table,
          ok: false,
          count: 0,
          latencyMs,
          message: String((error as any)?.message ?? error),
        };
      }
      if (value?.error) {
        return {
          table,
          ok: false,
          count: 0,
          latencyMs,
          code: value.error.code ?? null,
          message: value.error.message ?? String(value.error),
        };
      }
      return { table, ok: true, count: Number(value?.count ?? 0), latencyMs };
    });

    return { rows };
  });
