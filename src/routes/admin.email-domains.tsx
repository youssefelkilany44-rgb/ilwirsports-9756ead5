import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  getAuthDomainHealth,
  getAuthEmailStats,
  getMailDomainStats,
} from "@/lib/email/dual-domain-health.functions";

export const Route = createFileRoute("/admin/email-domains")({
  head: () => ({
    meta: [
      { title: "Email Domains · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: EmailDomainsPage,
});

function pct(n: number) {
  return `${(n * 100).toFixed(1)}%`;
}

function StatusBadge({ status }: { status?: string }) {
  const tone =
    status === "verified"
      ? "bg-emerald-500/15 text-emerald-300 ring-emerald-400/30"
      : status === "pending" || status === "not_started"
        ? "bg-amber-500/15 text-amber-200 ring-amber-400/30"
        : status === "failed" || status === "temporary_failure"
          ? "bg-rose-500/15 text-rose-200 ring-rose-400/30"
          : "bg-slate-500/15 text-slate-300 ring-slate-400/30";
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs ring-1 ${tone}`}>
      {status ?? "unknown"}
    </span>
  );
}

function EmailDomainsPage() {
  const [windowHours, setWindowHours] = useState(168);
  const authDomain = useServerFn(getAuthDomainHealth);
  const authStats = useServerFn(getAuthEmailStats);
  const mailStats = useServerFn(getMailDomainStats);

  const authDomainQ = useQuery({
    queryKey: ["auth-domain-health"],
    queryFn: () => authDomain(),
  });
  const authStatsQ = useQuery({
    queryKey: ["auth-email-stats", windowHours],
    queryFn: () => authStats({ data: { windowHours } }),
  });
  const mailStatsQ = useQuery({
    queryKey: ["mail-domain-stats", windowHours],
    queryFn: () => mailStats({ data: { windowHours } }),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 text-slate-100">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Email Health — Dual Domain</h1>
          <p className="text-sm text-slate-400">
            Auth mail on <code className="text-slate-300">auth.ilwirsports.app</code> via Resend &middot;
            App mail on <code className="text-slate-300">mail.ilwirsports.app</code> via Lovable Emails.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-slate-400">Window</span>
          <select
            value={windowHours}
            onChange={(e) => setWindowHours(Number(e.target.value))}
            className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-sm"
          >
            <option value={24}>Last 24h</option>
            <option value={72}>Last 3 days</option>
            <option value={168}>Last 7 days</option>
            <option value={720}>Last 30 days</option>
          </select>
        </label>
      </header>

      {/* AUTH DOMAIN PANEL */}
      <section className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">auth.ilwirsports.app</h2>
            <p className="text-xs text-slate-500">
              Resend SMTP → Supabase Auth. Signup, OTP, password reset, recovery,
              email change, security notifications.
            </p>
          </div>
          <StatusBadge status={authDomainQ.data?.status} />
        </div>

        {!authDomainQ.data?.configured && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
            <strong>RESEND_API_KEY not configured.</strong> Add it in Project
            Settings → Secrets so this dashboard can show live verification
            status and delivery stats.
          </div>
        )}

        {authDomainQ.data?.error && (
          <div className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-100">
            {authDomainQ.data.error}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="Sent" value={authStatsQ.data?.total ?? 0} />
          <Stat label="Delivered" value={authStatsQ.data?.delivered ?? 0} />
          <Stat label="Bounced" value={authStatsQ.data?.bounced ?? 0} />
          <Stat label="Complaints" value={authStatsQ.data?.complained ?? 0} />
          <Stat
            label="Delivery rate"
            value={authStatsQ.data ? pct(authStatsQ.data.deliveryRate) : "—"}
          />
        </div>

        {authDomainQ.data?.records && authDomainQ.data.records.length > 0 && (
          <details className="mt-4 rounded-lg border border-slate-800 bg-slate-900/50">
            <summary className="cursor-pointer px-3 py-2 text-sm text-slate-300">
              DNS records ({authDomainQ.data.records.length})
            </summary>
            <div className="overflow-x-auto p-3 text-xs">
              <table className="min-w-full">
                <thead className="text-slate-400">
                  <tr>
                    <th className="px-2 py-1 text-left">Type</th>
                    <th className="px-2 py-1 text-left">Name</th>
                    <th className="px-2 py-1 text-left">Value</th>
                    <th className="px-2 py-1 text-left">Status</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {authDomainQ.data.records.map((r, i) => (
                    <tr key={i} className="border-t border-slate-800">
                      <td className="px-2 py-1">{r.type}</td>
                      <td className="px-2 py-1">{r.name}</td>
                      <td className="px-2 py-1 break-all">{r.value}</td>
                      <td className="px-2 py-1">
                        <StatusBadge status={r.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </section>

      {/* MAIL DOMAIN PANEL */}
      <section className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">mail.ilwirsports.app</h2>
            <p className="text-xs text-slate-500">
              Lovable Emails. Sessions, invites, MVP, orders, payments, weekly
              summaries, announcements.
            </p>
          </div>
          <StatusBadge
            status={mailStatsQ.isError ? "failed" : mailStatsQ.data ? "verified" : "pending"}
          />
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="Total (uniq)" value={mailStatsQ.data?.total ?? 0} />
          <Stat label="Sent" value={mailStatsQ.data?.sent ?? 0} />
          <Stat label="Failed" value={mailStatsQ.data?.failed ?? 0} />
          <Stat label="Suppressed" value={mailStatsQ.data?.suppressed ?? 0} />
          <Stat
            label="Delivery rate"
            value={mailStatsQ.data ? pct(mailStatsQ.data.deliveryRate) : "—"}
          />
          <Stat label="Bounced" value={mailStatsQ.data?.bounced ?? 0} />
          <Stat label="Complaints" value={mailStatsQ.data?.complained ?? 0} />
          <Stat label="Pending in queue" value={mailStatsQ.data?.pending ?? 0} />
          <Stat label="Suppression list" value={mailStatsQ.data?.suppressionCount ?? 0} />
          <Stat
            label="Bounce rate"
            value={mailStatsQ.data ? pct(mailStatsQ.data.bounceRate) : "—"}
          />
        </div>

        {mailStatsQ.data?.total === 0 && (
          <p className="mt-3 text-xs text-slate-500">
            No emails in this window yet. Domain may still be verifying — check
            <a className="text-sky-400 hover:underline" href="/admin/email-health">
              {" "}Cloud → Emails
            </a>{" "}
            for DNS status.
          </p>
        )}
      </section>

      <footer className="text-xs text-slate-500">
        Provider isolation is enforced in code via{" "}
        <code className="text-slate-300">src/lib/email/router.ts</code> — auth
        templates can never be sent through the Lovable transactional
        dispatcher, and vice versa. Violations throw{" "}
        <code className="text-slate-300">EmailRoutingError</code>.
      </footer>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}
