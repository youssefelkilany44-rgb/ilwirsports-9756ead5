/**
 * Admin: notification MCP + session-notification audit log.
 * Reads mcp_tool_calls filtered to notification/campaign/promo tools.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin/notifications/audit")({
  head: () => ({ meta: [{ title: "Notification Audit · ILWIR Admin" }] }),
  component: NotificationAuditPage,
});

const TOOL_PATTERNS = ["notification", "campaign", "promo", "push", "sw_health", "notify"];

function NotificationAuditPage() {
  const [q, setQ] = useState("");

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin", "notification_audit"],
    queryFn: async () => {
      // mcp_tool_calls RLS restricts to admins. Column names must match the live
      // table exactly: `tool` and `user_id` (not tool_name/actor_id), and there is
      // no `input` column — the telemetry writer stores only the fields below.
      const orClause = TOOL_PATTERNS.map((p) => `tool.ilike.%${p}%`).join(",");
      const { data, error } = await supabase
        .from("mcp_tool_calls")
        .select("id,created_at,user_id,tool,ok,error_code,error_message,duration_ms")
        .or(orClause)
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      return data ?? [];
    },
  });

  const filtered = (data ?? []).filter((r: any) =>
    q ? JSON.stringify(r).toLowerCase().includes(q.toLowerCase()) : true,
  );

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Notification Audit</h1>
          <p className="text-sm text-muted-foreground">
            All MCP actions that touch notifications, campaigns, promos, and push delivery.
          </p>
        </div>
        <Link
          to="/admin/notifications/campaigns"
          className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
        >
          ← Campaign Center
        </Link>
      </header>

      <input
        type="search"
        placeholder="Search tool name, actor, error…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        className="mb-4 w-full rounded-md border px-3 py-2 text-sm"
      />

      {isLoading ? (
        <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
          Loading…
        </div>
      ) : error ? (
        <div className="rounded-lg border border-destructive/50 bg-destructive/5 p-4 text-sm text-destructive">
          Failed to load: {(error as Error).message}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border p-6 text-center text-sm text-muted-foreground">
          No notification MCP calls recorded yet.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">Tool</th>
                <th className="px-3 py-2">Actor</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Duration</th>
                <th className="px-3 py-2">Error</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r: any) => (
                <tr key={r.id} className="border-t align-top">
                  <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                    {new Date(r.created_at).toLocaleString()}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">{r.tool}</td>
                  <td className="px-3 py-2 font-mono text-xs">
                    {r.user_id ? String(r.user_id).slice(0, 8) : "—"}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-xs ${
                        r.ok
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "bg-destructive/15 text-destructive"
                      }`}
                    >
                      {r.ok ? "ok" : "fail"}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {r.duration_ms != null ? `${r.duration_ms}ms` : "—"}
                  </td>
                  <td className="px-3 py-2 text-xs text-destructive">
                    {r.error_code || r.error_message || ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
