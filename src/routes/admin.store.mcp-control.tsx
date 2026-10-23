/**
 * Admin — MCP Control Tower.
 *
 * Live health for the ILWIR MCP server: total calls, error rate, top failing
 * tools, rate-limited callers, and a recent invocation stream — all sourced
 * from `mcp_tool_calls` (populated by the wrapTool telemetry helper).
 */
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { Loader2 } from "lucide-react";
import { AdminRouteGate, checkAdminRouteAccess } from "@/lib/admin-route-gate";
import { isAdminDenied } from "@/components/admin/AdminAccessDeniedNotice";

type Row = {
  id: string;
  created_at: string;
  user_id: string | null;
  tool: string;
  duration_ms: number | null;
  ok: boolean;
  error_code: string | null;
  error_message: string | null;
  rate_limited: boolean;
};

const getMcpControl = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: any) =>
    z
      .object({
        hours: z.number().int().min(1).max(168).default(24),
        limit: z.number().int().min(1).max(500).default(200),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: isAdmin, error: rErr } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (rErr) throw new Error(rErr.message);
    if (!isAdmin) throw new Error("Admin access required");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = new Date(Date.now() - data.hours * 3600_000).toISOString();
    const { data: rows, error } = await supabaseAdmin
      .from("mcp_tool_calls")
      .select(
        "id, created_at, user_id, tool, duration_ms, ok, error_code, error_message, rate_limited",
      )
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (error) throw new Error(error.message);

    const list = (rows ?? []) as Row[];
    const total = list.length;
    const errors = list.filter((r) => !r.ok).length;
    const rateLimited = list.filter((r) => r.rate_limited).length;
    const byTool = new Map<
      string,
      { calls: number; errors: number; avgMs: number; totalMs: number }
    >();
    for (const r of list) {
      const s = byTool.get(r.tool) ?? { calls: 0, errors: 0, avgMs: 0, totalMs: 0 };
      s.calls++;
      if (!r.ok) s.errors++;
      s.totalMs += r.duration_ms ?? 0;
      s.avgMs = Math.round(s.totalMs / s.calls);
      byTool.set(r.tool, s);
    }
    const perTool = [...byTool.entries()]
      .map(([tool, s]) => ({ tool, ...s, errorRate: s.calls ? s.errors / s.calls : 0 }))
      .sort((a, b) => b.errors - a.errors || b.calls - a.calls);

    return { since, total, errors, rateLimited, perTool, rows: list.slice(0, 100) };
  });

export const Route = createFileRoute("/admin/store/mcp-control")({
  beforeLoad: async () => ({
    adminRouteAccess: await checkAdminRouteAccess(),
  }),
  component: McpControl,
  head: () => ({
    meta: [{ title: "MCP Control Tower — ILWIR Admin" }, { name: "robots", content: "noindex" }],
  }),
});

function McpControl() {
  const { adminRouteAccess } = Route.useRouteContext();
  const fetchFn = useServerFn(getMcpControl);
  const q = useQuery({
    queryKey: ["mcp-control", 24],
    queryFn: () => fetchFn({ data: { hours: 24, limit: 300 } }),
    enabled: adminRouteAccess.allowed,
    refetchInterval: 15_000,
  });

  if (!adminRouteAccess.allowed || isAdminDenied(q.error)) {
    return (
      <AdminRouteGate
        allowed={adminRouteAccess.allowed}
        error={q.error}
        surface="MCP Control Tower"
      />
    );
  }

  if (q.isLoading) {
    return (
      <div className="p-6 flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading MCP telemetry…
      </div>
    );
  }
  if (q.error) {
    return (
      <div className="p-6 text-sm text-destructive">
        Could not load MCP telemetry: {(q.error as Error).message}
      </div>
    );
  }
  const d = q.data!;
  const errorRate = d.total ? Math.round((d.errors / d.total) * 100) : 0;

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-6xl mx-auto">
      <header>
        <h1 className="text-2xl font-semibold">MCP Control Tower</h1>
        <p className="text-sm text-muted-foreground">
          Live tool health for the ILWIR MCP server — last 24h. Auto-refreshes every 15s.
        </p>
      </header>

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Total calls" value={d.total} />
        <Stat label="Errors" value={d.errors} tone={d.errors > 0 ? "warn" : "ok"} />
        <Stat label="Error rate" value={`${errorRate}%`} tone={errorRate > 10 ? "warn" : "ok"} />
        <Stat label="Rate limited" value={d.rateLimited} tone={d.rateLimited > 0 ? "warn" : "ok"} />
      </section>

      <section>
        <h2 className="text-lg font-medium mb-2">Per-tool health</h2>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th className="p-2">Tool</th>
                <th className="p-2 text-right">Calls</th>
                <th className="p-2 text-right">Errors</th>
                <th className="p-2 text-right">Error %</th>
                <th className="p-2 text-right">Avg ms</th>
              </tr>
            </thead>
            <tbody>
              {d.perTool.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-4 text-center text-muted-foreground">
                    No tool calls yet in this window.
                  </td>
                </tr>
              )}
              {d.perTool.map((t) => (
                <tr key={t.tool} className="border-t">
                  <td className="p-2 font-mono text-xs">{t.tool}</td>
                  <td className="p-2 text-right">{t.calls}</td>
                  <td className="p-2 text-right">{t.errors}</td>
                  <td className={`p-2 text-right ${t.errorRate > 0.1 ? "text-destructive" : ""}`}>
                    {Math.round(t.errorRate * 100)}%
                  </td>
                  <td className="p-2 text-right">{t.avgMs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="text-lg font-medium mb-2">Recent invocations</h2>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left">
              <tr>
                <th className="p-2">Time</th>
                <th className="p-2">Tool</th>
                <th className="p-2">User</th>
                <th className="p-2">ms</th>
                <th className="p-2">Result</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-4 text-center text-muted-foreground">
                    No recent calls.
                  </td>
                </tr>
              )}
              {d.rows.map((r) => (
                <tr key={r.id} className="border-t align-top">
                  <td className="p-2 whitespace-nowrap text-xs">
                    {new Date(r.created_at).toLocaleTimeString()}
                  </td>
                  <td className="p-2 font-mono text-xs">{r.tool}</td>
                  <td className="p-2 font-mono text-[10px] text-muted-foreground">
                    {r.user_id?.slice(0, 8) ?? "anon"}
                  </td>
                  <td className="p-2 text-right">{r.duration_ms ?? "—"}</td>
                  <td className="p-2 text-xs">
                    {r.ok ? (
                      <span className="text-emerald-600">ok</span>
                    ) : (
                      <span className="text-destructive">
                        {r.rate_limited ? "rate_limited" : (r.error_code ?? "error")}
                        {r.error_message ? `: ${r.error_message.slice(0, 80)}` : ""}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Stat({
  label,
  value,
  tone = "ok",
}: {
  label: string;
  value: number | string;
  tone?: "ok" | "warn";
}) {
  return (
    <div
      className={`rounded-lg border p-3 ${tone === "warn" ? "bg-destructive/5 border-destructive/30" : "bg-card"}`}
    >
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-2xl font-semibold mt-1">{value}</div>
    </div>
  );
}
