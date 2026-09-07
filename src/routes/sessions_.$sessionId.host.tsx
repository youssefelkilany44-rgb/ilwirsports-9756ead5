import { createFileRoute, redirect, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { openWhatsAppShare } from "@/lib/external-open";
import {
  ArrowLeft,
  Users,
  CheckCircle2,
  Clock,
  XCircle,
  Coins,
  Plus,
  Loader2,
  BarChart3,
  Vote,
  Crown,
  Lock,
  Download,
  ScanLine,
  History,
  X,
  Send,
  MapPin,
  MoreVertical,
  MessageSquare,
  UserX,
  UserMinus,
  Banknote,
  User as UserIcon,
} from "lucide-react";
import { VenueMeta } from "@/components/sessions/VenueMeta";
import { classifyVenueBadge } from "@/lib/venues-utils";
import { trackVenueTrustLineClick } from "@/lib/venue-badge-analytics";

import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { requireAuthClient, getClientUserId } from "@/lib/require-auth-client";
import {
  closePoll,
  createSessionPoll,
  exportPollSummary,
  getHostDashboard,
  voteSessionPoll,
  exportAttendanceCsv,
  reconcileAttendance,
  getAttendanceAuditLog,
  markNoShow,
  markParticipantAttended,
  markParticipantNoShow,
  issueManualRefund,
  removeParticipant,
} from "@/lib/host-ops.functions";
import { HostMvpPicker } from "@/components/sessions/HostMvpPicker";
import { AutoBalanceCard } from "@/components/sessions/host/AutoBalanceCard";
import { CitySignalCard } from "@/components/sessions/host/CitySignalCard";
import { NotifyParticipantsSheet } from "@/components/sessions/NotifyParticipantsSheet";
import { EmailParticipantsSheet } from "@/components/sessions/EmailParticipantsSheet";
import { BackButton } from "@/components/navigation/BackButton";
import FixturesBody from "@/components/sessions/host/FixturesBody";
import { ArenaLauncher } from "@/components/sessions/host/ArenaLauncher";
// HostSurfaceGuideSlot removed — the large "Host Console" block was too heavy.
// Replaced with a single one-line hint under the active tab (see TAB_HINTS below).
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { VerifiedTick, getVerifiedVariant } from "@/components/identity/VerifiedTick";
import { PremiumSheet } from "@/components/ui/ilwir/PremiumSheet";

// Friendly, one-line-per-tab hint copy. Rendered under the tab row in place
// of the removed HostSurfaceGuideSlot block.
const TAB_HINTS: Record<
  "overview" | "people" | "fixtures" | "arena" | "mvp" | "xp" | "polls",
  string
> = {
  overview: "Your session at a glance — roster, attendance, and quick actions.",
  people: "Manage who's in — message, mark attendance, or remove players.",
  fixtures: "Draw teams and plan the match-ups for this session.",
  arena: "Open the live timer + scoreboard when kickoff is close.",
  mvp: "Pick the standout player once the session wraps.",
  xp: "See the XP awarded to players for this session.",
  polls: "Ask the squad quick questions — kickoff time, team choice, anything.",
};

export const Route = createFileRoute("/sessions_/$sessionId/host")({
  beforeLoad: async ({ params }) => {
    await requireAuthClient();
    const uid = getClientUserId();
    if (!uid) throw redirect({ to: "/login" });
    const { data: session, error } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", params.sessionId)
      .single();
    if (error || !session) {
      return { hostAccessError: "This session could not be found or is no longer available." };
    }
    if (session.host_id !== uid) {
      return { hostAccessError: "Only the session host can open Host Operations." };
    }
    return { hostAccessError: null };
  },
  head: () => ({ meta: [{ title: "Host Dashboard — ILWIR" }] }),
  component: HostDashboard,
});

function getHostDashboardErrorMessage(error: unknown) {
  if (error instanceof Response) {
    if (error.status === 401) return "Please sign in again to open Host Operations.";
    if (error.status === 403) return "Only the session host can open Host Operations.";
    return "Host Operations is unavailable right now. Please try again.";
  }
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (!message || message === "[object Response]") {
    return "Host Operations is unavailable right now. Please try again.";
  }
  if (message.toLowerCase().includes("not the host")) {
    return "Only the session host can open Host Operations.";
  }
  if (message.toLowerCase().includes("session not found")) {
    return "This session could not be found or is no longer available.";
  }
  return message;
}

function HostDashboard() {
  const { sessionId } = Route.useParams();
  const routeContext = Route.useRouteContext() as { hostAccessError?: string | null };
  const hostAccessError = routeContext.hostAccessError ?? null;
  const fn = useServerFn(getHostDashboard);
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["host-dashboard", sessionId],
    queryFn: () => fn({ data: { session_id: sessionId } }),
    refetchInterval: 30_000,
    retry: false,
    enabled: !hostAccessError,
  });

  const [tab, setTab] = useState<
    "overview" | "people" | "fixtures" | "arena" | "mvp" | "xp" | "polls"
  >("overview");
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);

  // Realtime: refresh dashboard the moment a scan, payment, or audit lands.
  useEffect(() => {
    if (hostAccessError) return;
    const invalidate = () => {
      queryClient.invalidateQueries({
        queryKey: ["host-dashboard", sessionId],
      });
    };
    const channel = supabase
      .channel(`host-dash:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${sessionId}`,
        },
        invalidate,
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "xp_events",
          filter: `ref_id=eq.${sessionId}`,
        },
        invalidate,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "participant_payments",
          filter: `session_id=eq.${sessionId}`,
        },
        invalidate,
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "attendance_audit_log",
          filter: `session_id=eq.${sessionId}`,
        },
        invalidate,
      );
    safeSubscribe(channel);
    return () => {
      safeRemoveChannel(channel);
    };
  }, [sessionId, hostAccessError, queryClient]);

  useEffect(() => {
    if (!error) return;
    toast.error(getHostDashboardErrorMessage(error));
  }, [error]);

  if (hostAccessError || error) {
    return (
      <ErrorShell
        sessionId={sessionId}
        message={hostAccessError ?? getHostDashboardErrorMessage(error)}
      />
    );
  }

  return (
    <>
      {/* Big "Host Console" guide block removed — replaced with per-tab one-liner hints (see TAB_HINTS). */}
      <div className="min-h-screen bg-background pb-[calc(env(safe-area-inset-bottom)+6rem)]">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
          <BackButton fallbackTo={`/sessions/${sessionId}`} />
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">Host Ops</p>
            <h1 className="truncate font-display text-base font-bold text-pearl">
              {data?.session?.title ?? "Session"}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => setNotifyOpen(true)}
            aria-label="Notify participants"
            className="flex items-center gap-1.5 rounded-full border border-[var(--border-active-emerald)] bg-gradient-onyx px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow"
          >
            <Send className="h-3.5 w-3.5" />
            Notify
          </button>
          <Link
            to="/sessions/$sessionId/scan"
            params={{ sessionId }}
            aria-label="Open attendance scanner"
            className="flex items-center gap-1.5 rounded-full border border-[var(--border-active-gold)] bg-gradient-onyx px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-gold shadow-emerald-soft"
          >
            <ScanLine className="h-3.5 w-3.5" />
            Scan
          </Link>
        </header>

        <HostVenueStrip sessionId={sessionId} />

        <div className="flex gap-1 overflow-x-auto px-5 pt-3">
          {(
            [
              ["overview", "Overview"],
              ["people", "Participants"],
              ["fixtures", "Fixtures"],
              ["arena", "Arena"],
              ["mvp", "MVP"],
              ["xp", "XP Feed"],
              ["polls", "Polls"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] transition ${
                tab === k
                  ? "bg-gradient-emerald text-onyx shadow-emerald-soft"
                  : "border border-border bg-card text-mist"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Per-tab one-liner — friendly, muted, no big card. Replaces the old
          Host Console guide block. */}
        <p className="px-5 pt-2 text-[12px] leading-snug text-mist">{TAB_HINTS[tab]}</p>

        {isLoading && (
          <div className="grid place-items-center py-16 text-mist">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        )}

        {data && (
          <div className="px-5 pt-5">
            {tab === "overview" && <Overview data={data} sessionId={sessionId} />}
            {tab === "people" && <People data={data} />}
            {tab === "fixtures" && <FixturesBody sessionId={sessionId} />}
            {tab === "arena" && <ArenaLauncher sessionId={sessionId} />}
            {tab === "mvp" && (
              <HostMvpPicker
                sessionId={sessionId}
                sessionStatus={data.session?.status}
                sessionStartAt={data.session?.start_at}
              />
            )}
            {tab === "xp" && <XpFeed feed={data.xpFeed} />}
            {tab === "polls" && <Polls sessionId={sessionId} polls={data.polls} />}
          </div>
        )}

        <NotifyParticipantsSheet
          open={notifyOpen}
          onClose={() => setNotifyOpen(false)}
          sessionId={sessionId}
          sessionTitle={data?.session?.title ?? "Session"}
        />
        <EmailParticipantsSheet
          open={emailOpen}
          onClose={() => setEmailOpen(false)}
          sessionId={sessionId}
          sessionTitle={data?.session?.title ?? "Session"}
        />
        <button
          type="button"
          onClick={() => setEmailOpen(true)}
          className="fixed bottom-[calc(env(safe-area-inset-bottom)+6rem)] right-4 z-40 inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-card/90 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-emerald-200 shadow-[0_10px_30px_-10px_rgba(16,185,129,0.5)]"
          aria-label="Email participants"
        >
          <Send className="h-3.5 w-3.5" />
          Email
        </button>
      </div>
    </>
  );
}

function ErrorShell({ sessionId, message }: { sessionId: string; message: string }) {
  return (
    <div className="min-h-screen bg-background px-5 pt-20 text-center">
      <h1 className="font-display text-lg font-bold text-pearl">Host access only</h1>
      <p className="mt-2 text-sm text-mist">{message}</p>
      <Link
        to="/sessions/$sessionId"
        params={{ sessionId }}
        className="mt-5 inline-block rounded-full border border-border bg-card px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-mist"
      >
        Back to session
      </Link>
    </div>
  );
}

function Overview({ data, sessionId }: { data: any; sessionId: string }) {
  const exportCsv = useServerFn(exportAttendanceCsv);
  const reconcile = useServerFn(reconcileAttendance);
  const queryClient = useQueryClient();
  const [reconcileOpen, setReconcileOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [note, setNote] = useState("");
  const [reconciling, setReconciling] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);

  const cards = [
    { label: "Joined", value: data.grouped.joined.length, icon: Users, tone: "emerald" },
    { label: "Attended", value: data.grouped.attended.length, icon: CheckCircle2, tone: "gold" },
    { label: "Waitlist", value: data.grouped.waitlist.length, icon: Clock, tone: "neutral" },
    {
      label: "Left / Removed",
      value: data.grouped.cancelled.length,
      icon: XCircle,
      tone: "neutral",
    },
  ];

  async function handleExport() {
    if (downloading) return;
    setDownloading(true);
    try {
      const r: any = await exportCsv({ data: { session_id: sessionId } });
      const blob = new Blob([r.csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = r.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Attendance CSV downloaded");
    } catch (e: any) {
      toast.error(e?.message ?? "Export failed");
    } finally {
      setDownloading(false);
    }
  }

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleReconcile() {
    if (selected.size === 0) {
      toast.error("Select at least one participant.");
      return;
    }
    setReconciling(true);
    try {
      const ids = Array.from(selected);
      const r: any = await reconcile({
        data: {
          session_id: sessionId,
          participant_ids: ids,
          note: note.trim() || undefined,
        },
      });
      const updated = r.updated?.length ?? 0;
      const skipped = r.skipped?.length ?? 0;
      toast.success(`Marked ${updated} attended${skipped ? ` · ${skipped} skipped` : ""}`);
      setSelected(new Set());
      setNote("");
      setReconcileOpen(false);
      queryClient.invalidateQueries({
        queryKey: ["host-dashboard", sessionId],
      });
    } catch (e: any) {
      toast.error(e?.message ?? "Reconcile failed");
    } finally {
      setReconciling(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Position-based squad balancing — football/futsal pickup sessions only.
        The host dashboard query hydrates session.sports(name) for this gate. */}
      {((): boolean => {
        const sportName = String(
          (data.session as any)?.sports?.name ?? (data.session as any)?.sports ?? "",
        ).toLowerCase();
        return sportName.includes("futsal") || sportName.includes("football");
      })() && <AutoBalanceCard sessionId={sessionId} />}

      {/* City Signal — who the automatic Plus broadcast reached, and a
        dedupe-safe retry. Read-only until the host taps retry. */}
      <CitySignalCard sessionId={sessionId} />

      <div className="grid grid-cols-2 gap-2">
        {cards.map((c) => (
          <div
            key={c.label}
            className={`rounded-2xl border bg-card p-4 ${
              c.tone === "emerald"
                ? "border-emerald-core/40"
                : c.tone === "gold"
                  ? "border-[var(--border-active-gold)]"
                  : "border-border"
            }`}
          >
            <c.icon
              className={`h-4 w-4 ${
                c.tone === "emerald"
                  ? "text-emerald-glow"
                  : c.tone === "gold"
                    ? "text-gold"
                    : "text-mist"
              }`}
            />
            <p className="mt-2 font-display text-2xl font-bold text-pearl">{c.value}</p>
            <p className="text-[10px] uppercase tracking-[0.22em] text-mist">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-emerald-core/40 bg-card p-4">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
            Attendance rate
          </p>
          <p className="font-display text-xl font-bold text-pearl">{data.attendanceRate ?? 0}%</p>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/40">
          <div
            className="h-full bg-gradient-emerald transition-all"
            style={{ width: `${Math.min(100, data.attendanceRate ?? 0)}%` }}
          />
        </div>
        <p className="mt-2 text-[11px] text-mist">
          {data.grouped.attended.length} checked in from{" "}
          {data.grouped.attended.length + data.grouped.joined.length} active roster
          {data.grouped.joined.length > 0 && <> · {data.grouped.joined.length} not checked in</>}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            onClick={handleExport}
            disabled={downloading}
            className="flex items-center gap-1.5 rounded-full border border-border bg-black/30 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-mist disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {downloading ? "Preparing…" : "Export CSV"}
          </button>
          <button
            onClick={() => setReconcileOpen((v) => !v)}
            aria-pressed={reconcileOpen}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] ${
              reconcileOpen
                ? "border-emerald-glow bg-emerald-core/15 text-emerald-glow"
                : "border-border bg-black/30 text-mist"
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Reconcile
          </button>
          <button
            onClick={() => setAuditOpen(true)}
            className="flex items-center gap-1.5 rounded-full border border-border bg-black/30 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-mist"
          >
            <History className="h-3.5 w-3.5" />
            Audit log
          </button>
        </div>
      </div>

      <AuditLogDrawer sessionId={sessionId} open={auditOpen} onClose={() => setAuditOpen(false)} />

      <AnimatePresence initial={false}>
        {reconcileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden rounded-2xl border border-emerald-core/40 bg-card"
          >
            <div className="p-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
                Reconcile attendance
              </p>
              <p className="mt-1 text-[11px] text-mist">
                Select joined participants who showed up but weren't scanned. Marking them attended
                writes an audit log entry.
              </p>
              {data.grouped.joined.length === 0 ? (
                <p className="mt-3 text-[12px] text-mist">No outstanding joined participants.</p>
              ) : (
                <ul className="mt-3 max-h-64 space-y-1.5 overflow-y-auto pr-1">
                  {data.grouped.joined.map((p: any) => {
                    const isOn = selected.has(p.id);
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => toggle(p.id)}
                          aria-pressed={isOn}
                          className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition ${
                            isOn
                              ? "border-emerald-glow bg-emerald-core/15"
                              : "border-border bg-black/30"
                          }`}
                        >
                          <span
                            className={`grid h-5 w-5 place-items-center rounded-md border ${
                              isOn
                                ? "border-emerald-glow bg-emerald-glow text-onyx"
                                : "border-border"
                            }`}
                          >
                            {isOn && <CheckCircle2 className="h-3 w-3" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-display text-sm font-bold text-pearl">
                              {p.profiles?.display_name ?? p.profiles?.username ?? "Player"}
                            </span>
                            <span className="text-[10px] uppercase tracking-[0.18em] text-mist">
                              joined{" "}
                              {new Date(p.joined_at).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                                hour12: true,
                              })}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={280}
                placeholder="Audit note (optional, e.g. 'arrived late, host confirmed')"
                className="mt-3 w-full rounded-xl border border-border bg-black/40 px-3 py-2 text-[12px] text-pearl placeholder:text-mist focus:border-emerald-glow focus:outline-none"
              />
              <div className="mt-3 flex items-center justify-between">
                <p className="text-[10px] uppercase tracking-[0.22em] text-mist">
                  {selected.size} selected
                </p>
                <button
                  onClick={handleReconcile}
                  disabled={reconciling || selected.size === 0}
                  className="rounded-full bg-gradient-emerald px-4 py-2 text-[10px] font-bold uppercase tracking-[0.22em] text-onyx disabled:opacity-50"
                >
                  {reconciling ? "Saving…" : "Mark attended"}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center justify-between">
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
            Recent scans
          </p>
          <Link
            to="/sessions/$sessionId/scan"
            params={{ sessionId: data.session.id }}
            className="text-[10px] font-bold uppercase tracking-[0.22em] text-gold"
          >
            Open scanner
          </Link>
        </div>
        {!data.recentScans || data.recentScans.length === 0 ? (
          <p className="mt-3 text-[12px] text-mist">
            No scans yet. Open the scanner to welcome the squad.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {data.recentScans.slice(0, 5).map((s: any) => (
              <li
                key={s.id}
                className="flex items-center gap-3 rounded-xl border border-emerald-core/30 bg-black/30 p-2"
              >
                <div className="grid h-8 w-8 place-items-center rounded-full bg-emerald-core/20 text-emerald-glow">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-display text-sm font-bold text-pearl">
                    {s.profile?.display_name ?? s.profile?.username ?? "Player"}
                  </p>
                  <p className="text-[10px] uppercase tracking-[0.18em] text-mist">
                    {new Date(s.created_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: true,
                    })}
                  </p>
                </div>
                <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                  Valid
                </span>
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
                  +120 XP
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="rounded-2xl border border-[var(--border-active-gold)] bg-gradient-onyx p-4">
        <div className="flex items-center gap-2">
          <Coins className="h-4 w-4 text-gold" />
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">Payments</p>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          <Mini label="Pending" value={data.paymentSummary.pending} />
          <Mini label="Approved" value={data.paymentSummary.approved} />
          <Mini label="Rejected" value={data.paymentSummary.rejected} />
        </div>
        <p className="mt-3 text-center text-[12px] text-mist">
          Approved total:{" "}
          <span className="font-display font-bold text-pearl">
            {(data.paymentSummary.totalCents / 100).toFixed(2)} {data.session.currency ?? "MYR"}
          </span>
        </p>
      </div>
    </div>
  );
}

function AuditLogDrawer({
  sessionId,
  open,
  onClose,
}: {
  sessionId: string;
  open: boolean;
  onClose: () => void;
}) {
  const fn = useServerFn(getAttendanceAuditLog);
  const queryClient = useQueryClient();
  const [pulseId, setPulseId] = useState<string | null>(null);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["host-audit-log", sessionId],
    queryFn: () => fn({ data: { session_id: sessionId, limit: 50 } }),
    enabled: open,
  });

  // Realtime: refetch the audit list (with names) whenever a new entry lands.
  useEffect(() => {
    if (!open) return;
    const channel = supabase.channel(`host-audit:${sessionId}`).on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "attendance_audit_log",
        filter: `session_id=eq.${sessionId}`,
      },
      (payload) => {
        const newId = (payload.new as any)?.id ?? null;
        setPulseId(newId);
        refetch();
        window.setTimeout(() => setPulseId(null), 1800);
      },
    );
    safeSubscribe(channel);
    return () => {
      safeRemoveChannel(channel);
    };
  }, [open, sessionId, refetch]);

  const entries: any[] = (data as any)?.entries ?? [];

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
          />
          <motion.aside
            role="dialog"
            aria-label="Attendance audit log"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", duration: 0.25 }}
            className="fixed inset-y-0 right-0 z-[var(--z-dialog,110)] flex w-full max-w-md flex-col border-l border-emerald-core/30 bg-background pt-[env(safe-area-inset-top)]"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
                  Live · Audit log
                </p>
                <h2 className="font-display text-base font-bold text-pearl">
                  Reconciliation activity
                </h2>
              </div>
              <button
                onClick={() => {
                  onClose();
                  queryClient.invalidateQueries({
                    queryKey: ["host-audit-log", sessionId],
                  });
                }}
                aria-label="Close audit log"
                className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
              {isLoading ? (
                <div className="grid place-items-center py-10 text-mist">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : entries.length === 0 ? (
                <p className="py-10 text-center text-[12px] text-mist">
                  No audit entries yet. Manual check-ins will stream here in real time.
                </p>
              ) : (
                <ul className="space-y-2">
                  <AnimatePresence initial={false}>
                    {entries.map((e) => {
                      const isNew = pulseId === e.id;
                      return (
                        <motion.li
                          key={e.id}
                          layout
                          initial={{ opacity: 0, y: -8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 8 }}
                          className={`rounded-2xl border bg-card p-3 transition ${
                            isNew ? "border-emerald-glow shadow-emerald-soft" : "border-border"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                              {labelForAction(e.action)}
                            </span>
                            <span className="text-[10px] uppercase tracking-[0.18em] text-mist">
                              {new Date(e.created_at).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                                hour12: true,
                              })}
                            </span>
                          </div>
                          <p className="mt-2 font-display text-sm font-bold text-pearl">
                            {e.participant_name}
                          </p>
                          <p className="text-[11px] text-mist">
                            {e.previous_status ?? "—"} <span className="text-emerald-glow">→</span>{" "}
                            {e.new_status ?? "—"} · by {e.actor_name}
                          </p>
                          {e.note && (
                            <p className="mt-2 rounded-lg border border-border bg-black/30 px-2 py-1.5 text-[11px] italic text-mist">
                              "{e.note}"
                            </p>
                          )}
                        </motion.li>
                      );
                    })}
                  </AnimatePresence>
                </ul>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function labelForAction(action: string) {
  switch (action) {
    case "manual_check_in":
      return "Manual check-in";
    case "undo_check_in":
      return "Undo check-in";
    default:
      return action.replace(/_/g, " ");
  }
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-black/30 py-2">
      <p className="font-display text-lg font-bold text-pearl">{value}</p>
      <p className="text-[9px] uppercase tracking-[0.22em] text-mist">{label}</p>
    </div>
  );
}

type RosterFilter = "all" | "approved" | "pending_receipt" | "attended";

const FILTER_LABEL: Record<RosterFilter, string> = {
  all: "All",
  approved: "Approved payments",
  pending_receipt: "Pending receipts",
  attended: "Attended",
};

function People({ data }: { data: any }) {
  const allGroups: [string, any[]][] = [
    ["Joined", data.grouped.joined],
    ["Attended", data.grouped.attended],
    ["Waitlist", data.grouped.waitlist],
    ["No-show", data.grouped.noShow ?? []],
    ["Left / Removed", data.grouped.cancelled],
  ];

  const [filter, setFilter] = useState<RosterFilter>("all");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewIntent, setPreviewIntent] = useState<"copy" | "whatsapp">("copy");

  // user_id → payment record
  const payByUser = new Map<string, any>();
  ((data.payments as any[]) ?? []).forEach((p) => payByUser.set(p.user_id, p));

  // Free-session detector — a session with no fee has nothing to pay, so
  // we MUST NOT render any "Unpaid" chip for it (was incorrectly defaulting
  // every joined player to red "Unpaid").
  const sessionFeeCents = Number((data.session as any)?.fee_cents ?? 0);
  const isFreeSession = !sessionFeeCents || sessionFeeCents <= 0;

  function paymentState(userId: string) {
    if (isFreeSession) {
      return {
        label: "Free",
        tone: "neutral" as const,
        plain: "Free session",
        status: "free",
        method: null as string | null,
      };
    }
    const p = payByUser.get(userId);
    if (!p)
      return {
        label: "Unpaid",
        tone: "rose" as const,
        plain: "Unpaid",
        status: "none",
        method: null as string | null,
      };
    if (p.status === "approved")
      return {
        label: p.method === "venue" ? "Paid · Venue" : "Paid · Receipt",
        plain: p.method === "venue" ? "Paid at venue" : "Paid (receipt approved)",
        tone: "emerald" as const,
        status: "approved",
        method: p.method,
      };
    if (p.status === "pending")
      return {
        label: p.method === "venue" ? "Venue · Pending" : "Receipt · Review",
        plain: p.method === "venue" ? "Venue payment pending" : "Receipt under review",
        tone: "gold" as const,
        status: "pending",
        method: p.method,
      };
    if (p.status === "rejected")
      return {
        label: "Rejected",
        plain: "Receipt rejected",
        tone: "rose" as const,
        status: "rejected",
        method: p.method,
      };
    return {
      label: p.status,
      plain: String(p.status),
      tone: "neutral" as const,
      status: p.status,
      method: p.method,
    };
  }

  function passesFilter(p: any): boolean {
    const pay = paymentState(p.user_id);
    switch (filter) {
      case "approved":
        return pay.status === "approved";
      case "pending_receipt":
        return pay.status === "pending" && pay.method !== "venue";
      case "attended":
        return p.status === "attended";
      default:
        return true;
    }
  }

  // Filtered groups (used for preview/export). UI roster always shows all.
  const filteredGroups: [string, any[]][] = allGroups
    .map(([label, rows]) => [label, rows.filter(passesFilter)] as [string, any[]])
    .filter(([, rows]) => rows.length > 0);

  function buildExportText() {
    const title = data.session?.title ?? "Session";
    const when = data.session?.start_at
      ? new Date(data.session.start_at).toLocaleString([], {
          weekday: "short",
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        })
      : "";
    const lines: string[] = [];
    lines.push(title);
    if (when) lines.push(when);
    if (filter !== "all") lines.push(`Filter: ${FILTER_LABEL[filter]}`);
    lines.push("");
    const source = filter === "all" ? allGroups : filteredGroups;
    source.forEach(([label, rows]) => {
      if (!rows.length) return;
      lines.push(`${label.toUpperCase()} (${rows.length})`);
      lines.push("-".repeat(Math.min(28, label.length + 6)));
      rows.forEach((p: any, idx: number) => {
        const name = p.profiles?.display_name ?? "Player";
        const handle = p.profiles?.username ? ` (@${p.profiles.username})` : "";
        const pay = paymentState(p.user_id);
        const attendance = p.status === "attended" ? "Attended" : "Not checked in";
        lines.push(`${idx + 1}. ${name}${handle}`);
        lines.push(`   Payment: ${pay.plain}`);
        lines.push(`   Attendance: ${attendance}`);
      });
      lines.push("");
    });
    lines.push("— Sent via ILWIR");
    return lines.join("\n").trim();
  }

  function openPreview(intent: "copy" | "whatsapp") {
    setPreviewIntent(intent);
    setPreviewOpen(true);
  }

  async function confirmCopy() {
    try {
      await navigator.clipboard.writeText(buildExportText());
      toast.success("Roster copied", {
        description: "Paste it into WhatsApp or your group chat.",
      });
      setPreviewOpen(false);
    } catch {
      toast.error("Copy failed — long-press the preview to copy manually");
    }
  }

  function confirmWhatsApp() {
    openWhatsAppShare(buildExportText(), { context: "host_export" });
    setPreviewOpen(false);
  }

  const totalPeople = allGroups.reduce((a, [, r]) => a + r.length, 0);
  const filteredCount = filteredGroups.reduce((a, [, r]) => a + r.length, 0);
  const groups = allGroups; // UI list still renders every group; filter only drives export

  const filterChips: RosterFilter[] = ["all", "approved", "pending_receipt", "attended"];

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-border bg-gradient-onyx px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
              Roster · {totalPeople}
            </p>
            <p className="text-[11px] text-mist">
              {filter === "all"
                ? "Share or copy with one tap"
                : `${filteredCount} of ${totalPeople} match “${FILTER_LABEL[filter]}”`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => openPreview("copy")}
              disabled={filteredCount === 0}
              className="rounded-full border border-border bg-card px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-pearl transition-colors hover:border-emerald-core/60 hover:text-emerald-glow disabled:opacity-40"
            >
              Copy
            </button>
            <button
              onClick={() => openPreview("whatsapp")}
              disabled={filteredCount === 0}
              className="rounded-full bg-emerald-core/20 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow ring-1 ring-emerald-core/40 transition-colors hover:bg-emerald-core/30 disabled:opacity-40"
            >
              WhatsApp
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {filterChips.map((f) => {
            const active = filter === f;
            return (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`rounded-full px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.2em] transition-colors ${
                  active
                    ? "bg-emerald-core/25 text-emerald-glow ring-1 ring-emerald-core/50"
                    : "border border-border bg-card text-mist hover:text-pearl"
                }`}
              >
                {FILTER_LABEL[f]}
              </button>
            );
          })}
        </div>
      </div>

      <AnimatePresence>
        {previewOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[var(--z-dialog,110)] grid place-items-end bg-black/70 backdrop-blur-sm sm:place-items-center"
            onClick={() => setPreviewOpen(false)}
          >
            <motion.div
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 20, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="flex max-h-[calc(100dvh-env(safe-area-inset-top)-env(safe-area-inset-bottom)-1rem)] w-full max-w-md flex-col gap-3 rounded-t-3xl border border-border bg-card p-4 pb-0 sm:rounded-3xl"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
                    Preview · {filteredCount} {filteredCount === 1 ? "player" : "players"}
                  </p>
                  <p className="text-[11px] text-mist">Filter: {FILTER_LABEL[filter]}</p>
                </div>
                <button
                  onClick={() => setPreviewOpen(false)}
                  className="rounded-full border border-border bg-onyx px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-mist hover:text-pearl"
                >
                  Close
                </button>
              </div>
              <pre className="min-h-[160px] flex-1 overflow-auto whitespace-pre-wrap rounded-2xl border border-border bg-onyx p-3 font-mono text-[11px] leading-relaxed text-pearl">
                {buildExportText()}
              </pre>
              <div className="sticky bottom-0 z-10 -mx-4 mt-auto border-t border-border bg-card/95 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md flex items-center justify-end gap-2">
                <button
                  onClick={() => setPreviewOpen(false)}
                  className="rounded-full border border-border bg-onyx px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-mist hover:text-pearl"
                >
                  Cancel
                </button>
                {previewIntent === "copy" ? (
                  <button
                    onClick={confirmCopy}
                    className="rounded-full bg-emerald-core/25 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow ring-1 ring-emerald-core/50 hover:bg-emerald-core/35"
                  >
                    Copy to clipboard
                  </button>
                ) : (
                  <button
                    onClick={confirmWhatsApp}
                    className="rounded-full bg-emerald-core/25 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow ring-1 ring-emerald-core/50 hover:bg-emerald-core/35"
                  >
                    Open WhatsApp
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <HostPill session={data.session} hostProfile={data.hostProfile} />

      {groups.map(([label, rows]) =>
        rows.length === 0 ? null : (
          <div key={label}>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
              {label} · {rows.length}
            </p>
            <div className="space-y-1.5">
              {rows.map((p: any) => (
                <ParticipantRow
                  key={p.id}
                  p={p}
                  session={data.session}
                  isFreeSession={isFreeSession}
                  paymentState={paymentState}
                />
              ))}
            </div>
          </div>
        ),
      )}
    </div>
  );
}

function HostPill({ session, hostProfile }: { session: any; hostProfile: any }) {
  if (!hostProfile) return null;
  const tier = asDisplayTier(hostProfile.display_tier);
  const variant = getVerifiedVariant(hostProfile);
  const playing = session?.include_host !== false;
  return (
    <div className="rounded-2xl border border-[var(--border-active-gold)] bg-gradient-onyx p-3">
      <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.28em] text-gold">Host</p>
      <div className="flex items-center gap-3">
        <AvatarTier
          userId={hostProfile.id}
          avatarUrl={hostProfile.avatar_url}
          displayName={hostProfile.display_name}
          tier={tier}
          size={40}
          noOpen
        />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 truncate text-sm font-semibold text-pearl">
            <Crown className="h-3.5 w-3.5 text-gold" />
            {hostProfile.display_name ?? hostProfile.username ?? "Host"}
            {variant ? <VerifiedTick size="xs" variant={variant} /> : null}
          </p>
          <p className="text-[10px] uppercase tracking-[0.22em] text-mist">
            Host · {playing ? "Playing" : "Not playing"}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-gold/40 bg-gold/10 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.18em] text-gold">
          Organizer
        </span>
      </div>
    </div>
  );
}

/**
 * CHANGE 2 — Per-participant row with 3-dot action sheet. Reuses PremiumSheet
 * shell, existing DM route (/dm/$userId), the reconcileAttendance server fn
 * for check-in, new markNoShow / removeParticipant server fns. Every mutation
 * writes to attendance_audit_log via the server so audit is single-source.
 */
function ParticipantRow({
  p,
  session,
  isFreeSession,
  paymentState,
}: {
  p: any;
  session: any;
  isFreeSession: boolean;
  paymentState: (userId: string) => {
    label: string;
    tone: "emerald" | "gold" | "rose" | "neutral";
    status: string;
    method: string | null;
    plain: string;
  };
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<null | "attend" | "noshow" | "remove" | "refund">(null);
  const [note, setNote] = useState("");
  const [refundMode, setRefundMode] = useState(false);
  const [refundReason, setRefundReason] = useState("");
  const qc = useQueryClient();
  const navigate = useNavigate();
  const attendOverride = useServerFn(markParticipantAttended);
  const noShowOverride = useServerFn(markParticipantNoShow);
  const refundFn = useServerFn(issueManualRefund);
  const removeFn = useServerFn(removeParticipant);

  const tier = asDisplayTier(p.profiles?.display_tier);
  const variant = getVerifiedVariant(p.profiles ?? null);
  const pay = paymentState(p.user_id);

  // CHANGE 3 — attendance + payment chips per session type.
  const attendanceChip = (() => {
    if (p.status === "attended")
      return {
        label: "Checked-in",
        cls: "bg-emerald-core/15 text-emerald-glow ring-emerald-core/40",
      };
    if (p.no_show)
      return { label: "No-show", cls: "bg-rose-500/15 text-rose-300 ring-rose-500/40" };
    if (p.status === "kicked" || p.status === "left" || p.status === "cancelled")
      return {
        label: p.status === "kicked" ? "Removed" : "Left",
        cls: "bg-card text-mist ring-border",
      };
    if (p.status === "waitlist")
      return { label: "Waitlist", cls: "bg-gold/10 text-gold ring-gold/30" };
    return { label: "Joined", cls: "bg-emerald-core/10 text-emerald-200 ring-emerald-core/30" };
  })();
  const paymentChipClass =
    pay.tone === "emerald"
      ? "bg-emerald-core/15 text-emerald-glow ring-emerald-core/40"
      : pay.tone === "gold"
        ? "bg-gold/15 text-gold ring-[var(--border-active-gold)]"
        : pay.tone === "rose"
          ? "bg-rose-500/15 text-rose-300 ring-rose-500/40"
          : "bg-card text-mist ring-border";

  const invalidate = () => qc.invalidateQueries({ queryKey: ["host-dashboard", session.id] });

  async function handleAttend() {
    if (busy) return;
    setBusy("attend");
    try {
      // Manual override path (userId-keyed): for QR/camera failures the host
      // confirms in person; deliberately bypasses is_session_unlocked.
      const r: any = await attendOverride({
        data: {
          sessionId: session.id,
          userId: p.user_id,
          note: note.trim() || undefined,
        },
      });
      if (r?.alreadyAttended) {
        toast.info("Already checked in");
      } else {
        toast.success("Marked attended");
      }
      setOpen(false);
      invalidate();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to mark attended");
    } finally {
      setBusy(null);
    }
  }

  async function handleNoShow() {
    if (busy) return;
    setBusy("noshow");
    try {
      await noShowOverride({
        data: {
          sessionId: session.id,
          userId: p.user_id,
          note: note.trim() || undefined,
        },
      });
      toast.success("Marked no-show", {
        description: "Feeds the same reliability signal as unattended sessions.",
      });
      setOpen(false);
      invalidate();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to mark no-show");
    } finally {
      setBusy(null);
    }
  }

  async function handleRefund() {
    if (busy) return;
    if (refundReason.trim().length < 3) {
      toast.error("Add a short reason (min 3 chars)");
      return;
    }
    setBusy("refund");
    try {
      const r: any = await refundFn({
        data: {
          sessionId: session.id,
          userId: p.user_id,
          reason: refundReason.trim(),
        },
      });
      if (r?.alreadyIssued) {
        toast.info("Refund already recorded for this payment");
      } else {
        toast.success(
          r?.promotedUserId ? "Refund logged · waitlist promoted" : "Refund logged for admin settlement",
          { description: "The admin refund funnel completes the actual money movement." },
        );
      }
      setOpen(false);
      setRefundMode(false);
      setRefundReason("");
      invalidate();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to log refund");
    } finally {
      setBusy(null);
    }
  }

  async function handleRemove() {
    if (busy) return;
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Remove ${p.profiles?.display_name ?? "this player"} from the session?`)
    )
      return;
    setBusy("remove");
    try {
      const r: any = await removeFn({
        data: {
          session_id: session.id,
          participant_id: p.id,
          note: note.trim() || undefined,
        },
      });
      toast.success(r?.promoted ? "Removed · waitlist promoted" : "Removed from session");
      setOpen(false);
      invalidate();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to remove");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2">
        <AvatarTier
          userId={p.user_id}
          avatarUrl={p.profiles?.avatar_url ?? null}
          displayName={p.profiles?.display_name ?? null}
          tier={tier}
          size={32}
          noOpen
        />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 truncate text-sm font-semibold text-pearl">
            {p.profiles?.display_name ?? "Player"}
            {variant ? <VerifiedTick size="xs" variant={variant} /> : null}
          </p>
          {p.profiles?.username && (
            <p className="truncate text-[10px] text-mist">@{p.profiles.username}</p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span
            className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] ring-1 ${attendanceChip.cls}`}
          >
            {attendanceChip.label}
          </span>
          {!isFreeSession && (
            <span
              className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] ring-1 ${paymentChipClass}`}
            >
              {pay.label}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border bg-black/30 text-mist hover:text-pearl"
          aria-label={`Actions for ${p.profiles?.display_name ?? "player"}`}
        >
          <MoreVertical className="h-4 w-4" />
        </button>
      </div>

      <PremiumSheet
        open={open}
        onClose={() => (busy ? null : setOpen(false))}
        eyebrow="Participant actions"
        title={p.profiles?.display_name ?? "Player"}
      >
        <div className="space-y-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={280}
            placeholder="Optional note (e.g. 'arrived late', 'left early')"
            className="w-full rounded-xl border border-border bg-black/40 px-3 py-2 text-[12px] text-pearl placeholder:text-mist focus:border-emerald-glow focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate({ to: "/dm/$userId", params: { userId: p.user_id } });
            }}
            className="flex w-full items-center gap-3 rounded-xl border border-border bg-card px-3 py-3 text-left text-sm text-pearl hover:border-emerald-glow/60"
          >
            <MessageSquare className="h-4 w-4 text-emerald-glow" />
            Message
          </button>
          <button
            type="button"
            onClick={handleAttend}
            disabled={busy !== null || p.status === "attended"}
            className="flex w-full items-center gap-3 rounded-xl border border-emerald-core/40 bg-emerald-core/10 px-3 py-3 text-left text-sm text-emerald-glow disabled:opacity-50"
          >
            <CheckCircle2 className="h-4 w-4" />
            {busy === "attend" ? "Saving…" : "Mark attended"}
          </button>
          <button
            type="button"
            onClick={handleNoShow}
            disabled={busy !== null || p.status === "attended" || p.no_show}
            className="flex w-full items-center gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-3 text-left text-sm text-rose-300 disabled:opacity-50"
          >
            <UserX className="h-4 w-4" />
            {busy === "noshow" ? "Saving…" : "Mark no-show"}
          </button>
          <button
            type="button"
            onClick={handleRemove}
            disabled={busy !== null || p.status === "kicked"}
            className="flex w-full items-center gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-3 text-left text-sm text-rose-300 disabled:opacity-50"
          >
            <UserMinus className="h-4 w-4" />
            {busy === "remove" ? "Removing…" : "Remove from session"}
          </button>
          {!isFreeSession && pay.status === "approved" && (
            refundMode ? (
              <div className="rounded-xl border border-gold/40 bg-gold/5 p-3">
                <input
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  maxLength={500}
                  placeholder="Reason for refund (required)"
                  className="w-full rounded-lg border border-border bg-black/40 px-3 py-2 text-[12px] text-pearl placeholder:text-mist focus:border-gold focus:outline-none"
                  data-testid={`refund-reason-${p.user_id}`}
                />
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={handleRefund}
                    disabled={busy !== null}
                    className="flex-1 rounded-lg bg-gold px-3 py-2 text-xs font-bold uppercase tracking-[0.14em] text-onyx disabled:opacity-50"
                  >
                    {busy === "refund" ? "Logging…" : "Confirm refund"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRefundMode(false);
                      setRefundReason("");
                    }}
                    disabled={busy !== null}
                    className="rounded-lg border border-border px-3 py-2 text-xs text-mist disabled:opacity-50"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setRefundMode(true)}
                disabled={busy !== null}
                data-testid={`refund-cta-${p.user_id}`}
                className="flex w-full items-center gap-3 rounded-xl border border-gold/40 bg-gold/10 px-3 py-3 text-left text-sm text-gold disabled:opacity-50"
              >
                <Banknote className="h-4 w-4" />
                Log manual refund
              </button>
            )
          )}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              if (p.profiles?.username) {
                navigate({ to: "/u/$handle", params: { handle: p.profiles.username } });
              } else {
                toast.info("Profile unavailable");
              }
            }}
            className="flex w-full items-center gap-3 rounded-xl border border-border bg-card px-3 py-3 text-left text-sm text-pearl hover:border-emerald-glow/60"
          >
            <UserIcon className="h-4 w-4 text-mist" />
            View profile
          </button>
        </div>
      </PremiumSheet>
    </>
  );
}

function XpFeed({ feed }: { feed: any[] }) {
  if (feed.length === 0)
    return (
      <p className="py-12 text-center text-sm text-mist">No XP earned for this session yet.</p>
    );
  return (
    <div className="space-y-2">
      {feed.map((x) => (
        <div
          key={x.id}
          className="flex items-center justify-between rounded-2xl border border-border bg-card px-3 py-2"
        >
          <div>
            <p className="font-display text-sm font-bold text-pearl">+{x.amount} XP</p>
            <p className="text-[10px] uppercase tracking-[0.22em] text-mist">
              {x.reason.replace(/_/g, " ")}
            </p>
          </div>
          <p className="text-[11px] text-mist">
            {new Date(x.created_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              hour12: true,
            })}
          </p>
        </div>
      ))}
    </div>
  );
}

function Polls({ sessionId, polls }: { sessionId: string; polls: any[] }) {
  const [creating, setCreating] = useState(false);
  const create = useServerFn(createSessionPoll);
  const vote = useServerFn(voteSessionPoll);
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [opts, setOpts] = useState<string[]>(["", ""]);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const cleaned = opts.map((o) => o.trim()).filter(Boolean);
    if (q.trim().length < 3 || cleaned.length < 2) {
      toast.error("Add a question and at least two options");
      return;
    }
    setBusy(true);
    try {
      await create({
        data: {
          session_id: sessionId,
          question: q.trim(),
          options: cleaned,
          closes_in_min: 60,
        },
      });
      toast.success("Poll launched");
      setCreating(false);
      setQ("");
      setOpts(["", ""]);
      qc.invalidateQueries({ queryKey: ["host-dashboard", sessionId] });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function cast(pollId: string, idx: number) {
    try {
      await vote({ data: { poll_id: pollId, option_index: idx } });
      qc.invalidateQueries({ queryKey: ["host-dashboard", sessionId] });
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  return (
    <div className="space-y-4">
      <button
        onClick={() => setCreating((v) => !v)}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft"
      >
        <Plus className="h-4 w-4" /> Launch new poll
      </button>

      <AnimatePresence>
        {creating && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="rounded-2xl border border-[var(--border-active-gold)] bg-gradient-onyx p-4">
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Question (e.g. Where to eat after?)"
                maxLength={200}
                className="w-full rounded-xl border border-border bg-black/30 px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
              />
              <div className="mt-2 space-y-2">
                {opts.map((o, i) => (
                  <input
                    key={i}
                    value={o}
                    onChange={(e) => {
                      const c = [...opts];
                      c[i] = e.target.value;
                      setOpts(c);
                    }}
                    placeholder={`Option ${i + 1}`}
                    maxLength={80}
                    className="w-full rounded-xl border border-border bg-black/30 px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
                  />
                ))}
                {opts.length < 6 && (
                  <button
                    onClick={() => setOpts([...opts, ""])}
                    className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow"
                  >
                    + Add option
                  </button>
                )}
              </div>
              <button
                disabled={busy}
                onClick={submit}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-gradient-emerald py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Launch"}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {polls.length === 0 && !creating && (
        <p className="py-8 text-center text-sm text-mist">
          No polls yet. Ask the squad something live.
        </p>
      )}

      {polls.map((p) => (
        <PollCard key={p.id} poll={p} sessionId={sessionId} onVote={(i) => cast(p.id, i)} />
      ))}
    </div>
  );
}

function PollCard({
  poll,
  sessionId,
  onVote,
}: {
  poll: any;
  sessionId: string;
  onVote: (i: number) => void;
}) {
  const total = poll.total || 0;
  const closed = !!poll.closed_at || (poll.closes_at && new Date(poll.closes_at) < new Date());
  const closeFn = useServerFn(closePoll);
  const exportFn = useServerFn(exportPollSummary);
  const qc = useQueryClient();
  const [busy, setBusy] = useState<"close" | "export" | null>(null);

  const counts: number[] = (poll.options as string[]).map((_o, i) => poll.counts?.[i] ?? 0);
  const maxVotes = total > 0 ? Math.max(...counts) : 0;

  async function doClose() {
    setBusy("close");
    try {
      await closeFn({ data: { poll_id: poll.id } });
      toast.success("Poll closed");
      qc.invalidateQueries({ queryKey: ["host-dashboard", sessionId] });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function doExport() {
    setBusy("export");
    try {
      const res: any = await exportFn({ data: { poll_id: poll.id } });
      const blob = new Blob([res.csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = res.filename ?? `poll-${poll.id}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("CSV downloaded");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-sm font-bold text-pearl">{poll.question}</h3>
        <span
          className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] ${
            closed
              ? "border border-border text-mist"
              : "border border-emerald-core/40 text-emerald-glow"
          }`}
        >
          <Vote className="h-3 w-3" />
          {closed ? "Closed" : "Live"}
        </span>
      </div>

      {closed &&
        total > 0 &&
        (() => {
          const winners = (poll.options as string[])
            .map((label, i) => ({ label, votes: counts[i] }))
            .filter((o) => o.votes === maxVotes);
          const tie = winners.length > 1;
          const pct = Math.round((maxVotes / total) * 100);
          return (
            <div className="mt-3 flex items-center gap-3 rounded-2xl border border-[var(--border-active-gold)] bg-gradient-onyx p-3">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gold/15 text-gold">
                <Crown className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[9px] font-bold uppercase tracking-[0.28em] text-gold">
                  {tie ? "Tied winners" : "Winner"}
                </p>
                <p className="truncate font-display text-sm font-bold text-pearl">
                  {winners.map((w) => w.label).join(" · ")}
                </p>
              </div>
              <div className="text-right">
                <p className="font-display text-lg font-bold leading-none text-pearl">{pct}%</p>
                <p className="text-[9px] uppercase tracking-[0.22em] text-mist">{maxVotes} votes</p>
              </div>
            </div>
          );
        })()}

      <div className="mt-3 space-y-2">
        {(poll.options as string[]).map((opt, i) => {
          const c = counts[i];
          const pct = total ? Math.round((c / total) * 100) : 0;
          const isWinner = total > 0 && c === maxVotes;
          return (
            <button
              key={i}
              disabled={closed}
              onClick={() => onVote(i)}
              className={`relative w-full overflow-hidden rounded-xl border px-3 py-2 text-left disabled:cursor-not-allowed ${
                isWinner && closed ? "border-gold/60 bg-black/30" : "border-border bg-black/30"
              }`}
            >
              <div
                className={`absolute inset-y-0 left-0 transition-all ${
                  isWinner ? "bg-gold/25" : "bg-emerald-core/20"
                }`}
                style={{ width: `${pct}%` }}
              />
              <div className="relative flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-1.5 text-pearl">
                  {isWinner && total > 0 && <Crown className="h-3.5 w-3.5 text-gold" />}
                  {opt}
                </span>
                <span className="text-[11px] font-bold text-mist">
                  {c} · {pct}%
                </span>
              </div>
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-1 text-[10px] uppercase tracking-[0.22em] text-mist">
          <BarChart3 className="h-3 w-3" /> {poll.total} votes
        </p>
        <div className="flex gap-2">
          {!closed && (
            <button
              disabled={busy === "close"}
              onClick={doClose}
              className="flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-mist hover:border-destructive/40 hover:text-destructive disabled:opacity-50"
            >
              {busy === "close" ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Lock className="h-3 w-3" />
              )}
              Close
            </button>
          )}
          <button
            disabled={busy === "export"}
            onClick={doExport}
            className="flex items-center gap-1 rounded-full border border-border bg-background px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-mist hover:border-emerald-core/40 hover:text-emerald-glow disabled:opacity-50"
          >
            {busy === "export" ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Download className="h-3 w-3" />
            )}
            Export CSV
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Compact venue summary rendered at the top of the host dashboard so the
 * host instantly sees the venue's badge + recent activity without leaving
 * the page. Lightweight client query — keeps the host server fn unchanged.
 */
function HostVenueStrip({ sessionId }: { sessionId: string }) {
  const { data } = useQuery({
    queryKey: ["host-venue-strip", sessionId],
    staleTime: 60_000,
    queryFn: async () => {
      const { data: sess } = await supabase
        .from("sessions")
        .select(
          "venue_id, venue_name, venue_address, venues(slug,name,city,popularity_score,source,featured,verified)",
        )
        .eq("id", sessionId)
        .maybeSingle();
      if (!sess) return null;
      const v: any = (sess as any).venues;
      let signals: any = null;
      if ((sess as any).venue_id) {
        const { data: cnts } = await supabase.rpc("get_venue_activity_counts", {
          _venue_ids: [(sess as any).venue_id],
        } as any);
        signals = (cnts ?? [])[0] ?? null;
      }
      return {
        venue_id: (sess as any).venue_id as string | null,
        slug: v?.slug ?? null,
        name: v?.name ?? (sess as any).venue_name ?? null,
        city: v?.city ?? null,
        address: (sess as any).venue_address ?? null,
        popularity_score: Number(v?.popularity_score ?? 0),
        source: (v?.source ?? "seed") as "seed" | "host",
        featured: !!v?.featured,
        verified: !!v?.verified,
        signals,
      };
    },
  });
  if (!data || (!data.name && !data.address)) return null;
  const badge = classifyVenueBadge({
    popularity_score: data.popularity_score,
    source: data.source,
    featured: data.featured,
    verified: data.verified,
    session_count: Number(data.signals?.session_count ?? 0),
    favorite_count: Number(data.signals?.favorite_count ?? 0),
    recent_session_count: Number(data.signals?.recent_session_count ?? 0),
    repeat_host_count: Number(data.signals?.repeat_host_count ?? 0),
  });
  const sessionsHosted = Number(data.signals?.session_count ?? 0);

  const inner = (
    <div
      className="flex items-center gap-3 rounded-2xl border border-white/10 bg-card/70 px-3 py-2"
      data-testid="host-venue-strip"
    >
      <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-core/10 text-emerald-core">
        <MapPin className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium text-pearl">{data.name || "Venue"}</span>
          <VenueMeta
            venue_badge={badge}
            venue_social={undefined}
            venueId={data.venue_id ?? undefined}
            bucket="host-dashboard"
            showSocial={false}
            fallback="none"
          />
        </div>
        <div className="truncate text-[11px] text-mist">
          {data.city || data.address || "Location pending"}
          {sessionsHosted > 0 && (
            <>
              {" · "}
              <span data-testid="host-venue-trust-line">
                {sessionsHosted} session{sessionsHosted === 1 ? "" : "s"} hosted here
              </span>
            </>
          )}
        </div>
        <VenueMeta
          venue_badge={undefined}
          venue_social={
            data.signals
              ? {
                  session_count: Number(data.signals.session_count ?? 0),
                  favorite_count: Number(data.signals.favorite_count ?? 0),
                  recent_session_count: Number(data.signals.recent_session_count ?? 0),
                }
              : null
          }
          venueId={data.venue_id ?? undefined}
          bucket="host-dashboard"
          showBadge={false}
          fallback="placeholder"
          className="mt-0.5"
        />
      </div>
    </div>
  );

  return (
    <div className="px-5 pt-3">
      {data.slug ? (
        <Link
          to="/venues/$slug"
          params={{ slug: data.slug }}
          className="block"
          onClick={() =>
            trackVenueTrustLineClick({
              surface: "host_dashboard",
              session_id: sessionId,
              venue_id: data.venue_id ?? undefined,
              venue_slug: data.slug ?? undefined,
              session_count: sessionsHosted,
            })
          }
        >
          {inner}
        </Link>
      ) : (
        inner
      )}
    </div>
  );
}
