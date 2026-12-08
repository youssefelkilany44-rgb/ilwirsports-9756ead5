import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { motion, AnimatePresence } from "framer-motion";
import {
  Loader2,
  ShieldCheck,
  CheckCircle2,
  Clock,
  Lock,
  RefreshCw,
  Wifi,
  WifiOff,
  MapPin,
  MapPinOff,
  ShieldAlert,
  KeyRound,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getMyAttendancePass,
  listAttendanceReviews,
  resolveAttendanceReview,
} from "@/lib/attendance.functions";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { cn } from "@/lib/utils";
import { useUserId } from "@/hooks/use-user-id";
import { useI18n } from "@/lib/i18n";
import { XpCelebration } from "./XpCelebration";
import { track, trackOnce } from "@/lib/analytics";
import { toast } from "sonner";
import {
  attendanceReasonKeys,
  canHostResolveReview,
  decisionChip,
  deriveBackupCode,
  parseChallengePayload,
  PASS_REMINT_MS,
  prefersReducedMotion,
  requestBestLocation,
  usePresencePingCallback,
  usePresencePings,
  type GeoCoords,
} from "@/lib/attendance/presence";

/**
 * Cinematic QR Attendance Pass with live security indicators:
 * - rotating short-lived credential (TTL countdown)
 * - validation state (locked / pending / live / confirmed)
 * - scan-readiness indicator + network status
 * - realtime updates from participant_payments and session_participants
 * - triggers XP celebration the moment status flips to "attended"
 */
