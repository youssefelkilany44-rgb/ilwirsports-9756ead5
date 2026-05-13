import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  QrCode,
  ShieldCheck,
  Users,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  CreditCard,
  ScanLine,
  Sparkles,
  Loader2,
  ShieldQuestion,
  Wifi,
  WifiOff,
} from "lucide-react";
import { motion } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { getHostSessionStats } from "@/lib/host-console.functions";
import { SessionAccessRequestsSection } from "@/components/sessions/SessionAccessRequestsSection";

export const Route = createFileRoute("/sessions/$sessionId/host")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Host Operations — ILWIR" }] }),
  component: HostConsolePage,
  errorComponent: HostConsoleError,
});

function HostConsoleError({ error }: { error: Error }) {
  const message =
    error?.message?.includes("Not the host")
      ? "Only the session host can open this dashboard."
      : error?.message?.includes("Session not found")
        ? "This session is no longer available."
        : "We couldn't load the host dashboard. Please try again.";
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <Link
          to="/sessions"
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="flex-1 truncate font-display text-base font-bold text-pearl">
          Host Operations
        </h1>
      </header>
      <main className="flex min-h-[60vh] items-center justify-center px-5 text-center">
        <div className="max-w-sm rounded-3xl border border-border bg-gradient-onyx p-6 shadow-elegant">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-destructive/15 text-destructive">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold text-pearl">
            Unavailable
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-mist">{message}</p>
          <Link
            to="/sessions"
            className="mt-5 inline-flex rounded-full bg-primary px-5 py-2 text-sm font-bold uppercase tracking-[0.18em] text-primary-foreground"
          >
            Back to sessions
          </Link>
        </div>
      </main>
    </div>
  );
}

