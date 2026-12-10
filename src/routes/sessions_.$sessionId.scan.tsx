import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  AlertCircle,
  Keyboard,
  Lock,
  Clock,
  ShieldAlert,
  UserX,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { requireAuthClient, getClientUserId } from "@/lib/require-auth-client";
import { coHostCan } from "@/lib/sessions/co-host-authority";
import {
  scanAttendance,
  lookupParticipantForScan,
  checkinWithRotatingCode,
  getSessionCheckinCode,
  hostCheckInWithPlayerCode,
  hostUndoPlayerCodeCheckin,
} from "@/lib/attendance.functions";
import { AttendanceDecisionChip } from "@/components/sessions/QrAttendancePass";
import { requestBestLocation, type GeoCoords } from "@/lib/attendance/presence";
import { XpCelebration } from "@/components/sessions/XpCelebration";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/sessions_/$sessionId/scan")({
  // Gated on the browser session (localStorage): render on the client, or a
  // direct load / deep link redirects a signed-in host to /login (2026-10-12).
  ssr: false,
  beforeLoad: async ({ params }) => {
    await requireAuthClient();
    const uid = getClientUserId();
    if (!uid) throw redirect({ to: "/login" });
    // P1-3(c): the scanner is a host-or-active-co-host surface, matching the
    // consume RPC's host_scan authority and the app's isAuthorizedScanner
    // (host OR active session_co_hosts row with check_in). The RPC re-checks
    // authority under row locks, so this gate is UX routing, not trust.
    const { data: session } = await supabase
      .from("sessions")
      .select("host_id")
      .eq("id", params.sessionId)
      .maybeSingle();
    if (!session) {
      throw redirect({ to: "/sessions/$sessionId", params: { sessionId: params.sessionId } });
    }
    if (session.host_id !== uid) {
      // DEF-06 route/server parity: the server authority (isAuthorizedScanner
      // + consume RPC) admits an active co-host only while the co-host
      // allowlist still permits `check_in`. The page gate must apply the same
      // rule — otherwise a future allowlist change would admit co-hosts to a
      // scanner UI whose scans the server then refuses.
      if (!coHostCan("check_in")) {
        throw redirect({ to: "/sessions/$sessionId", params: { sessionId: params.sessionId } });
      }
      const { data: cohost } = await supabase
        .from("session_co_hosts")
        .select("user_id")
        .eq("session_id", params.sessionId)
        .eq("user_id", uid)
        .is("revoked_at", null)
        .maybeSingle();
      if (!cohost) {
        throw redirect({ to: "/sessions/$sessionId", params: { sessionId: params.sessionId } });
      }
    }
  },
  head: () => ({ meta: [{ title: "Attendance Scanner — ILWIR" }] }),
  component: ScannerPage,
});

type ScanReason =
  | "ok"
  | "found"
  | "already"
  | "invalid_qr"
  | "needs_qr"
  | "wrong_session"
  | "not_host"
  | "not_found"
  | "not_unlocked"
  | "rate_limited"
  | "session_cancelled"
  | "session_ended"
  | "permission_denied"
  | "camera_unavailable"
  | "unknown";

type ScanEntry = {
  id: number;
  at: number;
  reason: ScanReason;
  name: string;
  message?: string;
};

function classifyError(msg: string): { reason: ScanReason; copy: string } {
  const m = (msg || "").toLowerCase();
  if (m.includes("session cancelled"))
    return {
      reason: "session_cancelled",
      copy: "Session is cancelled — scanning disabled.",
    };
  if (m.includes("session ended"))
    return {
      reason: "session_ended",
      copy: "Session has ended — scanning closed.",
    };
  if (m.includes("invalid qr"))
    return { reason: "invalid_qr", copy: "QR not recognised — try again." };
  if (m.includes("different session"))
    return {
      reason: "wrong_session",
      copy: "This QR belongs to another session.",
    };
  if (m.includes("not the host")) return { reason: "not_host", copy: "Only the host can scan." };
  if (m.includes("participant not found"))
    return {
      reason: "not_found",
      copy: "Player isn't on this session's roster.",
    };
  if (m.includes("not unlocked"))
    return {
      reason: "not_unlocked",
      copy: "Player still pending payment or waitlist approval.",
    };
  // Challenge-authority reasons: the credential is stale, spent, or absent.
  // The fix is always on the player's device (refresh the pass) — never a
  // bare-ID retry, which the server refuses for mutations.
  if (m.includes("already used"))
    return {
      reason: "unknown",
      copy: "This QR was already used — ask the player to refresh their attendance pass.",
    };
  if (m.includes("expired — ask the player"))
    return {
      reason: "unknown",
      copy: "This QR expired — ask the player to refresh their attendance pass.",
    };
  if (m.includes("alone cannot verify") || m.includes("no live verification credential"))
    return {
      reason: "unknown",
      copy:
        "A participant ID alone cannot verify attendance — scan the player's live QR or use host-attested check-in.",
    };
  return { reason: "unknown", copy: msg || "Scan failed" };
}