export function QrAttendancePass({ sessionId }: { sessionId: string }) {
  const { t } = useI18n();
  const fn = useServerFn(getMyAttendancePass);
  const qc = useQueryClient();
  // Exponential backoff for locked-pass polling: 5s → 10s → 20s → 40s → 60s (cap).
  // Resets to 5s whenever the locked reason changes, the pass unlocks, the user
  // taps "Refresh status", or the tab regains focus. Unlocked passes use the
  // existing 15s cadence (credential rotation already drives its own refetch).
  const attemptRef = useRef(0);
  const lastReasonRef = useRef<string | null>(null);
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["attendance-pass", sessionId],
    queryFn: () => fn({ data: { session_id: sessionId } }),
    refetchInterval: (query) => {
      const d: any = query.state.data;
      if (!d) return 5_000;
      // Before the check-in window opens there is nothing to mint: poll once a
      // minute, or right when it opens if that is sooner.
      if (d.unlocked && !d.payload && d.checkin_window === "not_yet" && d.checkin_opens_at) {
        return Math.max(5_000, Math.min(60_000, d.checkin_opens_at - Date.now() + 1_000));
      }
      if (d.unlocked && !d.payload && d.checkin_window === "closed") return false;
      if (d.unlocked || d.attended) {
        attemptRef.current = 0;
        // Re-mint the rotating credential well inside the server's 30 s TTL.
        return PASS_REMINT_MS;
      }
      // Locked → exponential backoff. Reset on reason change.
      const reason = d.reason ?? null;
      if (lastReasonRef.current !== reason) {
        lastReasonRef.current = reason;
        attemptRef.current = 0;
      }
      const n = attemptRef.current;
      attemptRef.current = Math.min(n + 1, 6);
      const delay = Math.min(60_000, 5_000 * 2 ** n);
      return delay;
    },
    refetchOnWindowFocus: true,
  });

  // Reset backoff when the user returns to the tab so the next poll is snappy.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible") attemptRef.current = 0;
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // ───── Realtime: receipt approval / venue confirmation / attendance flip
  const meId = useUserId();
  const me = meId ?? null;

  useEffect(() => {
    if (!me) return;
    const ch = supabase
      .channel(`pass-${sessionId}-${me}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "participant_payments",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload) => {
          const row: any = payload.new ?? payload.old;
          if (row?.user_id === me) {
            refetch();
            qc.invalidateQueries({ queryKey: ["session", sessionId] });
            qc.invalidateQueries({ queryKey: ["my-sessions"] });
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "session_participants",
          filter: `session_id=eq.${sessionId}`,
        },
        (payload: any) => {
          if (payload.new?.user_id === me) {
            refetch();
            qc.invalidateQueries({ queryKey: ["session", sessionId] });
          }
        },
      );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
  }, [me, sessionId, refetch, qc]);

  // ───── XP celebration trigger on status flip + analytics for unlocks
  // Idempotency: trackOnce guards across reloads, but we also keep per-mount
  // refs so a single status flip can never double-fire even if realtime push
  // and the polling refetch deliver overlapping payloads in the same tick.
  const [celebrate, setCelebrate] = useState(false);
  const prevAttendedRef = useRef<boolean | null>(null);
  const prevUnlockedRef = useRef<boolean | null>(null);
  const firedXpRef = useRef(false);
  const firedUnlockRef = useRef(false);
  useEffect(() => {
    if (!data) return;
    const prevAttended = prevAttendedRef.current;
    if (prevAttended === false && data.attended && !firedXpRef.current) {
      // XP awarded only where attended_at is not null (QR-verified)
      if ((data as any).attended_at) {
        firedXpRef.current = true;
        setCelebrate(true);
        // Visible confirmation the SCAN→attended flip succeeded — the player
        // gets the cinematic XP burst, plus a toast so the host (looking at
        // the same screen during scan) sees the check-in confirmation too.
        try {
          toast.success(t("sqr.toast.checkedIn"));
        } catch {
          /* */
        }
        trackOnce(`xp_granted:${sessionId}`, "xp_granted", {
          session_id: sessionId,
          source: "attendance",
          amount: 20,
        });
      } else {
        // Host manual attendance (host_attested): no XP awarded without canonical QR stamp
        try {
          toast(t("sqr.toast.hostMarked"));
        } catch {
          /* */
        }
      }
    }
    prevAttendedRef.current = data.attended;

    const prevUnlocked = prevUnlockedRef.current;
    if (prevUnlocked === false && data.unlocked && !firedUnlockRef.current) {
      firedUnlockRef.current = true;
      trackOnce(`qr_unlocked:${sessionId}`, "qr_unlocked", {
        session_id: sessionId,
        reason: (data as any).reason ?? null,
      });
      trackOnce(`chat_unlocked:${sessionId}`, "chat_unlocked", {
        session_id: sessionId,
      });
    }
    prevUnlockedRef.current = data.unlocked;
  }, [data, sessionId]);

  // ───── Auto-rotate the credential when TTL expires (live countdown)
  useEffect(() => {
    if (!data?.unlocked || !(data as any).expires_at) return;
    const ms = Math.max(1000, (data as any).expires_at - Date.now() + 250);
    const t = setTimeout(() => refetch(), ms);
    return () => clearTimeout(t);
  }, [data, refetch]);

  if (isLoading || !data) {
    return (
      <div className="flex min-h-[280px] items-center justify-center rounded-3xl border border-border bg-gradient-onyx">
        <Loader2 className="h-5 w-5 animate-spin text-mist" />
      </div>
    );
  }

  if (data.reason === "not_joined") return null;

  if (data.attended) {
    const isHostAttested =
      (data as any).provenance === "host_attested" || !(data as any).attended_at;
    return (
      <>
        <PassFrame tone={isHostAttested ? "gold" : "emerald"}>
          <div
            className={cn(
              "grid h-20 w-20 place-items-center rounded-full",
              isHostAttested ? "bg-amber-500/20" : "bg-emerald-core/20",
            )}
          >
            {isHostAttested ? (
              <ShieldCheck className="h-10 w-10 text-amber-300" />
            ) : (
              <CheckCircle2 className="h-10 w-10 text-emerald-glow" />
            )}
          </div>
          <div className="mt-3 flex items-center justify-center">
            {isHostAttested ? (
              <span
                className="rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-amber-200 ring-1 ring-amber-500/40"
                data-badge="host_attested"
              >
                {t("sqr.badge.hostMarked")}
              </span>
            ) : (
              <span
                className="rounded-full bg-emerald-core/15 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-emerald-glow ring-1 ring-emerald-core/40"
                data-badge="verified"
              >
                {t("sqr.badge.verified")}
              </span>
            )}
          </div>
          <h3 className="mt-3 font-display text-xl font-bold text-pearl">
            {isHostAttested ? t("sqr.confirmed.hostTitle") : t("sqr.confirmed.title")}
          </h3>
          <p className="mt-2 text-sm text-mist">
            {isHostAttested ? t("sqr.confirmed.hostSub") : t("sqr.confirmed.sub")}
          </p>
        </PassFrame>
        <XpCelebration open={celebrate} onDone={() => setCelebrate(false)} />
      </>
    );
  }

  if (!data.unlocked) {
    return (
      <LockedPass
        reason={data.reason as any}
        onRefresh={() => {
          track("pending_status_refresh", {
            session_id: sessionId,
            reason: data.reason,
            __dedupe_key: `${sessionId}:${data.reason ?? "unknown"}`,
            __dedupe_ms: 2000,
          });
          attemptRef.current = 0;
          refetch();
          qc.invalidateQueries({ queryKey: ["session", sessionId] });
        }}
        isFetching={isFetching}
      />
    );
  }

  // Spec 017 FR-017-26: joined, but the rotating QR only exists inside the
  // check-in window (30 min before kickoff → end). Say when it opens instead
  // of rendering an empty, forever-refreshing credential.
  const win = (data as any).checkin_window as "open" | "not_yet" | "closed" | undefined;
  if (!data.payload && win && win !== "open") {
    return <CheckinWindowPass state={win} opensAt={(data as any).checkin_opens_at ?? null} />;
  }
  if (!data.payload) {
    return (
      <PassFrame tone="emerald">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-glow" />
        <p className="mt-4 text-sm text-mist">
          {(data as any).mint_error ? t("sqr.issuingError") : t("sqr.issuing")}
        </p>
        <button
          type="button"
          onClick={() => refetch()}
          className="tap-44 mt-4 inline-flex items-center gap-2 rounded-full border border-emerald-core/40 px-4 py-2 text-xs font-bold uppercase tracking-[0.18em] text-emerald-glow"
        >
          <RefreshCw className="h-3.5 w-3.5" /> {t("sqr.tryAgain")}
        </button>
      </PassFrame>
    );
  }

  return (
    <UnlockedPass
      sessionId={sessionId}
      payload={data.payload!}
      challengeId={(data as any).challenge_id ?? null}
      issuedAt={(data as any).issued_at}
      expiresAt={(data as any).expires_at}
      ttlSec={(data as any).ttl_sec ?? 30}
      isFetching={isFetching}
      onRefresh={() => refetch()}
    />
  );
}

type LocationState =
  | { status: "requesting" }
  | { status: "granted"; coords: GeoCoords }
  | { status: "denied" }
  | { status: "unavailable" };

function UnlockedPass({
  sessionId,
  payload,
  challengeId,
  issuedAt,
  expiresAt,
  ttlSec,
  isFetching,
  onRefresh,
}: {
  sessionId: string;
  payload: string;
  challengeId: string | null;
  issuedAt: number;
  expiresAt: number;
  ttlSec: number;
  isFetching: boolean;
  onRefresh: () => void;
}) {
  const { t } = useI18n();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [online, setOnline] = useState(typeof navigator !== "undefined" ? navigator.onLine : true);
  const reduced = prefersReducedMotion();

  // ── T051 location: one-line reason, then best-of-3 ≤ 8 s. Coordinates are
  // sent ONLY through the presence RPC and are never held beyond the request.
  const [loc, setLoc] = useState<LocationState>({ status: "requesting" });
  useEffect(() => {
    let cancelled = false;
    void requestBestLocation().then((r) => {
      if (cancelled) return;
      if (r.status === "granted") setLoc({ status: "granted", coords: r.coords });
      else if (r.status === "denied") setLoc({ status: "denied" });
      else setLoc({ status: "unavailable" });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const coords = loc.status === "granted" ? loc.coords : null;
  const ping = usePresencePingCallback(supabase, { sessionId, coords });
  // Presence ping every 10 s while visible; paused entirely when hidden.
  usePresencePings({ enabled: !!coords, ping });

  useEffect(() => {
    if (!canvasRef.current) return;
    setReady(false);
    QRCode.toCanvas(canvasRef.current, payload, {
      width: 240,
      margin: 1,
      color: { dark: "#0a0a0a", light: "#f5f5f5" },
      errorCorrectionLevel: "H",
    }).then(() => setReady(true));
  }, [payload]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      clearInterval(t);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // 6-character backup code the host can read out and type in (FR-G08).
  const backupCode = useMemo(
    () => deriveBackupCode(challengeId ?? parseChallengePayload(payload).challengeId ?? payload),
    [challengeId, payload],
  );

  // aria-live: announce each code refresh (T051).
  const [announcement, setAnnouncement] = useState(() => t("sqr.preparingAnnouncement"));
  useEffect(() => {
    if (!backupCode) return;
    setAnnouncement(t("sqr.announceNewCode", { code: backupCode }));
  }, [backupCode]);

  const remainMs = Math.max(0, expiresAt - now);
  const remainSec = Math.ceil(remainMs / 1000);
  const pct = Math.max(0, Math.min(1, remainMs / (ttlSec * 1000)));
  const expired = remainMs <= 0;
  const scanReady = ready && online && !expired && !isFetching;
  const locKnown = loc.status === "granted";
  const RING = 2 * Math.PI * 52;

  return (
    <PassFrame tone="emerald" reduced={reduced}>
      <p className="text-[10px] font-bold uppercase tracking-[0.32em] text-emerald-glow">
        {t("sqr.eyebrow")}
      </p>
      <p className="mt-1 max-w-[28ch] text-center text-xs text-mist">{t("sqr.passSub")}</p>

      {/* Location priming reason + result (T051 / FR-G02). */}
      <div
        className="mt-4 w-full max-w-[300px] rounded-2xl border border-border bg-black/30 p-3 text-left"
        data-testid="location-status"
      >
        {locKnown ? (
          <p className="flex items-center gap-2 text-[11px] text-emerald-glow">
            <MapPin className="h-3.5 w-3.5 shrink-0" /> {t("sqr.locSharedDetail")}
          </p>
        ) : loc.status === "requesting" ? (
          <p className="flex items-start gap-2 text-[11px] text-mist">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow" />
            <span>{t("sqr.locConfirm")}</span>
          </p>
        ) : (
          <p
            className="flex items-start gap-2 text-[11px] text-gold"
            data-testid="host-will-confirm"
          >
            <MapPinOff className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{t("sqr.locOffDetail")}</span>
          </p>
        )}
      </div>

      <div className="relative mt-5">
        {!reduced && (
          <motion.div
            aria-hidden
            data-testid="pass-motion"
            className="absolute -inset-3 rounded-[2rem]"
            animate={{ opacity: expired ? 0.15 : [0.4, 0.8, 0.4] }}
            transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
            style={{
              background:
                "conic-gradient(from 0deg, oklch(0.78 0.16 160) 0%, transparent 25%, oklch(0.85 0.14 80) 50%, transparent 75%, oklch(0.78 0.16 160) 100%)",
              filter: "blur(14px)",
            }}
          />
        )}
        {!reduced && (
          <motion.div
            aria-hidden
            className="absolute -inset-3 rounded-[2rem] border border-emerald-glow/40"
            animate={{ rotate: 360 }}
            transition={{ duration: 24, repeat: Infinity, ease: "linear" }}
          />
        )}
        <div className="relative rounded-3xl bg-pearl p-5 shadow-elegant">
          <canvas
            ref={canvasRef}
            className={`${ready ? "" : "opacity-0"} transition-opacity ${expired ? "opacity-30 blur-[2px]" : ""}`}
          />
          {/* Scan line overlay */}
          {!expired && !reduced && (
            <motion.div
              aria-hidden
              className="pointer-events-none absolute inset-x-5 top-5 h-[240px] overflow-hidden rounded-xl"
            >
              <motion.div
                className="h-[2px] w-full"
                style={{
                  background:
                    "linear-gradient(90deg, transparent, oklch(0.78 0.16 160 / 0.7), transparent)",
                  boxShadow: "0 0 12px oklch(0.78 0.16 160)",
                }}
                animate={{ y: [0, 240, 0] }}
                transition={{ duration: 3.6, repeat: Infinity, ease: "easeInOut" }}
              />
            </motion.div>
          )}
          {expired && (
            <button
              onClick={onRefresh}
              className="absolute inset-0 grid place-items-center rounded-3xl bg-pearl/80"
            >
              <span className="flex items-center gap-2 rounded-full bg-onyx px-4 py-2 text-[10px] font-bold uppercase tracking-[0.24em] text-emerald-glow">
                <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
                {t("sqr.refreshCredential")}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* ───── Countdown ring + live status */}
      <div className="mt-5 flex w-full max-w-[280px] items-center gap-4">
        <div className="relative shrink-0" data-testid="countdown-ring">
          <svg viewBox="0 0 120 120" className="h-20 w-20 -rotate-90" aria-hidden>
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke="oklch(0.3 0 0)"
              strokeWidth="8"
            />
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke={expired ? "oklch(0.6 0.2 25)" : "oklch(0.78 0.16 160)"}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={RING}
              strokeDashoffset={RING * (1 - pct)}
            />
          </svg>
          <span
            className={`absolute inset-0 grid place-items-center font-display text-sm font-bold ${
              expired ? "text-destructive" : "text-emerald-glow"
            }`}
          >
            {expired ? "0s" : `${remainSec}s`}
          </span>
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-mist">
            {expired ? t("sqr.refreshingCredential") : t("sqr.rotatesIn", { sec: remainSec })}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusPill
              ok={scanReady}
              okLabel={t("sqr.liveReady")}
              badLabel={expired ? t("sqr.refreshingShort") : t("sqr.preparingShort")}
            />
            <StatusPill
              ok={online}
              okIcon={<Wifi className="h-3 w-3" />}
              badIcon={<WifiOff className="h-3 w-3" />}
              okLabel={t("sqr.online")}
              badLabel={t("sqr.offline")}
            />
            <StatusPill ok={locKnown} okLabel={t("sqr.locationShared")} badLabel={t("sqr.locationOff")} />
          </div>
        </div>
      </div>

      {/* 6-character backup code — the host can read this out and type it. */}
      <div
        className="mt-4 w-full max-w-[280px] rounded-2xl border border-border bg-black/30 p-3"
        data-testid="backup-code"
      >
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
          <KeyRound className="h-3 w-3" /> {t("sqr.backupLabel")}
        </p>
        <p
          className="mt-1 font-mono text-2xl font-bold tracking-[0.3em] text-pearl"
          dir="ltr"
          aria-label={backupCode ? t("sqr.backupAria", { code: backupCode }) : t("sqr.backupNotReady")}
        >
          {backupCode ? `${backupCode.slice(0, 3)} ${backupCode.slice(3)}` : "··· ···"}
        </p>
        <p className="mt-1 text-[10px] text-mist">{t("sqr.backupHint")}</p>
      </div>

      {/* aria-live announcement for each code refresh (FR-G08 / T051). */}
      <p
        role="status"
        aria-live="polite"
        data-testid="pass-live"
        className="mt-3 text-[10px] uppercase tracking-[0.22em] text-mist"
      >
        {announcement}
      </p>

      <p className="mt-3 flex items-center gap-1.5 text-[10px] uppercase tracking-[0.22em] text-mist">
        <ShieldCheck className="h-3 w-3" /> {t("sqr.secureNote")}
      </p>
    </PassFrame>
  );
}

function StatusPill({
  ok,
  okLabel,
  badLabel,
  okIcon,
  badIcon,
}: {
  ok: boolean;
  okLabel: string;
  badLabel: string;
  okIcon?: React.ReactNode;
  badIcon?: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] ${
        ok ? "bg-emerald-core/15 text-emerald-glow" : "bg-destructive/15 text-destructive"
      }`}
    >
      {ok
        ? (okIcon ?? (
            <motion.span
              className="h-1.5 w-1.5 rounded-full bg-emerald-glow"
              animate={{ opacity: [1, 0.3, 1] }}
              transition={{ duration: 1.4, repeat: Infinity }}
            />
          ))
        : (badIcon ?? <span className="h-1.5 w-1.5 rounded-full bg-destructive" />)}
      {ok ? okLabel : badLabel}
    </span>
  );
}

