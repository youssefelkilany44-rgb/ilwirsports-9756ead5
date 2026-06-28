/**
 * RsvpCard — Smart Attendance one-tap RSVP card for joined participants.
 *
 * Surfaces implementation-intention copy, big 56px one-tap actions
 * (In / Running late + ETA / Can't make it), a "N of M confirmed"
 * social-proof line with confirmed faces, and a quiet collapsed state
 * once the player commits — so they stop receiving reminder pings.
 *
 * Realtime: re-fetches the summary on any session_participants change
 * for this session.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Check, Clock, X as XIcon, Loader2, Users, ChevronDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { getSessionRsvpSummary, setRsvp, type RsvpSummary } from "@/lib/rsvp.functions";

type Status = "in" | "late" | "out";

const ETA_CHOICES = [10, 15, 30] as const;

export function RsvpCard({
  sessionId,
  sessionTitle,
  whenLabel,
  myStatus,
  myEtaMin,
}: {
  sessionId: string;
  sessionTitle: string;
  whenLabel: string | null;
  myStatus: "pending" | Status;
  myEtaMin: number | null;
}) {
  const fetchSummary = useServerFn(getSessionRsvpSummary);
  const submitRsvp = useServerFn(setRsvp);

  const [summary, setSummary] = useState<RsvpSummary | null>(null);
  const [busy, setBusy] = useState<Status | null>(null);
  const [showEta, setShowEta] = useState(false);
  const [localStatus, setLocalStatus] = useState<"pending" | Status>(myStatus);
  const [localEta, setLocalEta] = useState<number | null>(myEtaMin);
  const [collapsed, setCollapsed] = useState(myStatus !== "pending");

  useEffect(() => {
    setLocalStatus(myStatus);
    setLocalEta(myEtaMin);
    setCollapsed(myStatus !== "pending");
  }, [myStatus, myEtaMin]);

  const loadSummary = useCallback(() => {
    fetchSummary({ data: { session_id: sessionId } })
      .then((s) => setSummary(s))
      .catch(() => {});
  }, [fetchSummary, sessionId]);

  useEffect(() => {
    loadSummary();
    const ch = supabase
      .channel(`rsvp:${sessionId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${sessionId}`,
        },
        () => loadSummary(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [sessionId, loadSummary]);

  // Deep-link support: `?rsvp=in|late|out` preselects the user's RSVP.
  // - 'in' / 'out'  → auto-commit when the player is still pending.
  // - 'late'        → opens the ETA picker so they can pick a duration.
  // After handling we strip the param so reload/back doesn't re-fire it.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has("rsvp")) return;
    const raw = params.get("rsvp") ?? "";

    // Always strip the param first so we never loop on re-renders.
    params.delete("rsvp");
    const qs = params.toString();
    const next =
      window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash;
    window.history.replaceState(null, "", next);

    const v = raw.trim().toLowerCase();
    if (v !== "in" && v !== "late" && v !== "out") {
      // Invalid/missing value — surface a clear toast and DO NOT open the modal.
      toast.error("That RSVP link wasn't valid.", {
        description: raw
          ? `"${raw}" isn't a recognised RSVP. Expected "in", "late" or "out".`
          : "The RSVP link was empty. Use the buttons below to reply.",
      });
      return;
    }

    if (myStatus !== "pending") {
      setCollapsed(false);
      if (v === "late") setShowEta(true);
      toast.message("Opened from your link — change your RSVP below.");
      return;
    }
    if (v === "late") {
      setCollapsed(false);
      setShowEta(true);
      toast.message("Pick how late you'll be (from the link).");
      return;
    }
    toast.message(v === "in" ? "Confirming you're in…" : "Releasing your spot…");
    void commit(v as Status);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);


  const confirmed = (summary?.counts.in ?? 0) + (summary?.counts.late ?? 0);
  const total = summary?.counts.total ?? 0;
  const FACE_CAP = 5;
  const allFaces = useMemo(
    () => [...(summary?.buckets.in ?? []), ...(summary?.buckets.late ?? [])],
    [summary],
  );
  const faces = useMemo(() => allFaces.slice(0, FACE_CAP), [allFaces]);
  const overflow = Math.max(0, confirmed - faces.length);


  async function commit(status: Status, etaMin?: number) {
    if (busy) return;
    setBusy(status);
    // Optimistic
    const prevStatus = localStatus;
    const prevEta = localEta;
    setLocalStatus(status);
    setLocalEta(status === "late" ? (etaMin ?? null) : null);
    setShowEta(false);
    try {
      const res = await submitRsvp({
        data: {
          session_id: sessionId,
          status,
          eta_min: status === "late" ? (etaMin ?? null) : undefined,
        },
      });
      if (!res?.ok) throw new Error(res?.error ?? "RSVP_FAILED");
      setCollapsed(true);
      if (status === "in") toast.success("You're in — see you there.");
      else if (status === "late")
        toast.success(`Got it — running ~${etaMin ?? "?"} min late.`);
      else
        toast.success(
          res.promotedUserId
            ? "Spot released — the next waitlister is in."
            : "Spot released.",
        );
      loadSummary();
    } catch (err: any) {
      setLocalStatus(prevStatus);
      setLocalEta(prevEta);
      toast.error(err?.message ?? "Couldn't save your RSVP. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const askLine = `You're on for ${sessionTitle}${whenLabel ? ` · ${whenLabel}` : ""} — you in?`;

  const statusLabel =
    localStatus === "in"
      ? "You're in"
      : localStatus === "late"
        ? `Running late${localEta ? ` · ~${localEta} min` : ""}`
        : localStatus === "out"
          ? "Released — can't make it"
          : "Tell us your arrival";

  const statusTone =
    localStatus === "in"
      ? "text-emerald-300 border-emerald-core/50 bg-emerald-core/10"
      : localStatus === "late"
        ? "text-amber-300 border-amber-500/40 bg-amber-500/10"
        : localStatus === "out"
          ? "text-rose-300 border-rose-500/40 bg-rose-500/10"
          : "text-mist border-border bg-card";

  return (
    <section
      aria-label="Attendance confirmation"
      className="rounded-3xl border border-emerald-core/30 bg-gradient-to-br from-emerald-core/8 via-background to-gold/5 p-4 shadow-emerald-soft"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
            Smart Attendance
          </p>
          <h3 className="mt-1 font-display text-base font-bold text-pearl">
            {collapsed ? statusLabel : askLine}
          </h3>
          {!collapsed && (
            <p className="mt-1 text-xs text-mist">
              One tap. Confirmed players stop getting reminders.
            </p>
          )}
        </div>
        {collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-emerald-glow hover:text-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
            aria-label="Change my RSVP"
          >
            Change
          </button>
        )}
      </div>

      {/* Collapsed pill */}
      {collapsed && (
        <div className={`mt-3 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${statusTone}`}>
          {localStatus === "in" && <Check className="h-3.5 w-3.5" aria-hidden />}
          {localStatus === "late" && <Clock className="h-3.5 w-3.5" aria-hidden />}
          {localStatus === "out" && <XIcon className="h-3.5 w-3.5" aria-hidden />}
          {statusLabel}
        </div>
      )}

      {/* One-tap actions */}
      {!collapsed && !showEta && (
        <div className="mt-4 grid grid-cols-3 gap-2">
          <RsvpButton
            label="I'm In"
            tone="emerald"
            icon={<Check className="h-5 w-5" aria-hidden />}
            busy={busy === "in"}
            disabled={!!busy}
            onClick={() => commit("in")}
          />
          <RsvpButton
            label="Running late"
            tone="amber"
            icon={<Clock className="h-5 w-5" aria-hidden />}
            busy={busy === "late"}
            disabled={!!busy}
            onClick={() => setShowEta(true)}
          />
          <RsvpButton
            label="Can't make it"
            tone="rose"
            icon={<XIcon className="h-5 w-5" aria-hidden />}
            busy={busy === "out"}
            disabled={!!busy}
            onClick={() => commit("out")}
          />
        </div>
      )}

      {/* ETA picker */}
      {!collapsed && showEta && (
        <div className="mt-4">
          <p className="text-xs font-semibold text-pearl">How late?</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {ETA_CHOICES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => commit("late", m)}
                disabled={!!busy}
                className="flex h-14 items-center justify-center gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 text-sm font-bold text-amber-200 transition hover:border-amber-300 active:scale-[0.98] disabled:opacity-60 motion-reduce:active:scale-100"
              >
                {busy === "late" ? (
                  <Loader2 className="h-4 w-4 animate-spin motion-reduce:[animation:none]" aria-hidden />
                ) : null}
                ~{m} min
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowEta(false)}
            className="mt-2 text-[11px] font-semibold uppercase tracking-wider text-mist hover:text-pearl"
          >
            <ChevronDown className="mr-1 inline h-3.5 w-3.5" aria-hidden /> Back
          </button>
        </div>
      )}

      {/* Social proof */}
      {summary && total > 0 && (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-border bg-background/60 p-2.5">
          <div className="flex -space-x-2" aria-label={`${confirmed} confirmed players`}>
            {faces.length > 0 ? (
              faces.map((f) => (
                <AvatarTier
                  key={f.user_id}
                  userId={f.user_id}
                  avatarUrl={f.avatar_url}
                  displayName={f.display_name}
                  tier={asDisplayTier(f.tier)}
                  size={24}
                  noOpen
                />
              ))
            ) : (
              <Users className="h-5 w-5 text-mist" aria-hidden />
            )}
            {overflow > 0 && (
              <span
                aria-label={`${overflow} more confirmed`}
                className="z-10 inline-flex h-6 min-w-[24px] items-center justify-center rounded-full border border-border bg-card px-1.5 text-[10px] font-bold text-pearl"
              >
                +{overflow}
              </span>
            )}
          </div>
          <p className="min-w-0 text-xs text-mist">
            <span className="font-bold text-emerald-glow">✅ {confirmed} of {total} confirmed</span>
            {summary.counts.pending > 0 && (
              <span className="text-mist/70"> · {summary.counts.pending} still to reply</span>
            )}
          </p>
        </div>
      )}
    </section>

  );
}

function RsvpButton({
  label,
  tone,
  icon,
  busy,
  disabled,
  onClick,
}: {
  label: string;
  tone: "emerald" | "amber" | "rose";
  icon: React.ReactNode;
  busy: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  const cls =
    tone === "emerald"
      ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-200 hover:border-emerald-core"
      : tone === "amber"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-200 hover:border-amber-300"
        : "border-rose-500/40 bg-rose-500/10 text-rose-200 hover:border-rose-300";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={`flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl border text-[11px] font-bold uppercase tracking-wider transition active:scale-[0.98] disabled:opacity-60 motion-reduce:active:scale-100 ${cls}`}
    >
      {busy ? (
        <Loader2 className="h-5 w-5 animate-spin motion-reduce:[animation:none]" aria-hidden />
      ) : (
        icon
      )}
      <span className="text-center leading-tight">{label}</span>
    </button>
  );
}
