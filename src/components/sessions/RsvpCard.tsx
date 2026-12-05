/**
 * RsvpCard — {t("sd.rsvpCard.smartTitle")} one-tap RSVP card for joined participants.
 *
 * Confirmed players (in / running-late) within ~75 min of kickoff see a
 * second action: "I'm on my way" → setEnRoute. This is the H2.5 flake-killer
 * — a single early RSVP no longer protects against no-shows.
 *
 * Realtime: re-fetches the summary on any session_participants change
 * for this session. Also renders a calm prayer banner when a fard prayer
 * (esp. Maghrib/Isha) at the venue falls before kickoff.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Check,
  Clock,
  X as XIcon,
  Loader2,
  Users,
  ChevronDown,
  Navigation,
  Moon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import {
  getSessionRsvpSummary,
  setRsvp,
  setEnRoute,
  getVenuePrayerContext,
  type RsvpSummary,
  type VenuePrayerContext,
} from "@/lib/rsvp.functions";
import { useI18n } from "@/lib/i18n";

type Status = "in" | "late" | "out";

const ETA_CHOICES = [10, 15, 30] as const;
const RECONFIRM_WINDOW_MIN = 75; // show "on my way" within 75 min of kickoff

export function RsvpCard({
  sessionId,
  sessionTitle,
  whenLabel,
  startAt,
  myStatus,
  myEtaMin,
  myReconfirmedAt,
}: {
  sessionId: string;
  sessionTitle: string;
  whenLabel: string | null;
  startAt?: string | null;
  myStatus: "pending" | Status;
  myEtaMin: number | null;
  myReconfirmedAt?: string | null;
}) {
  const { t } = useI18n();
  const fetchSummary = useServerFn(getSessionRsvpSummary);
  const submitRsvp = useServerFn(setRsvp);
  const submitEnRoute = useServerFn(setEnRoute);
  const fetchPrayer = useServerFn(getVenuePrayerContext);

  const [summary, setSummary] = useState<RsvpSummary | null>(null);
  const [busy, setBusy] = useState<Status | null>(null);
  const [enRouteBusy, setEnRouteBusy] = useState(false);
  const [enRouteAt, setEnRouteAt] = useState<string | null>(myReconfirmedAt ?? null);
  const [showEta, setShowEta] = useState(false);
  const [localStatus, setLocalStatus] = useState<"pending" | Status>(myStatus);
  const [localEta, setLocalEta] = useState<number | null>(myEtaMin);
  const [collapsed, setCollapsed] = useState(myStatus !== "pending");
  const [prayer, setPrayer] = useState<VenuePrayerContext | null>(null);

  useEffect(() => {
    setLocalStatus(myStatus);
    setLocalEta(myEtaMin);
    setEnRouteAt(myReconfirmedAt ?? null);
    setCollapsed(myStatus !== "pending");
  }, [myStatus, myEtaMin, myReconfirmedAt]);

  const loadSummary = useCallback(() => {
    fetchSummary({ data: { session_id: sessionId } })
      .then((s) => setSummary(s))
      .catch(() => {});
  }, [fetchSummary, sessionId]);

  useEffect(() => {
    loadSummary();
    fetchPrayer({ data: { session_id: sessionId } })
      .then((p) => setPrayer(p))
      .catch(() => {});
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
  }, [sessionId, loadSummary, fetchPrayer]);

  // Deep-link support: `?rsvp=in|late|out|enroute`.
  //   - `enroute` (or `in`/`late` when already confirmed inside the
  //     re-confirm window) routes directly to the "on my way" tap.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (!params.has("rsvp")) return;
    const raw = params.get("rsvp") ?? "";

    params.delete("rsvp");
    const qs = params.toString();
    const next = window.location.pathname + (qs ? `?${qs}` : "") + window.location.hash;
    window.history.replaceState(null, "", next);

    const v = raw.trim().toLowerCase();
    if (v !== "in" && v !== "late" && v !== "out" && v !== "enroute") {
      toast.error("That RSVP link wasn't valid.", {
        description: raw
          ? `"${raw}" isn't a recognised RSVP. Expected "in", "late", "out" or "enroute".`
          : "The RSVP link was empty. Use the buttons below to reply.",
      });
      return;
    }

    // Compute reconfirm-window eligibility from current props.
    const mins = startAt != null ? (new Date(startAt).getTime() - Date.now()) / 60_000 : null;
    const inWindow = mins != null && mins <= RECONFIRM_WINDOW_MIN && mins >= -10;
    const alreadyConfirmed = myStatus === "in" || myStatus === "late";

    if (v === "enroute") {
      if (!alreadyConfirmed) {
        toast.message("Confirm you're in first, then tap on your way.");
        setCollapsed(false);
        return;
      }
      if (myReconfirmedAt) {
        toast.message("You've already tapped on your way.");
        return;
      }
      if (!inWindow) {
        toast.message("You can tap 'on my way' closer to kickoff.");
        setCollapsed(true);
        return;
      }
      toast.message("Marking you on the way…");
      void commitEnRoute();
      return;
    }

    if (myStatus !== "pending") {
      // Already RSVP'd — for 'in'/'late' inside the re-confirm window,
      // route straight to the one-tap "on my way" action.
      if ((v === "in" || v === "late") && alreadyConfirmed) {
        if (myReconfirmedAt) {
          toast.message("You've already tapped on your way.");
          return;
        }
        if (inWindow) {
          toast.message("Marking you on the way…");
          void commitEnRoute();
          return;
        }
      }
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
  const enRouteCount = summary?.counts.en_route ?? 0;
  const total = summary?.counts.total ?? 0;
  const FACE_CAP = 5;
  const allFaces = useMemo(
    () => [...(summary?.buckets.in ?? []), ...(summary?.buckets.late ?? [])],
    [summary],
  );
  const faces = useMemo(() => allFaces.slice(0, FACE_CAP), [allFaces]);
  const overflow = Math.max(0, confirmed - faces.length);

  // Is the player confirmed AND within the re-confirm window?
  const minsUntilStart = useMemo(() => {
    if (!startAt) return null;
    const ms = new Date(startAt).getTime() - Date.now();
    return ms / 60_000;
  }, [startAt]);
  const isConfirmed = localStatus === "in" || localStatus === "late";
  const inReconfirmWindow =
    minsUntilStart != null && minsUntilStart <= RECONFIRM_WINDOW_MIN && minsUntilStart >= -10;
  const showReconfirm = isConfirmed && inReconfirmWindow && !enRouteAt;
  const isEnRoute = isConfirmed && !!enRouteAt;

  async function commit(status: Status, etaMin?: number) {
    if (busy) return;
    setBusy(status);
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
      else if (status === "late") toast.success(`Got it — running ~${etaMin ?? "?"} min late.`);
      else
        toast.success(
          res.promotedUserId ? "Spot released — the next waitlister is in." : "Spot released.",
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

  async function commitEnRoute() {
    if (enRouteBusy || enRouteAt) return;
    setEnRouteBusy(true);
    const optimistic = new Date().toISOString();
    setEnRouteAt(optimistic);
    try {
      const res = await submitEnRoute({ data: { session_id: sessionId } });
      if (!res?.ok) throw new Error((res as any)?.error ?? "ENROUTE_FAILED");
      setEnRouteAt((res as any).reconfirmed_at ?? optimistic);
      toast.success("On your way — see you there.");
      loadSummary();
    } catch (err: any) {
      setEnRouteAt(null);
      toast.error(err?.message ?? "Couldn't mark you on the way.");
    } finally {
      setEnRouteBusy(false);
    }
  }

  const askLine = `You're on for ${sessionTitle}${whenLabel ? ` · ${whenLabel}` : ""} — you in?`;

  const statusLabel =
    localStatus === "in"
      ? isEnRoute
        ? "On your way — see you there"
        : "You're in"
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
      aria-label={t("sd.rsvpCard.aria")}
      className="rounded-3xl border border-emerald-core/30 bg-gradient-to-br from-emerald-core/8 via-background to-gold/5 p-4 shadow-emerald-soft"
    >
      {/* Prayer banner — calm, deen-aware */}
      {prayer?.before_kickoff && prayer.label && prayer.time && (
        <div
          role="note"
          aria-label={t("sd.rsvpCard.prayerAria")}
          className="mb-3 flex items-start gap-2.5 rounded-2xl border border-indigo-400/30 bg-indigo-500/10 px-3 py-2.5 text-xs text-indigo-100"
        >
          <Moon className="mt-0.5 h-4 w-4 shrink-0 text-indigo-200" aria-hidden />
          <p className="leading-snug">
            <span className="font-bold text-indigo-50">
              {prayer.label} {prayer.time}
            </span>{" "}
            {prayer.venue_name ? `at ${prayer.venue_name}` : "at the venue"} — pray before kickoff.
            The game waits; the prayer doesn't.
          </p>
        </div>
      )}

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
            {t("sd.rsvpCard.smartTitle")}
          </p>
          <h3 className="mt-1 font-display text-base font-bold text-pearl">
            {collapsed ? statusLabel : askLine}
          </h3>
          {!collapsed && (
            <p className="mt-1 text-xs text-mist">
              {t("sd.rsvpCard.smartSub")}
            </p>
          )}
        </div>
        {collapsed && (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="shrink-0 text-[11px] font-semibold uppercase tracking-wider text-emerald-glow hover:text-emerald-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow"
            aria-label={t("sd.rsvpCard.changeAria")}
          >
            Change
          </button>
        )}
      </div>

      {/* Collapsed pill */}
      {collapsed && (
        <div
          className={`mt-3 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold ${statusTone}`}
        >
          {localStatus === "in" && <Check className="h-3.5 w-3.5" aria-hidden />}
          {localStatus === "late" && <Clock className="h-3.5 w-3.5" aria-hidden />}
          {localStatus === "out" && <XIcon className="h-3.5 w-3.5" aria-hidden />}
          {statusLabel}
        </div>
      )}

      {/* Re-confirm "I'm on my way" — the H2.5 flake-killer */}
      {collapsed && showReconfirm && (
        <button
          type="button"
          onClick={commitEnRoute}
          disabled={enRouteBusy}
          aria-label={t("sd.rsvpCard.onWayAria")}
          className="mt-3 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl border border-emerald-core bg-emerald-core/20 text-sm font-bold text-emerald-100 transition hover:bg-emerald-core/30 active:scale-[0.99] disabled:opacity-60 motion-reduce:active:scale-100"
        >
          {enRouteBusy ? (
            <Loader2 className="h-5 w-5 animate-spin motion-reduce:[animation:none]" aria-hidden />
          ) : (
            <Navigation className="h-5 w-5" aria-hidden />
          )}
          {t("sd.rsvpCard.onWay")}
        </button>
      )}
      {collapsed && isEnRoute && (
        <p className="mt-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-glow">
          <Check aria-hidden className="mr-1 inline h-3 w-3 align-[-1px]" />On your way — see you there
        </p>
      )}

      {/* One-tap actions */}
      {!collapsed && !showEta && (
        <div className="mt-4 grid grid-cols-3 gap-2">
          <RsvpButton
            label={t("sd.rsvpCard.imIn")}
            tone="emerald"
            icon={<Check className="h-5 w-5" aria-hidden />}
            busy={busy === "in"}
            disabled={!!busy}
            onClick={() => commit("in")}
          />
          <RsvpButton
            label={t("sd.rsvpCard.late")}
            tone="amber"
            icon={<Clock className="h-5 w-5" aria-hidden />}
            busy={busy === "late"}
            disabled={!!busy}
            onClick={() => setShowEta(true)}
          />
          <RsvpButton
            label={t("sd.rsvpCard.cant")}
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
                  <Loader2
                    className="h-4 w-4 animate-spin motion-reduce:[animation:none]"
                    aria-hidden
                  />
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

      {/* Social proof — confirmed + on-their-way split */}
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
            <span className="inline-flex items-center gap-1.5 font-bold text-emerald-glow">
              <span
                aria-hidden
                className="h-1.5 w-1.5 rounded-full bg-emerald-glow shadow-[0_0_6px_var(--emerald-glow)]"
              />
              {enRouteCount} on their way
            </span>
            <span className="text-mist/80">
              {" · "}
              <Check aria-hidden className="inline h-3 w-3 align-[-2px]" /> {confirmed} confirmed
            </span>
            {summary.counts.pending > 0 && (
              <span className="text-mist"> · {summary.counts.pending} still to reply</span>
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
