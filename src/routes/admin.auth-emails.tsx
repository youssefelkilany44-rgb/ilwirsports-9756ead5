import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { listAuthEmailSendLog } from "@/lib/admin.functions";

export const Route = createFileRoute("/admin/auth-emails")({
  head: () => ({
    meta: [
      { title: "Auth Emails · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AuthEmailsPage,
});

type AuthTemplate = "all" | "recovery" | "signup" | "otp";
type AuthStatus =
  | "all"
  | "pending"
  | "sent"
  | "failed"
  | "dlq"
  | "suppressed"
  | "bounced"
  | "complained";

type LogRow = {
  id: string;
  message_id: string | null;
  template_name: string;
  recipient_email: string | null;
  status: string;
  error_message: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

const STATUS_COLOR: Record<string, string> = {
  sent: "bg-emerald-500/20 text-emerald-100 ring-emerald-400/30",
  pending: "bg-sky-500/20 text-sky-100 ring-sky-400/30",
  failed: "bg-rose-500/20 text-rose-100 ring-rose-400/30",
  dlq: "bg-rose-500/20 text-rose-100 ring-rose-400/30",
  suppressed: "bg-amber-500/20 text-amber-100 ring-amber-400/30",
  bounced: "bg-orange-500/20 text-orange-100 ring-orange-400/30",
  complained: "bg-orange-500/20 text-orange-100 ring-orange-400/30",
};

function redact(email?: string | null) {
  if (!email) return "—";
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  return `${local[0]}***@${domain}`;
}

function csvEscape(v: unknown): string {
  if (v == null) return "";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function downloadCsv(rows: LogRow[]) {
  const headers = [
    "created_at",
    "template_name",
    "status",
    "recipient_email",
    "message_id",
    "subject",
    "sender",
    "error_message",
    "metadata",
  ];
  const lines = [headers.join(",")];
  for (const r of rows) {
    const meta = (r.metadata ?? {}) as Record<string, any>;
    lines.push(
      [
        r.created_at,
        r.template_name,
        r.status,
        r.recipient_email ?? "",
        r.message_id ?? "",
        meta.subject ?? "",
        meta.from ?? meta.sender ?? meta.from_email ?? "",
        r.error_message ?? "",
        r.metadata ? JSON.stringify(r.metadata) : "",
      ]
        .map(csvEscape)
        .join(","),
    );
  }
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `auth-emails-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function ForgotPasswordHint() {
  return (
    <div className="mb-4 rounded-lg border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
      <strong className="font-semibold">Hook health check:</strong> trigger a “Forgot password” from
      the login page, then click Refresh. A row with{" "}
      <code className="rounded bg-black/40 px-1">template_name=recovery</code> should appear in
      seconds — first as <code>pending</code>, then <code>sent</code>. If nothing appears, the
      Supabase Send Email Hook is not registered (Cloud → Emails → Rerun Setup is still blocked by
      the pending database ownership fix).
    </div>
  );
}

function AuthEmailsPage() {
  const [rows, setRows] = useState<LogRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [byTemplate, setByTemplate] = useState<Record<string, number>>({
    recovery: 0,
    signup: 0,
    otp: 0,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filters, setFilters] = useState({
    template: "all" as AuthTemplate,
    status: "all" as AuthStatus,
    recipient: "",
    sender: "",
    subject: "",
    since_hours: 24 * 7,
  });

  const latest = useMemo(
    () => (rows[0]?.created_at ? new Date(rows[0].created_at).toLocaleString() : "—"),
    [rows],
  );

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await listAuthEmailSendLog({
        data: {
          template: filters.template,
          status: filters.status,
          recipient: filters.recipient || undefined,
          sender: filters.sender || undefined,
          subject: filters.subject || undefined,
          since_hours: filters.since_hours,
          limit: 500,
        },
      });
      setRows((res as any).rows ?? []);
      setCounts((res as any).counts ?? {});
      setByTemplate((res as any).byTemplate ?? { recovery: 0, signup: 0, otp: 0 });
    } catch (e: any) {
      setRows([]);
      setError(e?.message ?? "Failed to load auth email logs.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="px-4 py-6 md:px-8">
      <header className="mb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-emerald-300/60">
            Email delivery
          </p>
          <h1 className="font-display text-2xl font-bold text-emerald-100">Auth Emails</h1>
          <p className="mt-1 max-w-2xl text-sm text-emerald-200/60">
            Monitor password reset, signup verification, and OTP entries from email_send_log.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => downloadCsv(rows)}
            disabled={rows.length === 0}
            className="rounded-md bg-emerald-500/10 px-4 py-2 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/20 disabled:opacity-50"
          >
            Export CSV ({rows.length})
          </button>
          <button
            onClick={load}
            disabled={loading}
            className="rounded-md bg-emerald-500/20 px-4 py-2 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30 disabled:opacity-50"
          >
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </header>

      <ForgotPasswordHint />

      <section className="mb-6 grid gap-3 md:grid-cols-4">
        <Stat label="Unique auth emails" value={counts.total ?? 0} />
        <Stat label="Recovery" value={byTemplate.recovery ?? 0} />
        <Stat label="Signup" value={byTemplate.signup ?? 0} />
        <Stat label="OTP" value={byTemplate.otp ?? 0} hint={`Latest: ${latest}`} />
      </section>

      <section className="mb-4 grid gap-2 md:grid-cols-4 lg:grid-cols-7">
        <select
          value={filters.template}
          onChange={(e) => setFilters({ ...filters, template: e.target.value as AuthTemplate })}
          className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50"
        >
          <option value="all">All templates</option>
          <option value="recovery">Recovery</option>
          <option value="signup">Signup</option>
          <option value="otp">OTP</option>
        </select>
        <select
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value as AuthStatus })}
          className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50"
        >
          <option value="all">All statuses</option>
          <option value="pending">Pending</option>
          <option value="sent">Sent</option>
          <option value="failed">Failed</option>
          <option value="dlq">DLQ</option>
          <option value="suppressed">Suppressed</option>
          <option value="bounced">Bounced</option>
          <option value="complained">Complained</option>
        </select>
        <input
          value={filters.recipient}
          onChange={(e) => setFilters({ ...filters, recipient: e.target.value })}
          placeholder="Search recipient email"
          className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50 placeholder:text-emerald-200/30"
        />
        <input
          value={filters.sender}
          onChange={(e) => setFilters({ ...filters, sender: e.target.value })}
          placeholder="Sender (from)"
          className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50 placeholder:text-emerald-200/30"
        />
        <input
          value={filters.subject}
          onChange={(e) => setFilters({ ...filters, subject: e.target.value })}
          placeholder="Subject contains"
          className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50 placeholder:text-emerald-200/30"
        />
        <select
          value={filters.since_hours}
          onChange={(e) => setFilters({ ...filters, since_hours: Number(e.target.value) })}
          className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50"
        >
          <option value={1}>Last hour</option>
          <option value={24}>24 hours</option>
          <option value={24 * 7}>7 days</option>
          <option value={24 * 30}>30 days</option>
        </select>
        <button
          onClick={load}
          className="rounded-md bg-emerald-500/20 px-3 py-2 text-sm font-semibold text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
        >
          Apply filters
        </button>
      </section>

      {error && (
        <div className="mb-4 rounded-lg border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-emerald-900/30 bg-black/40">
        <table className="min-w-full text-left text-xs">
          <thead className="text-emerald-200/50">
            <tr>
              <th className="px-3 py-2 font-medium">Time</th>
              <th className="px-3 py-2 font-medium">Template</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Recipient</th>
              <th className="px-3 py-2 font-medium">Message</th>
              <th className="px-3 py-2 font-medium">Error</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-900/20 text-emerald-100/90">
            {loading && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-emerald-200/50">
                  Loading…
                </td>
              </tr>
            )}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-emerald-200/40">
                  No auth email entries in this window.
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={row.id} className="hover:bg-emerald-500/5">
                <td className="whitespace-nowrap px-3 py-2 text-emerald-200/70">
                  {new Date(row.created_at).toLocaleString()}
                </td>
                <td className="px-3 py-2 font-mono text-[11px]">{row.template_name}</td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] ring-1 ring-inset ${STATUS_COLOR[row.status] ?? "bg-emerald-500/10 text-emerald-100/80 ring-emerald-400/20"}`}
                  >
                    {row.status}
                  </span>
                </td>
                <td className="px-3 py-2 font-mono text-[11px]">{redact(row.recipient_email)}</td>
                <td className="px-3 py-2 font-mono text-[10px] text-emerald-200/50">
                  {row.message_id ?? "—"}
                </td>
                <td className="max-w-xs px-3 py-2 text-rose-100/80">{row.error_message ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: number | string; hint?: string }) {
  return (
    <div className="rounded-xl border border-emerald-900/30 bg-black/40 p-4">
      <p className="text-[10px] uppercase tracking-[0.2em] text-emerald-200/40">{label}</p>
      <p className="mt-1 text-3xl font-bold text-emerald-50">{value}</p>
      {hint && <p className="mt-1 text-xs text-emerald-200/40">{hint}</p>}
    </div>
  );
}
