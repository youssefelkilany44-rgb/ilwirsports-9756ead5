import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { getMailDomainStats } from "@/lib/email/dual-domain-health.functions";
import { MAIL_DOMAIN } from "@/lib/email/router";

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

function SendActivityBadge({ state }: { state: "available" | "none" | "error" | "loading" }) {
  const tone =
    state === "available"
      ? "bg-emerald-500/15 text-emerald-300 ring-emerald-400/30"
      : state === "none"
        ? "bg-slate-500/15 text-slate-300 ring-slate-400/30"
        : state === "error"
          ? "bg-rose-500/15 text-rose-200 ring-rose-400/30"
          : "bg-amber-500/15 text-amber-200 ring-amber-400/30";
  const label =
    state === "available"
      ? "Send activity: available"
      : state === "none"
        ? "Send activity: none"
        : state === "error"
          ? "Send activity: query error"
          : "Send activity: loading";
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs ring-1 ${tone}`}
      title="Reflects whether send-log queries returned data. For real SPF/DKIM/DMARC status, check Cloud → Emails."
    >
      {label}
    </span>
  );
}

function EmailDomainsPage() {
  const [windowHours, setWindowHours] = useState(168);
  const mailStats = useServerFn(getMailDomainStats);

  const mailStatsQ = useQuery({
    queryKey: ["mail-domain-stats", windowHours],
    queryFn: () => mailStats({ data: { windowHours } }),
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 text-slate-100">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Email Health</h1>
          <p className="text-sm text-slate-400">
            All email (auth + app) on <code className="text-slate-300">{MAIL_DOMAIN}</code>{" "}
            via Lovable Emails.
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

      <section className="rounded-2xl border border-slate-800 bg-slate-950/60 p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">{MAIL_DOMAIN}</h2>
            <p className="text-xs text-slate-500">
              Single verified sender for signup, OTP, password reset, magic links, invites,
              sessions, orders, payments, summaries, and announcements.
            </p>
          </div>
          <SendActivityBadge
            state={
              mailStatsQ.isLoading
                ? "loading"
                : mailStatsQ.isError
                  ? "error"
                  : (mailStatsQ.data?.total ?? 0) > 0
                    ? "available"
                    : "none"
            }
          />
        </div>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label="Total (uniq)" value={mailStatsQ.data?.total ?? 0} />
          <Stat label="Auth emails" value={mailStatsQ.data?.authTotal ?? 0} />
          <Stat label="App emails" value={mailStatsQ.data?.appTotal ?? 0} />
          <Stat label="Sent" value={mailStatsQ.data?.sent ?? 0} />
          <Stat label="Failed" value={mailStatsQ.data?.failed ?? 0} />
          <Stat label="Suppressed" value={mailStatsQ.data?.suppressed ?? 0} />
          <Stat label="Bounced" value={mailStatsQ.data?.bounced ?? 0} />
          <Stat label="Complaints" value={mailStatsQ.data?.complained ?? 0} />
          <Stat label="Pending in queue" value={mailStatsQ.data?.pending ?? 0} />
          <Stat label="Suppression list" value={mailStatsQ.data?.suppressionCount ?? 0} />
          <Stat
            label="Delivery rate"
            value={mailStatsQ.data ? pct(mailStatsQ.data.deliveryRate) : "—"}
          />
          <Stat
            label="Bounce rate"
            value={mailStatsQ.data ? pct(mailStatsQ.data.bounceRate) : "—"}
          />
        </div>

        {mailStatsQ.data?.total === 0 && (
          <p className="mt-3 text-xs text-slate-500">
            No emails in this window yet. Domain may still be verifying — check
            <a className="text-sky-400 hover:underline" href="/admin/email-health">
              {" "}
              Cloud → Emails
            </a>{" "}
            for SPF, DKIM, and DMARC status.
          </p>
        )}
      </section>

      <footer className="text-xs text-slate-500">
        Single-domain policy is enforced in code via{" "}
        <code className="text-slate-300">src/lib/email/router.ts</code>. Any attempt to send from a
        different sender domain or provider throws{" "}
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