function CheckinWindowPass({ state, opensAt }: { state: "not_yet" | "closed"; opensAt: number | null }) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (state === "closed") {
    return (
      <PassFrame tone="emerald">
        <Clock className="h-8 w-8 text-mist" />
        <h3 className="mt-4 font-display text-lg font-bold text-pearl">{t("sqr.window.closedTitle")}</h3>
        <p className="mt-2 max-w-[30ch] text-center text-sm text-mist">{t("sqr.window.closedSub")}</p>
      </PassFrame>
    );
  }
  const ms = Math.max(0, (opensAt ?? now) - now);
  const h = Math.floor(ms / 3600_000);
  const m = Math.floor((ms % 3600_000) / 60_000);
  const sec = Math.floor((ms % 60_000) / 1000);
  const when = opensAt
    ? new Date(opensAt).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })
    : "";
  return (
    <PassFrame tone="emerald">
      <div className="grid h-16 w-16 place-items-center rounded-full bg-emerald-core/15">
        <ShieldCheck className="h-8 w-8 text-emerald-glow" />
      </div>
      <p className="mt-4 text-[10px] font-bold uppercase tracking-[0.32em] text-emerald-glow">{t("sqr.window.youreIn")}</p>
      <h3 className="mt-1 font-display text-lg font-bold text-pearl">{t("sqr.window.title")}</h3>
      <p className="mt-2 text-sm text-mist" data-testid="checkin-opens-at">
        {t("sqr.window.opens", { when })}
      </p>
      <p className="mt-3 font-mono text-2xl font-bold tabular-nums text-pearl" aria-live="polite">
        {h > 0 ? `${h}h ` : ""}
        {String(m).padStart(2, "0")}m {String(sec).padStart(2, "0")}s
      </p>
      <p className="mt-3 max-w-[30ch] text-center text-xs text-mist">{t("sqr.window.hint")}</p>
    </PassFrame>
  );
}

