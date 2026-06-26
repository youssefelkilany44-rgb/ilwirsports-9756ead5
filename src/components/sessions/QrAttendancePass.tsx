import { useEffect, useRef, useState } from "react";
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
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMyAttendancePass } from "@/lib/attendance.functions";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { useUserId } from "@/hooks/use-user-id";
import { XpCelebration } from "./XpCelebration";
import { track, trackOnce } from "@/lib/analytics";
import { toast } from "sonner";

/**
 * Cinematic QR Attendance Pass with live security indicators:
 * - rotating short-lived credential (TTL countdown)
 * - validation state (locked / pending / live / confirmed)
 * - scan-readiness indicator + network status
 * - realtime updates from participant_payments and session_participants
 * - triggers XP celebration the moment status flips to "attended"
 */
export function QrAttendancePass({ sessionId }: { sessionId: string }) {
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
      if (d.unlocked || d.attended) {
        attemptRef.current = 0;
        return 15_000;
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
      firedXpRef.current = true;
      setCelebrate(true);
      // Visible confirmation the SCAN→attended flip succeeded — the player
      // gets the cinematic XP burst, plus a toast so the host (looking at
      // the same screen during scan) sees the check-in confirmation too.
      try { toast.success("✓ Checked in — marked attended"); } catch {/* */}
      trackOnce(`xp_granted:${sessionId}`, "xp_granted", {
        session_id: sessionId,
        source: "attendance",
        amount: 20,
      });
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
    return (
      <>
        <PassFrame tone="emerald">
          <div className="grid h-20 w-20 place-items-center rounded-full bg-emerald-core/20">
            <CheckCircle2 className="h-10 w-10 text-emerald-glow" />
          </div>
          <h3 className="mt-5 font-display text-xl font-bold text-pearl">
            Attendance confirmed
          </h3>
          <p className="mt-2 text-sm text-mist">Barakah maintained. XP secured.</p>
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

  return (
    <UnlockedPass
      payload={data.payload!}
      issuedAt={(data as any).issued_at}
      expiresAt={(data as any).expires_at}
      ttlSec={(data as any).ttl_sec ?? 60}
      isFetching={isFetching}
      onRefresh={() => refetch()}
    />
  );
}

function UnlockedPass({
  payload,
  issuedAt,
  expiresAt,
  ttlSec,
  isFetching,
  onRefresh,
}: {
  payload: string;
  issuedAt: number;
  expiresAt: number;
  ttlSec: number;
  isFetching: boolean;
  onRefresh: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [online, setOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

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

  const remainMs = Math.max(0, expiresAt - now);
  const remainSec = Math.ceil(remainMs / 1000);
  const pct = Math.max(0, Math.min(1, remainMs / (ttlSec * 1000)));
  const expired = remainMs <= 0;
  const scanReady = ready && online && !expired && !isFetching;

  return (
    <PassFrame tone="emerald">
      <p className="text-[10px] font-bold uppercase tracking-[0.32em] text-emerald-glow">
        QR Attendance Pass
      </p>
      <p className="mt-1 max-w-[28ch] text-center text-xs text-mist">
        Scan upon arrival to confirm attendance, unlock XP rewards, and continue your Barakah streak.
      </p>

      <div className="relative mt-5">
        <motion.div
          aria-hidden
          className="absolute -inset-3 rounded-[2rem]"
          animate={{ opacity: expired ? 0.15 : [0.4, 0.8, 0.4] }}
          transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
          style={{
            background:
              "conic-gradient(from 0deg, oklch(0.78 0.16 160) 0%, transparent 25%, oklch(0.85 0.14 80) 50%, transparent 75%, oklch(0.78 0.16 160) 100%)",
            filter: "blur(14px)",
          }}
        />
        <motion.div
          aria-hidden
          className="absolute -inset-3 rounded-[2rem] border border-emerald-glow/40"
          animate={{ rotate: 360 }}
          transition={{ duration: 24, repeat: Infinity, ease: "linear" }}
        />
        <div className="relative rounded-3xl bg-pearl p-5 shadow-elegant">
          <canvas
            ref={canvasRef}
            className={`${ready ? "" : "opacity-0"} transition-opacity ${expired ? "opacity-30 blur-[2px]" : ""}`}
          />
          {/* Scan line overlay */}
          {!expired && (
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
                Refresh credential
              </span>
            </button>
          )}
        </div>
      </div>

      {/* ───── Live security indicators */}
      <div className="mt-5 w-full max-w-[280px] space-y-3">
        {/* Countdown bar */}
        <div>
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.24em]">
            <span className="text-mist">Credential</span>
            <span className={expired ? "text-destructive" : "text-emerald-glow"}>
              {expired ? "Expired" : `Rotates in ${remainSec}s`}
            </span>
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-onyx">
            <motion.div
              className="h-full rounded-full"
              style={{
                background: expired
                  ? "oklch(0.6 0.2 25)"
                  : "linear-gradient(90deg, oklch(0.78 0.16 160), oklch(0.85 0.14 80))",
              }}
              animate={{ width: `${pct * 100}%` }}
              transition={{ duration: 0.4, ease: "linear" }}
            />
          </div>
        </div>

        {/* Status pills */}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <StatusPill
            ok={scanReady}
            okLabel="Live · ready to scan"
            badLabel={expired ? "Refreshing…" : "Preparing…"}
          />
          <StatusPill
            ok={online}
            okIcon={<Wifi className="h-3 w-3" />}
            badIcon={<WifiOff className="h-3 w-3" />}
            okLabel="Online"
            badLabel="Offline"
          />
          <StatusPill
            ok={!expired && ready}
            okLabel="Validated"
            badLabel="Re-issuing"
          />
        </div>
      </div>

      <p className="mt-3 flex items-center gap-1.5 text-[10px] uppercase tracking-[0.22em] text-mist">
        <ShieldCheck className="h-3 w-3" /> Secure rotating credential — do not screenshot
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
        ok
          ? "bg-emerald-core/15 text-emerald-glow"
          : "bg-destructive/15 text-destructive"
      }`}
    >
      {ok ? (
        okIcon ?? (
          <motion.span
            className="h-1.5 w-1.5 rounded-full bg-emerald-glow"
            animate={{ opacity: [1, 0.3, 1] }}
            transition={{ duration: 1.4, repeat: Infinity }}
          />
        )
      ) : (
        badIcon ?? <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
      )}
      {ok ? okLabel : badLabel}
    </span>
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
  const copy = {
    no_payment: {
      title: "Choose a payment method",
      sub: "Select Upload Receipt or Pay at Venue below to lock your spot and unlock the QR pass.",
      icon: Lock,
    },
    pending_payment: {
      title: "Awaiting host approval",
      sub: "Your receipt is in. The host usually responds within an hour — your QR unlocks the moment they approve.",
      icon: Clock,
    },
    pay_at_venue_pending: {
      title: "Awaiting venue payment",
      sub: "Your QR Attendance Pass unlocks once the host confirms your payment at the venue.",
      icon: Clock,
    },
    waitlist: {
      title: "You're on the waitlist",
      sub: "Your QR pass unlocks the moment a spot opens up and you're moved to confirmed.",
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
        Pass locked
      </p>
      <h3 className="mt-2 font-display text-xl font-bold text-pearl">{copy.title}</h3>
      <p className="mt-2 max-w-[32ch] text-center text-sm text-mist">{copy.sub}</p>
      <p className="mt-4 flex items-center gap-1.5 text-[10px] uppercase tracking-[0.22em] text-mist">
        <motion.span
          className="h-1.5 w-1.5 rounded-full bg-gold"
          animate={{ opacity: [1, 0.3, 1] }}
          transition={{ duration: 1.6, repeat: Infinity }}
        />
        Listening for approval in realtime
      </p>
      {onRefresh && reason !== "no_payment" && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={isFetching}
          className="mt-4 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-4 py-2 text-[10px] font-bold uppercase tracking-[0.24em] text-gold transition hover:bg-gold/20 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          {isFetching ? "Checking…" : "Refresh status"}
        </button>
      )}
    </PassFrame>
  );
}

function PassFrame({
  tone,
  children,
}: {
  tone: "emerald" | "gold";
  children: React.ReactNode;
}) {
  const accent = tone === "emerald" ? "oklch(0.62 0.16 160)" : "oklch(0.78 0.13 80)";
  return (
    <div className="relative overflow-hidden rounded-3xl border border-border bg-gradient-onyx p-6 shadow-elegant">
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
