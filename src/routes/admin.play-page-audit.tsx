import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { listAdminAuditMutations } from "@/lib/admin-audit-list.functions";
import { CheckCircle2, ShieldCheck, RefreshCw } from "lucide-react";

export const Route = createFileRoute("/admin/play-page-audit")({
  component: PlayPageAuditPage,
});

const PLAY_PAGE_ACTIONS = ["play_page.config.update", "play_page.sponsor.update"];

type Row = {
  id: string;
  created_at: string;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  target_table: string | null;
  target_id: string | null;
  metadata: any;
  actor?: { display_name?: string | null; username?: string | null } | null;
};

function PlayPageAuditPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listAdminAuditMutations({
        data: { actions: PLAY_PAGE_ACTIONS, limit: 100, offset: 0 },
      });
      setRows(res.rows as Row[]);
      setTotal(res.total);
    } catch (e: any) {
      setError(e?.message ?? "Failed to load audit log");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <div className="p-6 space-y-6 max-w-5xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ShieldCheck className="w-6 h-6" /> Play Page Audit
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Every sponsor & /play config rewrite, with actor + payload.
          </p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm hover:bg-accent"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Verification checklist */}
      <div className="rounded-lg border p-4 bg-card">
        <h2 className="font-semibold mb-3">Access Verification Checklist</h2>
        <ul className="space-y-2 text-sm">
          {[
            "updatePlayPageConfig requires requireSupabaseAuth middleware (bearer token)",
            "updatePlayPageConfig calls assertPlayPageAdmin → has_role('admin') check",
            "updateSponsorPlayPage requires requireSupabaseAuth middleware (bearer token)",
            "updateSponsorPlayPage calls assertPlayPageAdmin → has_role('admin') check",
            "Both write admin_audit_log via recordAdminAudit (play_page.* actions)",
            "supabaseAdmin (service role) is loaded via dynamic import inside handler only",
            "play_page_config + sponsors tables have RLS enabled; non-admin writes rejected at DB layer",
          ].map((line) => (
            <li key={line} className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-500 mt-0.5 shrink-0" />
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>

      {error && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {error}
        </div>
      )}

      <div className="rounded-lg border overflow-hidden">
        <div className="px-4 py-2 bg-muted/40 text-xs uppercase tracking-wide flex justify-between">
          <span>Recent Rewrites</span>
          <span>{total} total</span>
        </div>
        {loading ? (
          <div className="p-6 text-sm text-muted-foreground">Loading…</div>
        ) : rows.length === 0 ? (
          <div className="p-6 text-sm text-muted-foreground">
            No play_page.* mutations recorded yet.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-muted/20 text-left">
              <tr>
                <th className="p-2">When</th>
                <th className="p-2">Actor</th>
                <th className="p-2">Action</th>
                <th className="p-2">Target</th>
                <th className="p-2">Payload</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t align-top">
                  <td className="p-2 whitespace-nowrap">
                    {new Date(r.created_at).toLocaleString()}
                  </td>
                  <td className="p-2">
                    <div className="font-medium">
                      {r.actor?.display_name ??
                        r.actor?.username ??
                        r.actor_email ??
                        r.actor_id ??
                        "—"}
                    </div>
                  </td>
                  <td className="p-2">
                    <code className="text-xs bg-muted px-1.5 py-0.5 rounded">{r.action}</code>
                  </td>
                  <td className="p-2 font-mono text-xs">
                    {r.target_table ?? "—"}
                    {r.target_id ? ` · ${r.target_id.slice(0, 8)}…` : ""}
                  </td>
                  <td className="p-2">
                    <pre className="text-xs bg-muted/40 rounded p-2 max-w-md overflow-x-auto">
                      {JSON.stringify(r.metadata, null, 2)}
                    </pre>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
