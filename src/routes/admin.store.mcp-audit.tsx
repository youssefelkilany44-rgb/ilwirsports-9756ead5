/**
 * Admin — MCP god-mode audit view.
 *
 * Shows every admin_select/insert/update/delete call logged via
 * store_audit_log with tool name, table, row counts, filters, dry-run flag
 * and trace_id so support can retrace agent actions end-to-end.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createServerFn, useServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { AdminRouteGate, checkAdminRouteAccess } from "@/lib/admin-route-gate";
import { isAdminDenied } from "@/components/admin/AdminAccessDeniedNotice";

type AuditPayload = {
  trace_id?: string | null;
  table?: string;
  row_count?: number;
  dry_run?: boolean;
  filters?: unknown;
  patch?: unknown;
};

function auditPayload(value: unknown): AuditPayload {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as AuditPayload) : {};
}

const listMcpAdminAudit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        tool: z.string().optional().nullable(),
        trace_id: z.string().optional().nullable(),
        limit: z.number().int().min(1).max(500).default(200),
      })
      .parse(d),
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
    let q = supabaseAdmin
      .from("store_audit_log")
      .select("id, created_at, actor, action, entity, after")
      .like("action", "admin\\_%")
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (data.tool) q = q.eq("action", data.tool);
    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    let filtered = rows ?? [];
    if (data.trace_id) {
      filtered = filtered.filter((r) => auditPayload(r.after).trace_id === data.trace_id);
    }
    return filtered;
  });

export const Route = createFileRoute("/admin/store/mcp-audit")({
  beforeLoad: async () => ({
    adminRouteAccess: await checkAdminRouteAccess(),
  }),
  component: McpAuditPage,
});

function McpAuditPage() {
  const { adminRouteAccess } = Route.useRouteContext();
  const load = useServerFn(listMcpAdminAudit);
  const [tool, setTool] = useState("");
  const [traceId, setTraceId] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-mcp-audit", tool, traceId],
    queryFn: () => load({ data: { tool: tool || null, trace_id: traceId || null, limit: 200 } }),
    enabled: adminRouteAccess.allowed,
  });
  const rows = data ?? [];

  if (!adminRouteAccess.allowed || isAdminDenied(error)) {
    return (
      <AdminRouteGate
        allowed={adminRouteAccess.allowed}
        error={error}
        surface="MCP admin tool audit"
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <header className="mb-4">
        <h1 className="font-display text-2xl text-pearl">MCP admin tool audit</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Every god-mode MCP call: tool, table, filters, row count, dry-run, and trace ID.
        </p>
      </header>
      <div className="mb-3 flex flex-wrap gap-2 rounded-2xl border border-border bg-card p-3 text-xs">
        <select
          value={tool}
          onChange={(e) => setTool(e.target.value)}
          className="rounded-md bg-card px-2 py-1 text-pearl ring-1 ring-emerald-900/50"
        >
          <option value="">All tools</option>
          {[
            "admin_select",
            "admin_insert",
            "admin_update",
            "admin_delete",
            "admin_insert.dry_run",
            "admin_update.dry_run",
            "admin_delete.dry_run",
          ].map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <input
          value={traceId}
          onChange={(e) => setTraceId(e.target.value)}
          placeholder="trace_id"
          className="rounded-md bg-card px-2 py-1 text-pearl ring-1 ring-emerald-900/50"
        />
      </div>
      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading…
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No MCP admin actions logged yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full text-xs text-pearl">
            <thead className="bg-emerald-500/10 text-foreground/80">
              <tr>
                <th className="px-2 py-2 text-left">When</th>
                <th className="px-2 py-2 text-left">Tool</th>
                <th className="px-2 py-2 text-left">Table</th>
                <th className="px-2 py-2 text-right">Rows</th>
                <th className="px-2 py-2 text-left">Dry-run</th>
                <th className="px-2 py-2 text-left">Trace</th>
                <th className="px-2 py-2 text-left">Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const a = auditPayload(r.after);
                return (
                  <tr key={r.id} className="border-t border-border align-top">
                    <td className="px-2 py-2 whitespace-nowrap text-muted-foreground">
                      {new Date(r.created_at).toLocaleString()}
                    </td>
                    <td className="px-2 py-2 whitespace-nowrap">{r.action}</td>
                    <td className="px-2 py-2 whitespace-nowrap">{a.table ?? r.entity}</td>
                    <td className="px-2 py-2 text-right">{a.row_count ?? 0}</td>
                    <td className="px-2 py-2">{a.dry_run ? "yes" : "no"}</td>
                    <td className="px-2 py-2 font-mono text-[10px] text-muted-foreground">
                      {a.trace_id ?? "—"}
                    </td>
                    <td className="px-2 py-2 max-w-md">
                      <details>
                        <summary className="cursor-pointer text-muted-foreground">view</summary>
                        <pre className="mt-1 max-h-64 overflow-auto rounded bg-card p-2 text-[10px]">
                          {JSON.stringify({ filters: a.filters, patch: a.patch }, null, 2)}
                        </pre>
                      </details>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