function classifyCameraError(err: any): {
  reason: ScanReason;
  copy: string;
} {
  const name = err?.name ?? "";
  const msg = String(err?.message ?? "").toLowerCase();
  if (
    name === "NotAllowedError" ||
    name === "PermissionDeniedError" ||
    msg.includes("permission") ||
    msg.includes("denied")
  ) {
    return {
      reason: "permission_denied",
      copy: "Camera permission denied. Enable camera access in your browser settings, or use manual entry below.",
    };
  }
  if (
    name === "NotFoundError" ||
    name === "DevicesNotFoundError" ||
    msg.includes("no camera") ||
    msg.includes("not found")
  ) {
    return {
      reason: "camera_unavailable",
      copy: "No camera found on this device. Use manual entry below.",
    };
  }
  return {
    reason: "camera_unavailable",
    copy: err?.message ?? "Could not start camera. Use manual entry below to mark attendance.",
  };
}

function reasonStyle(reason: ScanReason) {
  switch (reason) {
    case "ok":
      return {
        icon: CheckCircle2,
        ring: "border-emerald-core/40",
        accent: "text-emerald-glow",
        chipBg: "bg-emerald-core/20",
      };
    case "already":
      return {
        icon: CheckCircle2,
        ring: "border-[var(--border-active-gold)]",
        accent: "text-gold",
        chipBg: "bg-gold/15",
      };
    case "invalid_qr":
      return {
        icon: AlertCircle,
        ring: "border-destructive/40",
        accent: "text-destructive",
        chipBg: "bg-destructive/15",
      };
    case "wrong_session":
      return {
        icon: ShieldAlert,
        ring: "border-destructive/40",
        accent: "text-destructive",
        chipBg: "bg-destructive/15",
      };
    case "not_host":
      return {
        icon: Lock,
        ring: "border-destructive/40",
        accent: "text-destructive",
        chipBg: "bg-destructive/15",
      };
    case "not_found":
      return {
        icon: UserX,
        ring: "border-destructive/40",
        accent: "text-destructive",
        chipBg: "bg-destructive/15",
      };
    case "found":
      return {
        icon: CheckCircle2,
        ring: "border-emerald-core/40",
        accent: "text-emerald-glow",
        chipBg: "bg-emerald-core/20",
      };
    case "rate_limited":
      return {
        icon: Clock,
        ring: "border-[var(--border-active-gold)]",
        accent: "text-gold",
        chipBg: "bg-gold/15",
      };
    case "not_unlocked":
      return {
        icon: Clock,
        ring: "border-[var(--border-active-gold)]",
        accent: "text-gold",
        chipBg: "bg-gold/15",
      };
    case "session_cancelled":
      return {
        icon: ShieldAlert,
        ring: "border-destructive/40",
        accent: "text-destructive",
        chipBg: "bg-destructive/15",
      };
    case "session_ended":
      return {
        icon: Clock,
        ring: "border-destructive/40",
        accent: "text-destructive",
        chipBg: "bg-destructive/15",
      };
    case "permission_denied":
      return {
        icon: Lock,
        ring: "border-destructive/40",
        accent: "text-destructive",
        chipBg: "bg-destructive/15",
      };
    case "camera_unavailable":
      return {
        icon: Camera,
        ring: "border-border",
        accent: "text-mist",
        chipBg: "bg-card",
      };
    default:
      return {
        icon: AlertCircle,
        ring: "border-border",
        accent: "text-mist",
        chipBg: "bg-card",
      };
  }
}