function LockedPass({
  reason,
  onRefresh,
  isFetching,
}: {
  reason: "no_payment" | "pending_payment" | "pay_at_venue_pending" | "waitlist";
  onRefresh?: () => void;
  isFetching?: boolean;
}) {
  const { t } = useI18n();
  const copy = {
    no_payment: {
      title: t("sqr.locked.noPayment.title"),
      sub: t("sqr.locked.noPayment.sub"),
      icon: Lock,
    },
    pending_payment: {
      title: t("sqr.locked.pendingPayment.title"),
      sub: t("sqr.locked.pendingPayment.sub"),
      icon: Clock,
    },
    pay_at_venue_pending: {
      title: t("sqr.locked.venuePending.title"),
      sub: t("sqr.locked.venuePending.sub"),
      icon: Clock,
    },
    waitlist: {
      title: t("sqr.locked.waitlist.title"),
      sub: t("sqr.locked.waitlist.sub"),
      icon: Clock,
    },
  }[reason];
  const Icon = copy.icon;

  return (
    <PassFrame tone="gold">
      <div className="grid h-20 w-20 place-items-center rounded-full bg-gold/15">
        <Icon className="h-9 w-9 text-gold" />
      </div>
      <p className="mt-5 text-[10px] font-bold uppercase tracking-[0.32em] text-gold">
        {t("sqr.locked.eyebrow")}
      </p>
      <h3 className="mt-2 font-display text-xl font-bold text-pearl">{copy.title}</h3>
      <p className="mt-2 max-w-[32ch] text-center text-sm text-mist">{copy.sub}</p>
      <p className="mt-4 flex items-center gap-1.5 text-[10px] uppercase tracking-[0.22em] text-mist">
        <motion.span
          className="h-1.5 w-1.5 rounded-full bg-gold"
          animate={{ opacity: [1, 0.3, 1] }}
          transition={{ duration: 1.6, repeat: Infinity }}
        />
        {t("sqr.locked.autoRefresh")}
      </p>
      {onRefresh && reason !== "no_payment" && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={isFetching}
          className="mt-4 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-4 py-2 text-[10px] font-bold uppercase tracking-[0.24em] text-gold transition hover:bg-gold/20 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          {isFetching ? t("sqr.checking") : t("sqr.refreshStatus")}
        </button>
      )}
    </PassFrame>
  );
}

