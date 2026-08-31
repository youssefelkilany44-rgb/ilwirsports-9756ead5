import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { currentSession } from "@/lib/current-user";
import { toast } from "sonner";
import { listEmailDispatches } from "@/lib/admin/email-failures.functions";
import {
  listRecentEmailSendFailures,
  listEmailAlerts,
  acknowledgeEmailAlert,
  type RecentEmailFailure,
} from "@/lib/admin/email-send-failures.functions";

const SENDER_DOMAIN = "updates.ilwirsports.app";

export const Route = createFileRoute("/admin/email-health")({
  head: () => ({
    meta: [
      { title: "Email Health · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: EmailHealthPage,
});

type Row = {
  id: string;
  session_id: string;
  template_name: string;
  window_key: string | null;
  source: string;
  status: "queued" | "sent" | "skipped" | "failed";
  reason: string | null;
  recipient_email: string | null;
  recipient_user_id: string | null;
  idempotency_key: string | null;
  message_id: string | null;
  is_test: boolean;
  created_at: string;
};

const STATUS_COLOR: Record<string, string> = {
  sent: "bg-emerald-500/20 text-emerald-200 ring-emerald-400/30",
  queued: "bg-sky-500/20 text-sky-200 ring-sky-400/30",
  skipped: "bg-amber-500/20 text-amber-200 ring-amber-400/30",
  failed: "bg-rose-500/20 text-rose-200 ring-rose-400/30",
};

function redact(e?: string | null) {
  if (!e) return "—";
  const [l, d] = e.split("@");
  if (!l || !d) return "***";
  return `${l[0]}***@${d}`;
}

function EmailHealthPage() {
  const [data, setData] = useState<{
    rows: Row[];
    counts: Record<string, number>;
    templates: string[];
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState({
    status: "" as "" | Row["status"],
    template: "",
    session_id: "",
    recipient: "",
    since_hours: 24,
  });

  // Test runner state
  const [testSessionId, setTestSessionId] = useState("");
  const [testWindow, setTestWindow] = useState<"24h" | "3h" | "both">("24h");
  const [testEmail, setTestEmail] = useState("");
  const [testResult, setTestResult] = useState<any>(null);
  const [testRunning, setTestRunning] = useState(false);

  // Email-send-log failures + alerts state
  const [failures, setFailures] = useState<RecentEmailFailure[]>([]);
  const [sendCounts, setSendCounts] = useState<Record<string, number>>({});
  const [alerts, setAlerts] = useState<any[]>([]);
  const [failuresLoading, setFailuresLoading] = useState(false);

  async function loadFailures() {
    setFailuresLoading(true);
    try {
      const [f, a] = await Promise.all([
        listRecentEmailSendFailures({ data: { sinceHours: 24, limit: 50 } }),
        listEmailAlerts({ data: { onlyOpen: false, limit: 10 } }),
      ]);
      setFailures((f as any).failures ?? []);
      setSendCounts((f as any).counts ?? {});
      setAlerts((a as any).alerts ?? []);
    } catch (e: any) {
      console.error("loadFailures", e);
    } finally {
      setFailuresLoading(false);
    }
  }

  async function load() {
    setLoading(true);
    try {
      const res = await listEmailDispatches({
        data: {
          status: filters.status || undefined,
          template: filters.template || undefined,
          session_id: filters.session_id || undefined,
          recipient: filters.recipient || undefined,
          since_hours: filters.since_hours,
          limit: 200,
        },
      });
      setData(res as any);
    } catch (e: any) {
      console.error(e);
      setData({ rows: [], counts: {}, templates: [] });
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
    loadFailures();

    // Realtime: toast on new failure / dlq / bounced and on new alerts.
    const ch = supabase
      .channel("admin-email-health")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "email_send_log" },
        (payload) => {
          const row: any = payload.new;
          if (row?.status === "failed" || row?.status === "dlq" || row?.status === "bounced") {
            toast.error(`Email ${row.status}: ${row.template_name ?? "unknown"}`, {
              description: row.error_message ?? row.recipient_email ?? "",
            });
            loadFailures();
          }
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "admin_email_alerts" },
        (payload) => {
          const row: any = payload.new;
          toast.warning(row?.message ?? "New email-send alert", {
            description: `${row?.failure_count ?? 0} failures in ${row?.window_minutes ?? 15} min`,
          });
          loadFailures();
        },
      );
    safeSubscribe(ch);

    // Polling fallback (~20s, paused when tab hidden) — covers cases where the
    // realtime broadcast is dropped (e.g. admin_email_alerts no longer in the
    // supabase_realtime publication).
    const poll = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        load();
        loadFailures();
      }
    }, 20000);
    const onVis = () => {
      if (document.visibilityState === "visible") {
        load();
        loadFailures();
      }
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      safeRemoveChannel(ch);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function ackAlert(id: string) {
    try {
      await acknowledgeEmailAlert({ data: { id } });
      setAlerts((cur) =>
        cur.map((a) => (a.id === id ? { ...a, acknowledged_at: new Date().toISOString() } : a)),
      );
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to acknowledge");
    }
  }

  async function runTest() {
    if (!testSessionId) return;
    setTestRunning(true);
    setTestResult(null);
    try {
      const sess = await currentSession();
      const token = sess?.access_token;
      const res = await fetch("/api/public/hooks/session-reminders-test", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          session_id: testSessionId,
          window: testWindow,
          target_email: testEmail || undefined,
        }),
      });
      const json = await res.json().catch(() => ({ ok: false, status: res.status }));
      setTestResult(json);
      await load();
    } catch (e: any) {
      setTestResult({ ok: false, error: e?.message });
    } finally {
      setTestRunning(false);
    }
  }

  return (
    <div className="px-4 py-6 md:px-8">
      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold text-emerald-100">Email Health</h1>
        <p className="mt-1 text-sm text-emerald-200/60">
          Transactional session-email dispatch history. Filter by session, template, recipient.
        </p>
      </header>

      {/* KPIs */}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {(["sent", "queued", "skipped", "failed"] as const).map((k) => (
          <div key={k} className="rounded-xl border border-emerald-900/30 bg-black/40 p-4">
            <p className="text-[10px] uppercase tracking-[0.2em] text-emerald-200/40">{k}</p>
            <p className="mt-1 text-3xl font-bold text-emerald-50">{data?.counts?.[k] ?? 0}</p>
          </div>
        ))}
      </div>

      {/* Domain status widget */}
      <section className="mb-6 rounded-xl border border-emerald-900/30 bg-black/40 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-emerald-100">Sender domain</h2>
            <p className="mt-1 font-mono text-xs text-emerald-200/70">{SENDER_DOMAIN}</p>
            <p className="mt-2 text-xs text-emerald-200/60">
              DNS verification status, SPF / DKIM records, and bounce stats are managed by Lovable
              Emails. Open <span className="font-semibold text-emerald-100">Cloud → Emails</span> to
              confirm the domain has reached{" "}
              <span className="font-semibold text-emerald-100">Active</span> before testing password
              reset.
            </p>
            <ol className="mt-2 list-decimal pl-5 text-[11px] text-emerald-200/50 space-y-0.5">
              <li>Pending — domain added, awaiting NS delegation</li>
              <li>Verifying DNS — NS records detected, propagating (up to 72h)</li>
              <li>Active — DKIM/SPF/MX issued, sending live</li>
            </ol>
          </div>
        </div>
      </section>

      {/* Alerts (cron-driven failure spikes) */}
      {alerts.length > 0 && (
        <section className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4">
          <h2 className="text-sm font-semibold text-amber-100">Active alerts</h2>
          <ul className="mt-3 space-y-2">
            {alerts.map((a) => (
              <li
                key={a.id}
                className={`flex items-start justify-between gap-3 rounded-md border p-3 text-xs ${
                  a.acknowledged_at
                    ? "border-emerald-900/30 bg-black/30 text-emerald-200/50"
                    : a.severity === "critical"
                      ? "border-rose-500/40 bg-rose-500/10 text-rose-100"
                      : "border-amber-500/40 bg-amber-500/10 text-amber-100"
                }`}
              >
                <div className="flex-1">
                  <div className="font-semibold">{a.message}</div>
                  <div className="mt-0.5 text-[10px] opacity-70">
                    {new Date(a.created_at).toLocaleString()} · severity: {a.severity}
                  </div>
                </div>
                {!a.acknowledged_at && (
                  <button
                    onClick={() => ackAlert(a.id)}
                    className="rounded-md bg-white/10 px-2 py-1 text-[10px] font-semibold ring-1 ring-white/20 hover:bg-white/20"
                  >
                    Dismiss
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Recent email_send_log failures */}
      <section className="mb-6 rounded-xl border border-rose-500/20 bg-black/40 p-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-rose-100">Recent email send failures</h2>
            <p className="mt-0.5 text-[11px] text-emerald-200/50">
              Latest failed / dlq / bounced rows from <code>email_send_log</code> (last 24h, deduped
              by message).
            </p>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-emerald-200/60">
            <span>
              failed: <b className="text-rose-300">{sendCounts.failed ?? 0}</b>
            </span>
            <span>
              dlq: <b className="text-rose-300">{sendCounts.dlq ?? 0}</b>
            </span>
            <span>
              bounced: <b className="text-amber-300">{sendCounts.bounced ?? 0}</b>
            </span>
            <button
              onClick={loadFailures}
              className="ml-2 rounded-md bg-emerald-500/20 px-2 py-1 text-[10px] font-semibold text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
            >
              Refresh
            </button>
          </div>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="min-w-full text-left text-xs">
            <thead className="text-emerald-200/50">
              <tr>
                <th className="px-2 py-1 font-medium">Time</th>
                <th className="px-2 py-1 font-medium">Status</th>
                <th className="px-2 py-1 font-medium">Template</th>
                <th className="px-2 py-1 font-medium">Recipient</th>
                <th className="px-2 py-1 font-medium">Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rose-500/10 text-rose-100/90">
              {failuresLoading && (
                <tr>
                  <td colSpan={5} className="px-2 py-4 text-center text-emerald-200/50">
                    Loading…
                  </td>
                </tr>
              )}
              {!failuresLoading && failures.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-2 py-4 text-center text-emerald-200/40">
                    No failures in the last 24h.
                  </td>
                </tr>
              )}
              {failures.map((f) => (
                <tr key={(f.message_id ?? "") + f.created_at}>
                  <td className="px-2 py-1 whitespace-nowrap text-emerald-200/70">
                    {new Date(f.created_at).toLocaleString()}
                  </td>
                  <td className="px-2 py-1">
                    <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] ring-1 ring-rose-400/30">
                      {f.status}
                    </span>
                  </td>
                  <td className="px-2 py-1 font-mono text-[11px]">{f.template_name ?? "—"}</td>
                  <td className="px-2 py-1 font-mono text-[11px]">{f.recipient_email ?? "—"}</td>
                  <td className="px-2 py-1 text-[11px] text-rose-200/80">
                    {f.error_message ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Test runner */}
      <section className="mb-6 rounded-xl border border-emerald-900/30 bg-black/40 p-4">
        <h2 className="text-sm font-semibold text-emerald-100">Simulate cron window</h2>
        <p className="mt-1 text-xs text-emerald-200/50">
          Fires the 24h prep / 3h arrival pipeline end-to-end. If you set a target email, only that
          address receives the test (otherwise: host + active participants).
        </p>
        <div className="mt-3 grid gap-2 md:grid-cols-4">
          <input
            value={testSessionId}
            onChange={(e) => setTestSessionId(e.target.value)}
            placeholder="Session ID (uuid)"
            className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50 placeholder:text-emerald-200/30"
          />
          <select
            value={testWindow}
            onChange={(e) => setTestWindow(e.target.value as any)}
            className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50"
          >
            <option value="24h">24h prep</option>
            <option value="3h">3h arrival</option>
            <option value="both">Both</option>
          </select>
          <input
            value={testEmail}
            onChange={(e) => setTestEmail(e.target.value)}
            placeholder="Override target email (optional)"
            className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50 placeholder:text-emerald-200/30"
          />
          <button
            onClick={runTest}
            disabled={!testSessionId || testRunning}
            className="rounded-md bg-emerald-500/20 px-3 py-2 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30 disabled:opacity-50"
          >
            {testRunning ? "Running…" : "Run test"}
          </button>
        </div>
        {testResult && (
          <pre className="mt-3 max-h-60 overflow-auto rounded-md bg-black/60 p-3 text-xs text-emerald-100">
            {JSON.stringify(testResult, null, 2)}
          </pre>
        )}
      </section>

      {/* Filters */}
      <section className="mb-4 grid gap-2 md:grid-cols-5">
        <select
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value as any })}
          className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50"
        >
          <option value="">All statuses</option>
          <option value="sent">Sent</option>
          <option value="queued">Queued</option>
          <option value="skipped">Skipped</option>
          <option value="failed">Failed</option>
        </select>
        <select
          value={filters.template}
          onChange={(e) => setFilters({ ...filters, template: e.target.value })}
          className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50"
        >
          <option value="">All templates</option>
          {data?.templates.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <input
          value={filters.session_id}
          onChange={(e) => setFilters({ ...filters, session_id: e.target.value })}
          placeholder="Session ID"
          className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50 placeholder:text-emerald-200/30"
        />
        <input
          value={filters.recipient}
          onChange={(e) => setFilters({ ...filters, recipient: e.target.value })}
          placeholder="Recipient email"
          className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50 placeholder:text-emerald-200/30"
        />
        <div className="flex gap-2">
          <select
            value={filters.since_hours}
            onChange={(e) => setFilters({ ...filters, since_hours: Number(e.target.value) })}
            className="flex-1 rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50"
          >
            <option value={1}>1h</option>
            <option value={24}>24h</option>
            <option value={24 * 7}>7d</option>
            <option value={24 * 30}>30d</option>
          </select>
          <button
            onClick={load}
            className="rounded-md bg-emerald-500/20 px-3 py-2 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
          >
            Apply
          </button>
        </div>
      </section>

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-emerald-900/30 bg-black/40">
        <table className="min-w-full text-left text-xs">
          <thead className="text-emerald-200/50">
            <tr>
              <th className="px-3 py-2 font-medium">Time</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Template</th>
              <th className="px-3 py-2 font-medium">Window</th>
              <th className="px-3 py-2 font-medium">Source</th>
              <th className="px-3 py-2 font-medium">Recipient</th>
              <th className="px-3 py-2 font-medium">Reason</th>
              <th className="px-3 py-2 font-medium">Session</th>
              <th className="px-3 py-2 font-medium">Idempotency</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-900/20 text-emerald-100/90">
            {loading && (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-emerald-200/50">
                  Loading…
                </td>
              </tr>
            )}
            {!loading && (data?.rows.length ?? 0) === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-emerald-200/40">
                  No dispatches in this window.
                </td>
              </tr>
            )}
            {data?.rows.map((r) => (
              <tr key={r.id} className="hover:bg-emerald-500/5">
                <td className="px-3 py-2 whitespace-nowrap text-emerald-200/70">
                  {new Date(r.created_at).toLocaleString()}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] ring-1 ring-inset ${STATUS_COLOR[r.status] ?? ""}`}
                  >
                    {r.status}
                  </span>
                  {r.is_test && (
                    <span className="ml-1 rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] text-purple-200 ring-1 ring-purple-400/30">
                      test
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 font-mono text-[11px]">{r.template_name}</td>
                <td className="px-3 py-2 text-emerald-200/70">{r.window_key ?? "—"}</td>
                <td className="px-3 py-2 text-emerald-200/70">
                  {r.source === "host" ? (
                    <span
                      title="Host session edit notification (reschedule / venue / cancel or manual host send)"
                      className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-amber-100 ring-1 ring-amber-400/30"
                    >
                      Host edit
                    </span>
                  ) : (
                    r.source
                  )}
                </td>
                <td className="px-3 py-2 font-mono text-[11px]">{redact(r.recipient_email)}</td>
                <td className="px-3 py-2 text-emerald-200/70">{r.reason ?? "—"}</td>
                <td className="px-3 py-2 font-mono text-[10px] text-emerald-200/50">
                  {r.session_id.slice(0, 8)}…
                </td>
                <td className="px-3 py-2 font-mono text-[10px] text-emerald-200/50">
                  {r.idempotency_key ? r.idempotency_key.slice(-24) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