function HostConsolePage() {
  const { sessionId } = Route.useParams();
  const qc = useQueryClient();
  const fetchStats = useServerFn(getHostSessionStats);

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["host-stats", sessionId],
    queryFn: () => fetchStats({ data: { session_id: sessionId } }),
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    const ch = supabase
      .channel(`host-console:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${sessionId}`,
        },
        () => qc.invalidateQueries({ queryKey: ["host-stats", sessionId] }),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "participant_payments",
          filter: `session_id=eq.${sessionId}`,
        },
        () => qc.invalidateQueries({ queryKey: ["host-stats", sessionId] }),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_qr_scan_attempts",
          filter: `session_id=eq.${sessionId}`,
        },
        () => qc.invalidateQueries({ queryKey: ["host-stats", sessionId] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [sessionId, qc]);

  const online = useOnline();

  if (isLoading || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-mist">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }
  if (isError) {
    throw new Error("Failed to load host stats");
  }

  const { session, counts, paymentFunnel, accessQueue, attendanceRate, recentScans } =
    data as Awaited<ReturnType<typeof getHostSessionStats>>;

  const fee = session.fee_cents ?? 0;
  const isPaid = fee > 0;
  const startAt = new Date(session.start_at);
  const isLive =
    Date.now() >= startAt.getTime() &&
    (!session.end_at || Date.now() <= new Date(session.end_at).getTime());

  return (
    <div className="min-h-screen bg-background pb-[calc(var(--bottom-nav-h)+2rem)]">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
        <Link
          to="/sessions/$sessionId"
          params={{ sessionId }}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
            Host Operations
          </p>
          <h1 className="truncate font-display text-base font-bold text-pearl">
            {session.title}
          </h1>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] ${
            online
              ? "bg-emerald-core/15 text-emerald-glow"
              : "bg-destructive/15 text-destructive"
          }`}
        >
          {online ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
          {online ? "Live" : "Offline"}
        </span>
      </header>

      <section className="px-5 pt-5">
        <div className="rounded-3xl border border-[var(--border-active-gold)] bg-gradient-onyx p-5 shadow-elegant">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
              {isLive ? "Session live" : "Pre-session"}
            </p>
            {isLive && (
              <motion.span
                aria-hidden
                className="h-2 w-2 rounded-full bg-emerald-glow"
                animate={{ opacity: [1, 0.3, 1] }}
                transition={{ duration: 1.4, repeat: Infinity }}
              />
            )}
          </div>
          <div className="mt-3 flex items-end gap-2">
            <p className="font-display text-4xl font-bold text-pearl">
              {counts.joined + counts.attended}
            </p>
            <p className="mb-1 text-sm text-mist">/ {session.capacity} spots</p>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-onyx">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-emerald-core to-gold"
              initial={false}
              animate={{
                width: `${Math.min(
                  100,
                  ((counts.joined + counts.attended) /
                    Math.max(1, session.capacity)) *
                    100,
                )}%`,
              }}
              transition={{ duration: 0.6, ease: "easeOut" }}
            />
          </div>
          {attendanceRate !== null && (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-core/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
              <Sparkles className="h-3 w-3" />
              Attendance rate {Math.round(attendanceRate * 100)}%
            </p>
          )}
        </div>
      </section>

      <section className="mt-4 grid grid-cols-2 gap-3 px-5 sm:grid-cols-4">
        <Stat label="Joined" value={counts.joined} icon={<Users className="h-4 w-4" />} tone="emerald" />
        <Stat label="Attended" value={counts.attended} icon={<CheckCircle2 className="h-4 w-4" />} tone="emerald" />
        <Stat label="Waitlist" value={counts.waitlist} icon={<Clock className="h-4 w-4" />} tone="gold" />
        <Stat
          label="No-show"
          value={counts.no_show}
          icon={<XCircle className="h-4 w-4" />}
          tone={counts.no_show > 0 ? "destructive" : "muted"}
        />
      </section>

      {isPaid && (
        <section className="mt-5 px-5">
          <h2 className="mb-3 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
            Payment funnel
          </h2>
          <div className="rounded-3xl border border-border bg-gradient-onyx p-4">
            <FunnelRow
              label="Pending review"
              value={paymentFunnel.pending}
              total={paymentFunnel.total}
              tone="gold"
              cta={
                paymentFunnel.pending > 0 ? (
                  <Link
                    to="/sessions/$sessionId/payments"
                    params={{ sessionId }}
                    className="rounded-full bg-gold/15 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-gold"
                  >
                    Review →
                  </Link>
                ) : null
              }
            />
            <FunnelRow label="Approved" value={paymentFunnel.approved} total={paymentFunnel.total} tone="emerald" />
            <FunnelRow label="Rejected" value={paymentFunnel.rejected} total={paymentFunnel.total} tone="destructive" />
            <FunnelRow label="Refunded" value={paymentFunnel.refunded} total={paymentFunnel.total} tone="muted" />
          </div>
        </section>
      )}

      <section className="mt-5 grid grid-cols-2 gap-3 px-5">
        <ActionCard
          to="/sessions/$sessionId/scan"
          params={{ sessionId }}
          icon={<ScanLine className="h-5 w-5" />}
          eyebrow="Attendance"
          title="Scan QR codes"
          tone="emerald"
        />
        {isPaid && (
          <ActionCard
            to="/sessions/$sessionId/payments"
            params={{ sessionId }}
            icon={<CreditCard className="h-5 w-5" />}
            eyebrow="Reviews"
            title="Approve payments"
            badge={paymentFunnel.pending > 0 ? paymentFunnel.pending : undefined}
            tone="gold"
          />
        )}
        <ActionCard
          to="/sessions/$sessionId/qr"
          params={{ sessionId }}
          icon={<QrCode className="h-5 w-5" />}
          eyebrow="Display"
          title="Show session QR"
          tone="emerald"
        />
        <ActionCard
          to="/sessions/$sessionId/chat"
          params={{ sessionId }}
          icon={<ShieldCheck className="h-5 w-5" />}
          eyebrow="Broadcast"
          title="Open chat"
          tone="emerald"
        />
      </section>

      {recentScans.length > 0 && (
        <section className="mt-6 px-5">
          <h2 className="mb-3 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
            Recent scans
          </h2>
          <ul className="space-y-1.5">
            {recentScans.map((s: typeof recentScans[number]) => (
              <li
                key={s.id}
                className="flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2"
              >
                <div
                  className={`grid h-8 w-8 place-items-center rounded-full ${
                    s.success
                      ? "bg-emerald-core/15 text-emerald-glow"
                      : "bg-destructive/15 text-destructive"
                  }`}
                >
                  {s.success ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : (
                    <XCircle className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-pearl">
                    {s.display_name}
                  </p>
                  <p className="text-[10px] uppercase tracking-[0.2em] text-mist">
                    {s.success ? "Confirmed" : (s.reason ?? "failed")}
                  </p>
                </div>
                <RelTime iso={s.created_at} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {accessQueue.pending > 0 && (
        <SessionAccessRequestsSection sessionId={sessionId} />
      )}
      {accessQueue.pending === 0 && accessQueue.total > 0 && (
        <section className="mt-6 px-5">
          <div className="flex items-center gap-2 rounded-2xl border border-dashed border-border bg-card/40 px-4 py-3 text-[12px] text-mist">
            <ShieldQuestion className="h-3.5 w-3.5 text-emerald-glow" />
            All access requests handled.
          </div>
        </section>
      )}

      <div className="mt-6 px-5 text-center text-[10px] uppercase tracking-[0.22em] text-mist">
        {isFetching ? "Refreshing…" : "Live · auto-refreshes every 20s"}
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  icon,
  tone,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  tone: "emerald" | "gold" | "destructive" | "muted";
}) {
  const toneClass = {
    emerald: "bg-emerald-core/15 text-emerald-glow",
    gold: "bg-gold/15 text-gold",
    destructive: "bg-destructive/15 text-destructive",
    muted: "bg-muted text-mist",
  }[tone];
  return (
    <div className="rounded-2xl border border-border bg-card p-3">
      <div className={`inline-flex h-7 w-7 items-center justify-center rounded-full ${toneClass}`}>
        {icon}
      </div>
      <p className="mt-2 font-display text-2xl font-bold text-pearl tabular-nums">
        {value}
      </p>
      <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
        {label}
      </p>
    </div>
  );
}

function FunnelRow({
  label,
  value,
  total,
  tone,
  cta,
}: {
  label: string;
  value: number;
  total: number;
  tone: "emerald" | "gold" | "destructive" | "muted";
  cta?: React.ReactNode;
}) {
  const pct = total > 0 ? value / total : 0;
  const barClass = {
    emerald: "bg-emerald-glow",
    gold: "bg-gold",
    destructive: "bg-destructive",
    muted: "bg-mist/40",
  }[tone];
  return (
    <div className="py-2 first:pt-0 last:pb-0">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-semibold text-pearl">{label}</span>
        <span className="flex items-center gap-2">
          <span className="tabular-nums text-mist">{value}</span>
          {cta}
        </span>
      </div>
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-onyx">
        <motion.div
          className={`h-full rounded-full ${barClass}`}
          initial={false}
          animate={{ width: `${pct * 100}%` }}
          transition={{ duration: 0.4 }}
        />
      </div>
    </div>
  );
}

function ActionCard({
  to,
  params,
  icon,
  eyebrow,
  title,
  badge,
  tone,
}: {
  to: any;
  params: any;
  icon: React.ReactNode;
  eyebrow: string;
  title: string;
  badge?: number;
  tone: "emerald" | "gold";
}) {
  const toneClass =
    tone === "emerald"
      ? "bg-emerald-core/15 text-emerald-glow"
      : "bg-gold/15 text-gold";
  const eyebrowTone =
    tone === "emerald" ? "text-emerald-glow" : "text-gold";
  return (
    <Link
      to={to}
      params={params}
      className="relative rounded-2xl border border-border bg-gradient-onyx p-4 transition active:scale-[0.98] hover:border-emerald-core/60"
    >
      <div className={`inline-flex h-10 w-10 items-center justify-center rounded-full ${toneClass}`}>
        {icon}
      </div>
      {badge !== undefined && badge > 0 && (
        <span className="absolute right-3 top-3 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1.5 text-[10px] font-bold text-onyx">
          {badge}
        </span>
      )}
      <p className={`mt-3 text-[10px] font-bold uppercase tracking-[0.22em] ${eyebrowTone}`}>
        {eyebrow}
      </p>
      <p className="mt-0.5 font-display text-sm font-bold text-pearl">{title}</p>
    </Link>
  );
}

function RelTime({ iso }: { iso: string }) {
  const label = useMemo(() => formatRelative(iso), [iso]);
  return (
    <span className="shrink-0 text-[10px] uppercase tracking-[0.2em] text-mist">
      {label}
    </span>
  );
}

function formatRelative(iso: string) {
  const t = new Date(iso).getTime();
  const diff = Date.now() - t;
  const m = Math.round(diff / 60000);
  if (m < 1) return "now";
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  return `${d}d`;
}

function useOnline() {
  const initial =
    typeof navigator !== "undefined" ? navigator.onLine : true;
  const [online, setOnline] = useState(initial);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [setOnline]);
  return online;
}