function PassFrame({
  tone,
  children,
  reduced,
}: {
  tone: "emerald" | "gold";
  children: React.ReactNode;
  reduced?: boolean;
}) {
  const accent = tone === "emerald" ? "oklch(0.62 0.16 160)" : "oklch(0.78 0.13 80)";
  return (
    <div
      data-reduced-motion={reduced ? "true" : "false"}
      className="relative overflow-hidden rounded-3xl border border-border bg-gradient-onyx p-6 shadow-elegant"
    >
      <div
        aria-hidden
        className="absolute inset-0 opacity-60"
        style={{
          background: `radial-gradient(70% 50% at 50% -10%, ${accent}33, transparent 70%)`,
        }}
      />
      <div className="relative flex flex-col items-center text-center">{children}</div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// 015 T052 — shared attendance decision surfaces.
//
// These live here (rather than a new file) because T051/T052 are scoped to
// this component + presence.ts; the scanner route and host console import
// them so a scan's decision renders identically everywhere.
// ═══════════════════════════════════════════════════════════════════════════

const DECISION_TONE: Record<
  "accept" | "review" | "reject",
  { ring: string; chip: string; icon: typeof CheckCircle2 }
> = {
  accept: {
    ring: "border-emerald-core/40",
    chip: "bg-emerald-core/20 text-emerald-glow",
    icon: CheckCircle2,
  },
  review: {
    ring: "border-[var(--border-active-gold)]",
    chip: "bg-gold/15 text-gold",
    icon: ShieldAlert,
  },
  reject: {
    ring: "border-destructive/40",
    chip: "bg-destructive/15 text-destructive",
    icon: MapPinOff,
  },
};

/** Accepted / Needs review / Rejected chip with the server's plain reasons. */
export function AttendanceDecisionChip({
  decision,
  reasons,
  confidence,
}: {
  decision: string | null | undefined;
  reasons?: unknown;
  confidence?: number | null;
}) {
  const { t } = useI18n();
  const chip = decisionChip(decision);
  const tone = DECISION_TONE[chip.tone];
  const Icon = tone.icon;
  const lines = attendanceReasonKeys(reasons);
  return (
    <div
      className={`rounded-2xl border bg-gradient-onyx p-3 ${tone.ring}`}
      data-testid="attendance-decision"
      data-decision={chip.tone}
    >
      <div className="flex items-center gap-3">
        <div className={`grid h-10 w-10 place-items-center rounded-full ${tone.chip}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className={`text-[11px] font-bold uppercase tracking-[0.22em] ${tone.chip.split(" ")[1]}`}>
            {t(chip.labelKey)}
          </p>
          {typeof confidence === "number" && (
            <p className="text-[10px] uppercase tracking-[0.18em] text-mist">
              {t("sqr.confidence", { confidence })}
            </p>
          )}
        </div>
      </div>
      {lines.length > 0 && (
        <ul className="mt-2 space-y-0.5 pl-1">
          {lines.map((l) => (
            <li key={l} className="text-[11px] text-mist">
              · {t(l)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type ReviewProof = {
  id: string;
  user_id?: string;
  kind?: string;
  confidence?: number;
  reasons?: string[];
  signals?: unknown;
  anomaly?: boolean;
  created_at?: string;
  player?: { display_name?: string | null; username?: string | null } | null;
};

/**
 * Host review queue: confirm/deny `review` proofs via resolve_attendance_review.
 * A confirm is DISABLED (and replaced with "Admin review") when the proof is
 * anomaly-flagged — only an admin can decide those (FR-G04).
 */
export function AttendanceReviewQueue({ sessionId }: { sessionId: string }) {
  const { t } = useI18n();
  const listFn = useServerFn(listAttendanceReviews);
  const resolveFn = useServerFn(resolveAttendanceReview);
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["attendance-reviews", sessionId],
    queryFn: () => listFn({ data: { session_id: sessionId } }),
    refetchInterval: 30_000,
    retry: false,
  });
  const [busyId, setBusyId] = useState<string | null>(null);

  const items: ReviewProof[] = (data as any)?.items ?? [];

  async function decide(proof: ReviewProof, approve: boolean) {
    setBusyId(proof.id);
    try {
      await resolveFn({ data: { proof_id: proof.id, approve, note: null } });
      toast.success(approve ? t("sqr.review.confirmedToast") : t("sqr.review.deniedToast"));
      qc.invalidateQueries({ queryKey: ["attendance-reviews", sessionId] });
      qc.invalidateQueries({ queryKey: ["host-dashboard", sessionId] });
    } catch (e: any) {
      toast.error(e?.message ?? t("sqr.review.updateError"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div
      className="rounded-2xl border border-[var(--border-active-gold)] bg-card p-4"
      data-testid="attendance-review-queue"
    >
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
          {t("sqr.review.title")}
        </p>
        <span className="text-[10px] uppercase tracking-[0.22em] text-mist">
          {t("sqr.review.waiting", { count: items.length })}
        </span>
      </div>

      {isLoading ? (
        <p className="mt-3 text-[12px] text-mist">{t("sqr.review.loading")}</p>
      ) : error ? (
        <p className="mt-3 text-[12px] text-destructive" role="alert">
          {(error as any)?.message ?? t("sqr.review.loadError")}
        </p>
      ) : items.length === 0 ? (
        <p className="mt-3 text-[12px] text-mist">{t("sqr.review.empty")}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.map((p) => {
            const chip = decisionChip("review");
            const canConfirm = canHostResolveReview(p);
            const lines = attendanceReasonKeys(p.reasons);
            return (
              <li
                key={p.id}
                className={`rounded-xl border p-3 ${
                  p.anomaly ? "border-destructive/40 bg-destructive/5" : "border-border bg-black/30"
                }`}
                data-testid="review-item"
                data-anomaly={p.anomaly ? "true" : "false"}
              >
                <div className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 truncate font-display text-sm font-bold text-pearl">
                    {p.player?.display_name ?? p.player?.username ?? t("sqr.review.playerFallback")}
                  </p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] ${chip.tone === "review" ? "bg-gold/15 text-gold" : ""}`}
                  >
                    {t(chip.labelKey)}
                  </span>
                </div>
                {p.kind === "host_player_code" && (
                  <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                    {t("sqr.review.hostCode")}
                  </p>
                )}
                {lines.length > 0 && (
                  <p className="mt-1 text-[11px] text-mist">{lines.map((l) => t(l)).join(" · ")}</p>
                )}
                {p.anomaly ? (
                  <div className="mt-2 flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-destructive">
                      <ShieldAlert className="h-3 w-3" /> {t("sqr.review.adminReview")}
                    </span>
                    <button
                      type="button"
                      disabled
                      aria-disabled="true"
                      data-testid="confirm-disabled"
                      className="rounded-full border border-border bg-black/30 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-mist opacity-50"
                    >
                      {t("sqr.review.confirm")}
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => decide(p, true)}
                      disabled={busyId === p.id}
                      data-testid="confirm-review"
                      className="rounded-full bg-gradient-emerald px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-onyx disabled:opacity-50"
                    >
                      {busyId === p.id ? t("sqr.review.saving") : t("sqr.review.confirm")}
                    </button>
                    <button
                      type="button"
                      onClick={() => decide(p, false)}
                      disabled={busyId === p.id}
                      data-testid="deny-review"
                      className="rounded-full border border-border bg-black/30 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-mist disabled:opacity-50"
                    >
                      {t("sqr.review.deny")}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