function ScannerPage() {
  const { sessionId } = Route.useParams();
  const containerId = "ilwir-scanner";
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<{
    reason: ScanReason;
    copy: string;
  } | null>(null);
  const [history, setHistory] = useState<ScanEntry[]>([]);
  const [celebrate, setCelebrate] = useState<{ name: string } | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualValue, setManualValue] = useState("");
  const [preview, setPreview] = useState<{
    state: "idle" | "loading" | "ready";
    result?: any;
  }>({ state: "idle" });
  const [sessionState, setSessionState] = useState<{
    status: "active" | "cancelled" | "ended" | "loading";
    title?: string;
  }>({ status: "loading" });
  const lookupReq = useRef(0);
  const lastPayload = useRef<{ payload: string; at: number } | null>(null);
  const idCounter = useRef(0);
  // T052 — the scanner's own coordinates at scan time. Requested once and
  // reused; sent ONLY with the scan RPC, never persisted.
  const scannerGeoRef = useRef<GeoCoords | null>(null);
  const [lastDecision, setLastDecision] = useState<{
    decision: string;
    confidence: number;
    reasons: string[];
    name: string;
  } | null>(null);
  const [backupCode, setBackupCode] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);
  const [playerCode, setPlayerCode] = useState("");
  const [playerCodeBusy, setPlayerCodeBusy] = useState(false);
  const [playerCodePreview, setPlayerCodePreview] = useState<any>(null);
  const [playerCodeResult, setPlayerCodeResult] = useState<any>(null);
  const [backupResult, setBackupResult] = useState<{
    decision: string;
    confidence: number;
    reasons: string[];
  } | null>(null);
  const [hostCode, setHostCode] = useState<string | null>(null);

  const scan = useServerFn(scanAttendance);
  const lookup = useServerFn(lookupParticipantForScan);
  const submitBackup = useServerFn(checkinWithRotatingCode);
  const submitPlayerCode = useServerFn(hostCheckInWithPlayerCode);
  const undoPlayerCode = useServerFn(hostUndoPlayerCodeCheckin);
  const fetchHostCode = useServerFn(getSessionCheckinCode);

  // Prime the scanner's location once (best-of-3 ≤ 8 s). Denied/unavailable
  // simply means the pair-distance signal is omitted — scanning still works.
  useEffect(() => {
    let cancelled = false;
    void requestBestLocation().then((r) => {
      if (!cancelled && r.status === "granted") scannerGeoRef.current = r.coords;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // The host's rotating 6-char code, read out for the accessible fallback.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const r: any = await fetchHostCode({ data: { session_id: sessionId } });
        if (!cancelled && r?.code) setHostCode(r.code);
      } catch {
        /* host/co-host only; ignore */
      }
    };
    load();
    const t = setInterval(load, 15_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [sessionId]);

  // Load session lifecycle so we can block scanning on cancelled/ended sessions.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("sessions")
        .select("status, end_at, title")
        .eq("id", sessionId)
        .maybeSingle();
      if (cancelled) return;
      if (!data) {
        setSessionState({ status: "ended" });
        return;
      }
      const ended =
        data.status === "completed" ||
        (data.end_at && new Date(data.end_at).getTime() < Date.now());
      setSessionState({
        status: data.status === "cancelled" ? "cancelled" : ended ? "ended" : "active",
        title: data.title ?? undefined,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const scanLocked = sessionState.status === "cancelled" || sessionState.status === "ended";

  function pushEntry(entry: Omit<ScanEntry, "id" | "at">) {
    idCounter.current += 1;
    setHistory((prev) =>
      [{ id: idCounter.current, at: Date.now(), ...entry }, ...prev].slice(0, 5),
    );
  }

  async function handleDecoded(payload: string, source: "camera" | "manual" = "camera") {
    const now = Date.now();
    if (
      lastPayload.current &&
      lastPayload.current.payload === payload &&
      now - lastPayload.current.at < 3000
    )
      return;
    lastPayload.current = { payload, at: now };
    if (scanLocked) {
      const copy =
        sessionState.status === "cancelled"
          ? "Session is cancelled — scanning disabled."
          : "Session has ended — scanning closed.";
      pushEntry({
        reason: sessionState.status === "cancelled" ? "session_cancelled" : "session_ended",
        name: copy,
      });
      toast.error(copy);
      return;
    }
    try {
      const geo = scannerGeoRef.current;
      const r: any = await scan({
        data: {
          session_id: sessionId,
          payload,
          source,
          scanner_geo: geo ? { lat: geo.lat, lng: geo.lng } : null,
        },
      });
      const name = r.participant?.profiles?.display_name ?? "Player";
      const decision: string = r.decision ?? "accept";
      setLastDecision({
        decision,
        confidence: Number(r.confidence ?? 100),
        reasons: Array.isArray(r.reasons) ? r.reasons : [],
        name,
      });
      const accepted = decision === "accept";
      pushEntry({ reason: accepted ? (r.already ? "already" : "ok") : "unknown", name });
      if (accepted && !r.already) {
        setCelebrate({ name });
        toast.success(`${name} checked in`);
      } else if (accepted) {
        toast(`${name} already checked in`);
      } else {
        toast(decision === "review" ? `${name} needs review` : `${name} was rejected`);
      }
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        navigator.vibrate?.(accepted ? (r.already ? 30 : 60) : 90);
      }
    } catch (e: any) {
      const { reason, copy } = classifyError(e?.message ?? "");
      pushEntry({ reason, name: copy, message: e?.message });
      toast.error(copy);
      // If server reports lifecycle change mid-scan, reflect it in UI state.
      if (reason === "session_cancelled") setSessionState((s) => ({ ...s, status: "cancelled" }));
      if (reason === "session_ended") setSessionState((s) => ({ ...s, status: "ended" }));
    }
  }

  async function start() {
    setError(null);
    if (scanLocked) {
      const copy =
        sessionState.status === "cancelled"
          ? "Session is cancelled — scanning disabled."
          : "Session has ended — scanning closed.";
      setError({
        reason: sessionState.status === "cancelled" ? "session_cancelled" : "session_ended",
        copy,
      });
      return;
    }
    try {
      const inst = new Html5Qrcode(containerId);
      scannerRef.current = inst;
      await inst.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decoded) => {
          handleDecoded(decoded);
        },
        () => {},
      );
      setScanning(true);
    } catch (e: any) {
      const classified = classifyCameraError(e);
      setError(classified);
      setManualOpen(true);
    }
  }

  async function stop() {
    try {
      await scannerRef.current?.stop();
      scannerRef.current?.clear();
    } catch {}
    setScanning(false);
  }

  async function submitBackupCode(e: React.FormEvent) {
    e.preventDefault();
    const code = backupCode.trim().toUpperCase();
    if (code.length !== 6 || backupBusy) return;
    setBackupBusy(true);
    try {
      const geo = scannerGeoRef.current;
      const r: any = await submitBackup({
        data: {
          session_id: sessionId,
          code,
          geo: geo ? { lat: geo.lat, lng: geo.lng } : null,
        },
      });
      setBackupResult({
        decision: r?.decision ?? "reject",
        confidence: Number(r?.confidence ?? 0),
        reasons: Array.isArray(r?.reasons) ? r.reasons : [],
      });
    } catch (err: any) {
      toast.error(err?.message ?? "Could not check that code.");
    } finally {
      setBackupBusy(false);
    }
  }

  // Player's 6-character check-in code (FR-G08): step 1 previews WHO the
  // code belongs to; step 2 (Confirm) consumes it. Undo is available on the
  // result while the server-side 15-minute window is open.
  async function submitPlayerCodeFlow(e: React.FormEvent, confirm: boolean) {
    e.preventDefault();
    const code = playerCode.replace(/[^a-z0-9]/gi, "").toUpperCase();
    if (code.length !== 6 || playerCodeBusy) return;
    setPlayerCodeBusy(true);
    try {
      const r: any = await submitPlayerCode({
        data: { session_id: sessionId, code, confirm },
      });
      if (!confirm && r?.found && r?.needs_confirm) {
        setPlayerCodePreview(r);
        setPlayerCodeResult(null);
      } else {
        setPlayerCodeResult(r);
        setPlayerCodePreview(null);
        if (r?.found && r?.changed) setPlayerCode("");
      }
    } catch (err: any) {
      toast.error(err?.message ?? "Could not check that code.");
    } finally {
      setPlayerCodeBusy(false);
    }
  }

  async function undoPlayerCodeFlow(participantId: string) {
    setPlayerCodeBusy(true);
    try {
      await undoPlayerCode({ data: { participant_id: participantId } });
      toast.success("Check-in undone.");
      setPlayerCodeResult(null);
      setPlayerCodePreview(null);
    } catch (err: any) {
      toast.error(err?.message ?? "Could not undo that check-in.");
    } finally {
      setPlayerCodeBusy(false);
    }
  }

  async function submitManual(e: React.FormEvent) {
    e.preventDefault();
    const v = manualValue.trim();
    if (!v) return;
    if (preview.state === "ready" && preview.result?.ok === false) {
      // block submit when preview already says it's invalid
      toast.error(preview.result.message ?? "Invalid payload");
      return;
    }
    setManualValue("");
    setPreview({ state: "idle" });
    await handleDecoded(v, "manual");
  }

  // Debounced auto-detect + lookup as the host pastes/types a payload.
  useEffect(() => {
    const v = manualValue.trim();
    if (!manualOpen || v.length < 8) {
      setPreview({ state: "idle" });
      return;
    }
    const isUrl = /^ilwir:\/\/attend\/[0-9a-f-]{36}\/[0-9a-f-]{36}/i.test(v);
    const isUuid = /^[0-9a-f-]{36}$/i.test(v);
    const isMemberId = /^ILW-[0-9a-f]{8}$/i.test(v);
    if (!isUrl && !isUuid && !isMemberId) {
      setPreview({
        state: "ready",
        result: {
          ok: false,
          reason: "invalid_qr",
          message: "Paste a full ilwir:// URL or a participant UUID.",
        },
      });
      return;
    }
    setPreview({ state: "loading" });
    const myReq = ++lookupReq.current;
    const t = setTimeout(async () => {
      try {
        const r: any = await lookup({
          data: { session_id: sessionId, payload: v },
        });
        if (myReq !== lookupReq.current) return;
        setPreview({ state: "ready", result: r });
      } catch (err: any) {
        if (myReq !== lookupReq.current) return;
        setPreview({
          state: "ready",
          result: {
            ok: false,
            reason: "unknown",
            message: err?.message ?? "Lookup failed",
          },
        });
      }
    }, 280);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manualValue, manualOpen]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, []);

  return (
    <>
      <div className="min-h-screen bg-onyx pb-10">
        <XpCelebration
          open={!!celebrate}
          rewards={
            celebrate
              ? [
                  `${celebrate.name} earned +120 XP`,
                  "Squad attendance trust +1",
                  "Host streak protected",
                ]
              : []
          }
          onDone={() => setCelebrate(null)}
        />
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border bg-background/80 px-5 py-3 backdrop-blur">
          <BackButton fallbackTo={`/sessions/${sessionId}`} />
          <div className="flex-1">
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
              Attendance scanner
            </p>
            <h1 className="font-display text-base font-bold text-pearl">Welcome the squad</h1>
          </div>
        </header>

        <div className="px-5 pt-6">
          <div className="relative mx-auto aspect-square w-full max-w-sm overflow-hidden rounded-3xl border border-emerald-core/30 bg-black shadow-elegant">
            <div
              id={containerId}
              className="absolute inset-0 [&_video]:h-full [&_video]:w-full [&_video]:object-cover"
            />
            {!scanning && (
              <div className="absolute inset-0 grid place-items-center text-mist">
                <div className="text-center">
                  <Camera className="mx-auto h-10 w-10 text-emerald-glow" />
                  <p className="mt-3 text-xs uppercase tracking-[0.22em]">Camera idle</p>
                </div>
              </div>
            )}
            {scanning && (
              <>
                <div className="pointer-events-none absolute inset-8 rounded-2xl border-2 border-emerald-glow/70 [box-shadow:0_0_30px_oklch(0.78_0.16_160_/_0.5)_inset]" />
                <motion.div
                  className="pointer-events-none absolute inset-x-8 h-[2px]"
                  style={{
                    background:
                      "linear-gradient(90deg, transparent, oklch(0.78 0.16 160), transparent)",
                    boxShadow: "0 0 16px oklch(0.78 0.16 160)",
                  }}
                  animate={{ top: ["12%", "82%", "12%"] }}
                  transition={{
                    duration: 2.4,
                    repeat: Infinity,
                    ease: "easeInOut",
                  }}
                />
              </>
            )}
          </div>

          {scanLocked && (
            <div
              className={`mt-4 flex items-start gap-2 rounded-2xl border p-3 text-[12px] ${
                sessionState.status === "cancelled"
                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                  : "border-destructive/40 bg-destructive/10 text-destructive"
              }`}
              role="alert"
            >
              {sessionState.status === "cancelled" ? (
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <Clock className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div>
                <p className="font-bold uppercase tracking-[0.18em] text-[10px]">
                  {sessionState.status === "cancelled" ? "Session cancelled" : "Session ended"}
                </p>
                <p className="mt-0.5">Attendance scanning is closed for this session.</p>
              </div>
            </div>
          )}

          <div className="mt-5 flex items-center justify-center gap-3">
            {!scanning ? (
              <button
                onClick={start}
                disabled={scanLocked}
                className="flex items-center gap-2 rounded-full bg-gradient-emerald px-6 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx shadow-emerald-soft disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Camera className="h-4 w-4" /> Start scanning
              </button>
            ) : (
              <button
                onClick={stop}
                className="rounded-full border border-border bg-card px-6 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-mist"
              >
                Stop
              </button>
            )}
            <button
              onClick={() => setManualOpen((v) => !v)}
              aria-pressed={manualOpen}
              disabled={scanLocked}
              className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-mist disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Keyboard className="h-4 w-4" />
              Find player
            </button>
          </div>

          {error && (
            <div
              className={`mt-4 flex items-start gap-2 rounded-2xl border p-3 text-[12px] ${
                error.reason === "permission_denied"
                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                  : error.reason === "camera_unavailable"
                    ? "border-border bg-card text-mist"
                    : "border-destructive/40 bg-destructive/10 text-destructive"
              }`}
              role="alert"
            >
              {error.reason === "permission_denied" ? (
                <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              ) : error.reason === "camera_unavailable" ? (
                <Camera className="mt-0.5 h-4 w-4 shrink-0" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <div>
                <p className="font-bold uppercase tracking-[0.18em] text-[10px]">
                  {error.reason === "permission_denied"
                    ? "Camera permission denied"
                    : error.reason === "camera_unavailable"
                      ? "Camera unavailable"
                      : "Scanner error"}
                </p>
                <p className="mt-0.5">{error.copy}</p>
              </div>
            </div>
          )}

          {/* T052 — decision chip with the server's plain-language reasons. */}
          {lastDecision && (
            <div className="mt-4">
              <p className="px-1 pb-2 text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
                Last scan · {lastDecision.name}
              </p>
              <AttendanceDecisionChip
                decision={lastDecision.decision}
                reasons={lastDecision.reasons}
                confidence={lastDecision.confidence}
              />
            </div>
          )}

          {/* Host self check-in (FR-G08): the host is often a player too.
            Entering the session code here checks in the signed-in host only —
            players check in via their own 6-letter code in the panel below. */}
          <div className="mt-4 rounded-2xl border border-border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                <Keyboard className="h-3.5 w-3.5" /> Your check-in code
              </p>
              {hostCode && (
                <p
                  className="font-mono text-sm font-bold tracking-[0.3em] text-gold"
                  data-testid="host-code"
                  aria-label={`Host check-in code ${hostCode}`}
                >
                  {hostCode}
                </p>
              )}
            </div>
            <p className="mt-1 text-[11px] text-mist">
              Can't scan your own QR? Enter your code here to check yourself in.
            </p>
            <form onSubmit={submitBackupCode} className="mt-2 flex gap-2">
              <input
                value={backupCode}
                onChange={(e) =>
                  setBackupCode(
                    e.target.value
                      .replace(/[^a-z0-9]/gi, "")
                      .toUpperCase()
                      .slice(0, 6),
                  )
                }
                inputMode="text"
                autoComplete="one-time-code"
                maxLength={6}
                dir="ltr"
                aria-label="Your 6-character check-in code"
                placeholder="ABC123"
                className="flex-1 rounded-xl border border-border bg-black/40 px-3 py-3 font-mono text-sm uppercase tracking-[0.3em] text-pearl placeholder:text-mist focus:border-emerald-glow focus:outline-none min-h-[44px]"
              />
              <button
                type="submit"
                disabled={backupBusy || backupCode.length !== 6}
                className="rounded-xl bg-gradient-emerald px-4 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx disabled:opacity-40 min-h-[44px]"
              >
                {backupBusy ? "Checking…" : "Check"}
              </button>
            </form>
            {backupResult && (
              <div className="mt-3">
                <AttendanceDecisionChip
                  decision={backupResult.decision}
                  reasons={backupResult.reasons}
                  confidence={backupResult.confidence}
                />
              </div>
            )}
          </div>

          {/* FR-G08: the host types the 6-letter check-in code shown on the
            player's pass. Two steps: the code names the player, Confirm
            checks them in, Undo is offered while the window is open. */}
          <div className="mt-4 rounded-2xl border border-border bg-card p-3">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
              <Keyboard className="h-3.5 w-3.5" /> Check in with code
            </p>
            <p className="mt-1 text-[11px] text-mist">
              Ask the player for the 6-letter code on their pass.
            </p>
            <form onSubmit={(e) => submitPlayerCodeFlow(e, false)} className="mt-2 flex gap-2">
              <input
                value={playerCode}
                onChange={(e) => {
                  setPlayerCode(
                    e.target.value
                      .replace(/[^a-z0-9]/gi, "")
                      .toUpperCase()
                      .slice(0, 6),
                  );
                  setPlayerCodePreview(null);
                  setPlayerCodeResult(null);
                }}
                inputMode="text"
                autoComplete="off"
                maxLength={6}
                dir="ltr"
                aria-label="Player's 6-letter check-in code"
                placeholder="ABC DEF"
                className="flex-1 rounded-xl border border-border bg-black/40 px-3 py-3 font-mono text-sm uppercase tracking-[0.3em] text-pearl placeholder:text-mist focus:border-emerald-glow focus:outline-none min-h-[44px]"
              />
              <button
                type="submit"
                disabled={playerCodeBusy || playerCode.length !== 6}
                className="rounded-xl bg-gradient-emerald px-4 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx disabled:opacity-40 min-h-[44px]"
              >
                {playerCodeBusy && !playerCodePreview ? "Checking…" : "Look up"}
              </button>
            </form>
            {playerCodePreview?.found && playerCodePreview?.needs_confirm && (
              <div className="mt-3 flex items-center gap-3 rounded-xl border border-emerald-core/40 bg-black/30 p-2.5" data-testid="player-code-preview">
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                    Player found
                  </p>
                  <p className="truncate font-display text-sm font-bold text-pearl">
                    {playerCodePreview.player?.display_name ?? playerCodePreview.player?.username ?? "Player"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => submitPlayerCodeFlow(e, true)}
                  disabled={playerCodeBusy}
                  className="rounded-xl bg-gradient-emerald px-4 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx disabled:opacity-40 min-h-[44px]"
                  data-testid="player-code-confirm"
                >
                  {playerCodeBusy ? "Checking…" : "Confirm"}
                </button>
              </div>
            )}
            {playerCodeResult && (
              <div className="mt-3" data-testid="player-code-result">
                {playerCodeResult.found && playerCodeResult.changed ? (
                  <div className="flex items-center gap-3 rounded-xl border border-emerald-core/40 bg-black/30 p-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
                        Checked in
                      </p>
                      <p className="truncate font-display text-sm font-bold text-pearl">
                        {playerCodeResult.player?.display_name ?? playerCodeResult.player?.username ?? "Player"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => undoPlayerCodeFlow(playerCodeResult.participant_id)}
                      disabled={playerCodeBusy}
                      className="rounded-xl border border-border bg-black/30 px-4 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-mist disabled:opacity-40 min-h-[44px]"
                      data-testid="player-code-undo"
                    >
                      Undo
                    </button>
                  </div>
                ) : (
                  <AttendanceDecisionChip
                    decision={playerCodeResult.decision}
                    reasons={playerCodeResult.reasons}
                    confidence={playerCodeResult.confidence}
                  />
                )}
              </div>
            )}
          </div>

          <AnimatePresence initial={false}>
            {manualOpen && (
              <motion.form
                onSubmit={submitManual}
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-4 overflow-hidden rounded-2xl border border-border bg-card p-3"
              >
                <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-mist">
                  Find player (member ID)
                </p>
                <p className="mt-1 text-[11px] text-mist">
                  Shows the name only. Does not check them in.
                </p>
                <div className="mt-2 flex gap-2">
                  <input
                    value={manualValue}
                    onChange={(e) => setManualValue(e.target.value)}
                    aria-label="Player's member ID (starts with ILW-)"
                    placeholder="ILW-XXXXXXXX"
                    className="flex-1 rounded-xl border border-border bg-black/40 px-3 py-3 text-[12px] text-pearl placeholder:text-mist focus:border-emerald-glow focus:outline-none min-h-[44px]"
                  />
                  <button
                    type="submit"
                    disabled={
                      preview.state === "loading" ||
                      (preview.state === "ready" && preview.result?.reason !== "ok")
                    }
                    className="rounded-xl bg-gradient-emerald px-4 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-onyx disabled:opacity-40 min-h-[44px]"
                  >
                    Mark
                  </button>
                </div>
                {preview.state !== "idle" && (
                  <ManualPreview state={preview.state} result={preview.result} />
                )}
              </motion.form>
            )}
          </AnimatePresence>

          {history.length > 0 && (
            <div className="mt-6">
              <p className="px-1 text-[10px] font-bold uppercase tracking-[0.28em] text-mist">
                Last {history.length} scan{history.length === 1 ? "" : "s"}
              </p>
              <ul className="mt-2 space-y-2">
                <AnimatePresence initial={false}>
                  {history.map((entry) => {
                    const s = reasonStyle(entry.reason);
                    const Icon = s.icon;
                    const positive = entry.reason === "ok" || entry.reason === "already";
                    return (
                      <motion.li
                        key={entry.id}
                        layout
                        initial={{ opacity: 0, y: 14, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -10 }}
                        className={`flex items-center gap-3 rounded-2xl border bg-gradient-onyx p-3 ${s.ring}`}
                      >
                        <div
                          className={`grid h-10 w-10 place-items-center rounded-full ${s.chipBg} ${s.accent}`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-[10px] font-bold uppercase tracking-[0.22em] ${s.accent}`}
                          >
                            {entry.reason === "ok"
                              ? "Attendance confirmed"
                              : entry.reason === "already"
                                ? "Already checked in"
                                : entry.reason === "not_unlocked"
                                  ? "Not unlocked yet"
                                  : entry.reason === "wrong_session"
                                    ? "Wrong session"
                                    : entry.reason === "not_host"
                                      ? "Host only"
                                      : entry.reason === "not_found"
                                        ? "Not on roster"
                                        : entry.reason === "invalid_qr"
                                          ? "Invalid QR"
                                          : "Scan failed"}
                          </p>
                          <p className="truncate font-display text-sm font-bold text-pearl">
                            {entry.name}
                          </p>
                        </div>
                        {positive && entry.reason === "ok" && (
                          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-gold">
                            +120 XP
                          </p>
                        )}
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function ManualPreview({ state, result }: { state: "loading" | "ready"; result?: any }) {
  if (state === "loading") {
    return (
      <div className="mt-3 flex items-center gap-2 rounded-xl border border-border bg-black/30 p-2.5 text-[11px] text-mist">
        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-glow" />
        Looking up…
      </div>
    );
  }
  if (!result) return null;
  const reason: ScanReason = result.reason ?? "unknown";
  const s = reasonStyle(reason);
  const Icon = s.icon;
  const profile = result.participant?.profiles ?? null;
  const positive = result.ok === true && reason === "ok";
  return (
    <div className={`mt-3 flex items-center gap-3 rounded-xl border bg-black/30 p-2.5 ${s.ring}`}>
      {profile?.avatar_url ? (
        <img
          src={profile.avatar_url}
          alt=""
          className="h-9 w-9 rounded-full object-cover"
        />
      ) : (
        <div className={`grid h-9 w-9 place-items-center rounded-full ${s.chipBg} ${s.accent}`}>
          <Icon className="h-4 w-4" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className={`text-[10px] font-bold uppercase tracking-[0.22em] ${s.accent}`}>
          {reason === "ok"
            ? "Ready to mark attended"
            : reason === "found"
              ? "Player found"
              : reason === "already"
                ? "Already attended"
                : reason === "not_unlocked"
                  ? "Not unlocked"
                  : reason === "wrong_session"
                    ? "Wrong session"
                    : reason === "not_host"
                      ? "Host only"
                      : reason === "not_found"
                        ? "Not on roster"
                        : reason === "rate_limited"
                          ? "Too many attempts"
                          : reason === "invalid_qr"
                            ? "Invalid format"
                            : reason === "needs_qr"
                              ? "Live QR required"
                              : "Unavailable"}
        </p>
        <p className="truncate font-display text-sm font-bold text-pearl">
          {profile?.display_name ?? profile?.username ?? result.message ?? "—"}
        </p>
      </div>
      {positive && (
        <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
          Valid
        </span>
      )}
    </div>
  );
}
