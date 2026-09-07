import { createFileRoute, Link } from "@tanstack/react-router";
import { useSignInSearch } from "@/components/auth/SignInToContinue";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useAuthReady } from "@/hooks/use-user-id";
import { scanFlexMatchQR } from "@/lib/flex-leagues.functions";
import { supabase } from "@/integrations/supabase/client";
import {
  CheckCircle2,
  Loader2,
  ShieldCheck,
  ArrowLeft,
  AlertTriangle,
  Clock,
  HelpCircle,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";

function parseScanError(e: any): { code: string; retry_after_seconds?: number } {
  const msg = e?.message ?? "unknown_error";
  if (typeof msg === "string" && msg.startsWith("{")) {
    try {
      return JSON.parse(msg);
    } catch {
      /* fall through */
    }
  }
  return { code: msg };
}

export const Route = createFileRoute("/match/$matchId/verify")({
  validateSearch: z.object({ token: z.string().optional() }).parse,
  head: () => ({ meta: [{ title: "Verify Attendance · ILWIR" }] }),
  component: MatchVerifyPage,
});

function MatchVerifyPage() {
  const signInSearch = useSignInSearch();
  const { matchId } = Route.useParams();
  const { token } = Route.useSearch();
  const { user, isReady } = useAuthReady();
  const scanFn = useServerFn(scanFlexMatchQR);

  const {
    data: matchInfo,
    isLoading: matchLoading,
    refetch: refetchMatch,
  } = useQuery({
    queryKey: ["match-verify", matchId],
    queryFn: async () => {
      const { data: raw } = await supabase
        .from("flex_matches")
        .select(
          "id, status, side_a_scanned_at, side_b_scanned_at, qr_token_expires_at, season_id, " +
            "side_a:flex_players!flex_matches_side_a_player_id_fkey(user_id), " +
            "side_b:flex_players!flex_matches_side_b_player_id_fkey(user_id)",
        )
        .eq("id", matchId)
        .maybeSingle();
      const data = raw as any;
      if (!data) return null;
      const ids = [data.side_a?.user_id, data.side_b?.user_id].filter(Boolean);
      const { data: profs } = ids.length
        ? await supabase.from("profiles").select("id, display_name").in("id", ids)
        : { data: [] as any[] };
      const pm: Record<string, string> = {};
      (profs ?? []).forEach((p: any) => {
        pm[p.id] = p.display_name;
      });
      return {
        ...data,
        aName: pm[data.side_a?.user_id] ?? "Side A",
        bName: pm[data.side_b?.user_id] ?? "Side B",
      };
    },
    enabled: !!matchId,
    refetchInterval: (q) => {
      const d: any = q.state.data;
      if (!d) return 4_000;
      if (d.side_a_scanned_at && d.side_b_scanned_at) return false;
      return 3_000;
    },
  });

  // Realtime: opponent scan flips the gate instantly
  useEffect(() => {
    if (!matchId) return;
    const ch = supabase
      .channel(`match-verify:${matchId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "flex_matches", filter: `id=eq.${matchId}` },
        () => {
          refetchMatch();
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [matchId, refetchMatch]);

  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [, forceTick] = useState(0);
  useEffect(() => {
    if (!cooldownUntil) return;
    const id = setInterval(() => {
      forceTick((x) => x + 1);
      if (Date.now() >= cooldownUntil) setCooldownUntil(null);
    }, 1000);
    return () => clearInterval(id);
  }, [cooldownUntil]);

  const scan = useMutation({
    mutationFn: () => {
      if (!token) throw new Error("Missing QR token");
      return scanFn({ data: { match_id: matchId, qr_token: token } });
    },
    onSuccess: (res: any) => {
      if (res.attended) toast.success("Both players verified! Score reporting is now unlocked.");
      else if (res.alreadyScanned) toast.info("Already verified. Waiting for your opponent.");
      else toast.success("You're verified! Waiting for opponent to scan.");
      refetchMatch();
    },
    onError: (e: any) => {
      const parsed = parseScanError(e);
      if (parsed.code === "rate_limited") {
        const secs = parsed.retry_after_seconds ?? 60;
        setCooldownUntil(Date.now() + secs * 1000);
        toast.error(`Too many invalid attempts. Try again in ${secs}s.`);
        return;
      }
      const msg = parsed.code;
      if (msg === "invalid_qr_token")
        toast.error("Invalid QR code. Ask your opponent to open the match page.");
      else if (msg === "qr_token_expired")
        toast.error(
          "This QR code has expired. Ask your opponent to re-accept the match to issue a new one.",
        );
      else if (msg === "not_participant") toast.error("You are not a participant in this match.");
      else if (msg === "match_not_ready")
        toast.error("This match is not ready for attendance scanning.");
      else if (msg === "match_not_found")
        toast.error("Match not found — it may have been cancelled.");
      else toast.error(msg);
    },
  });

  // Auto-trigger scan on mount once auth + token are ready (deep-link flow)
  const autoScanned = useRef(false);
  useEffect(() => {
    if (autoScanned.current) return;
    if (cooldownUntil) return;
    if (!isReady || !user || !token || !matchInfo) return;
    if (matchInfo.status !== "accepted") return;
    if (
      matchInfo.qr_token_expires_at &&
      new Date(matchInfo.qr_token_expires_at).getTime() < Date.now()
    )
      return;
    const mineA = matchInfo.side_a?.user_id === user.id;
    const mineB = matchInfo.side_b?.user_id === user.id;
    if (!mineA && !mineB) return;
    if ((mineA && matchInfo.side_a_scanned_at) || (mineB && matchInfo.side_b_scanned_at)) return;
    autoScanned.current = true;
    scan.mutate();
  }, [isReady, user, token, matchInfo, scan]);

  if (!isReady)
    return (
      <div className="grid min-h-screen place-items-center">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-glow" />
      </div>
    );

  if (!user)
    return (
      <div className="grid min-h-screen place-items-center bg-background px-6 text-center">
        <div>
          <ShieldCheck className="mx-auto mb-4 h-12 w-12 text-emerald-glow" />
          <h1 className="font-display text-xl font-bold text-pearl">
            Sign in to verify attendance
          </h1>
          <p className="mt-2 text-sm text-mist">
            You need to be signed in to confirm your presence at this match.
          </p>
          <Link
            to="/login"
            search={signInSearch}
            className="mt-4 inline-block rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-2.5 text-sm font-bold text-onyx"
          >
            Sign in
          </Link>
        </div>
      </div>
    );

  const aName = matchInfo?.aName ?? "Side A";
  const bName = matchInfo?.bName ?? "Side B";
  const aScanned = !!matchInfo?.side_a_scanned_at;
  const bScanned = !!matchInfo?.side_b_scanned_at;
  const bothVerified = aScanned && bScanned;
  const tokenExpiresAt = matchInfo?.qr_token_expires_at
    ? new Date(matchInfo.qr_token_expires_at).getTime()
    : null;
  const tokenExpired =
    !!(tokenExpiresAt && tokenExpiresAt < Date.now()) ||
    (scan.error as any)?.message === "qr_token_expired";

  return (
    <main className="mx-auto max-w-md px-5 py-10 text-center" aria-labelledby="trust-gate-title">
      <Link
        to="/compete"
        className="mb-6 inline-flex items-center gap-1.5 rounded-md text-[11px] text-mist hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Back to Compete
      </Link>

      <div className="mx-auto mb-5 grid h-20 w-20 place-items-center rounded-3xl border border-emerald-core/40 bg-gradient-to-br from-emerald-core/30 to-card shadow-[0_8px_32px_-8px_oklch(0.45_0.16_160_/_0.5)]">
        <ShieldCheck className="h-10 w-10 text-emerald-glow" aria-hidden="true" />
      </div>

      <h1 id="trust-gate-title" className="font-display text-2xl font-black text-pearl">
        QR Trust Verification
      </h1>
      <p className="mt-2 text-sm text-mist/80 leading-relaxed">
        Both players must scan this QR at the venue. No scan — no score. No exceptions.
      </p>

      <div
        className="mt-6 flex items-center justify-center gap-3"
        role="status"
        aria-live="polite"
        aria-label={`Verification progress: ${aName} ${aScanned ? "verified" : "waiting"}, ${bName} ${bScanned ? "verified" : "waiting"}`}
      >
        <div
          className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold ${aScanned ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow" : "border-border bg-card/60 text-mist"}`}
        >
          {aScanned ? (
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <div className="h-2 w-2 rounded-full border border-mist/40" aria-hidden="true" />
          )}
          {aName}
        </div>
        <span className="text-mist" aria-hidden="true">
          ·
        </span>
        <div
          className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-semibold ${bScanned ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow" : "border-border bg-card/60 text-mist"}`}
        >
          {bScanned ? (
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <div className="h-2 w-2 rounded-full border border-mist/40" aria-hidden="true" />
          )}
          {bName}
        </div>
      </div>

      <div className="mt-8">
        {!matchLoading && matchInfo === null ? (
          <div
            className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 text-left"
            role="alert"
          >
            <AlertTriangle className="mb-2 h-6 w-6 text-rose-400" aria-hidden="true" />
            <p className="font-display text-base font-bold text-pearl">Match not found</p>
            <p className="mt-1 text-sm text-mist">
              This match may have been cancelled or the link is incorrect.
            </p>
            <Link
              to="/compete"
              className="mt-3 inline-block rounded-full border border-border bg-card/60 px-4 py-1.5 text-[11px] font-semibold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
            >
              Back to Compete
            </Link>
          </div>
        ) : matchInfo && matchInfo.status !== "accepted" && !bothVerified ? (
          <div
            className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-left"
            role="alert"
          >
            <AlertTriangle className="mb-2 h-6 w-6 text-amber-300" aria-hidden="true" />
            <p className="font-display text-base font-bold text-pearl">Match not ready</p>
            <p className="mt-1 text-sm text-mist">
              Both players need to accept the match before QR verification opens.
            </p>
            <Link
              to="/compete"
              className="mt-3 inline-block rounded-full border border-border bg-card/60 px-4 py-1.5 text-[11px] font-semibold text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
            >
              Back to Compete
            </Link>
          </div>
        ) : bothVerified ? (
          <div
            className="rounded-2xl border border-emerald-core/40 bg-emerald-core/10 p-5"
            role="status"
          >
            <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-glow" aria-hidden="true" />
            <p className="font-display text-base font-bold text-pearl">Both players verified</p>
            <p className="mt-1 text-sm text-mist">Score reporting is now unlocked.</p>
          </div>
        ) : tokenExpired ? (
          <div
            className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-left"
            role="alert"
          >
            <AlertTriangle className="mb-2 h-6 w-6 text-amber-300" aria-hidden="true" />
            <p className="font-display text-base font-bold text-pearl">QR code expired</p>
            <p className="mt-1 text-sm text-mist">
              For your safety, QR tokens expire after 24 hours. Ask your opponent to re-accept the
              match — a fresh QR will be issued automatically.
            </p>
            <Link
              to="/compete"
              className="mt-3 inline-block rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-4 py-1.5 text-[11px] font-bold text-onyx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Open match to refresh
            </Link>
          </div>
        ) : cooldownUntil && cooldownUntil > Date.now() ? (
          <div
            className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-left"
            role="alert"
            aria-live="polite"
          >
            <Clock className="mb-2 h-6 w-6 text-amber-300" aria-hidden="true" />
            <p className="font-display text-base font-bold text-pearl">Too many invalid attempts</p>
            <p className="mt-1 text-sm text-mist">
              For your security, scanning is paused. Try again in{" "}
              <span className="font-mono font-bold text-pearl">
                {Math.max(1, Math.ceil((cooldownUntil - Date.now()) / 1000))}s
              </span>
              .
            </p>
            <p className="mt-2 text-[11px] text-mist">
              If this keeps happening, ask your opponent to re-accept the match to issue a fresh QR
              code.
            </p>
          </div>
        ) : !token ? (
          <div
            className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 text-left"
            role="alert"
          >
            <AlertTriangle className="mb-2 h-6 w-6 text-rose-400" aria-hidden="true" />
            <p className="font-display text-base font-bold text-pearl">Invalid QR link</p>
            <p className="mt-1 text-sm text-mist">
              Ask your opponent to open the match page and show you the QR code again.
            </p>
          </div>
        ) : scan.isError ? (
          <div
            className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-5 text-left"
            role="alert"
          >
            <AlertTriangle className="mb-2 h-6 w-6 text-rose-400" aria-hidden="true" />
            <p className="font-display text-base font-bold text-pearl">Verification failed</p>
            <p className="mt-1 text-sm text-mist">
              {(scan.error as any)?.message === "invalid_qr_token"
                ? "This QR code doesn't match the active match. Ask your opponent to refresh."
                : (scan.error as any)?.message === "not_participant"
                  ? "You are not a participant in this match."
                  : (scan.error as any)?.message === "match_not_found"
                    ? "Match not found — it may have been cancelled."
                    : (scan.error as any)?.message === "match_not_ready"
                      ? "Match isn't accepted yet — try again once both players have accepted."
                      : "Something went wrong. Please try again."}
            </p>
            <button
              type="button"
              onClick={() => scan.mutate()}
              aria-label="Retry attendance verification"
              className="mt-3 inline-block rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-4 py-1.5 text-[11px] font-bold text-onyx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Try again
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => scan.mutate()}
            disabled={scan.isPending}
            aria-label="Confirm I am at the venue and verify attendance"
            aria-busy={scan.isPending}
            className="w-full rounded-2xl bg-gradient-to-r from-emerald-core to-emerald-glow py-4 font-display text-base font-bold uppercase tracking-[0.18em] text-onyx shadow-[0_8px_24px_-8px_oklch(0.45_0.16_160_/_0.6)] transition-all hover:scale-[1.02] active:scale-[0.97] disabled:opacity-60 motion-reduce:hover:scale-100 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            {scan.isPending ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Verifying…
              </span>
            ) : scan.isSuccess ? (
              <span className="flex items-center justify-center gap-2">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Verified ✓
              </span>
            ) : (
              "I'm at the venue — confirm attendance"
            )}
          </button>
        )}
      </div>

      <div className="mt-6 flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => setHelpOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/60 px-3 py-1.5 text-[11px] font-semibold text-mist hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
          aria-haspopup="dialog"
        >
          <HelpCircle className="h-3 w-3" aria-hidden="true" /> Why did my scan fail?
        </button>
      </div>
      <p className="mt-4 text-[10px] uppercase tracking-[0.2em] text-mist">
        ILWIR · No Ego. Just ILWIR.
      </p>

      {helpOpen && (
        <ScanHelpModal
          onClose={() => setHelpOpen(false)}
          lastError={scan.error ? parseScanError(scan.error) : null}
          cooldownSecondsLeft={
            cooldownUntil && cooldownUntil > Date.now()
              ? Math.max(1, Math.ceil((cooldownUntil - Date.now()) / 1000))
              : null
          }
          tokenExpired={tokenExpired}
          hasToken={!!token}
        />
      )}
    </main>
  );
}

function ScanHelpModal({
  onClose,
  lastError,
  cooldownSecondsLeft,
  tokenExpired,
  hasToken,
}: {
  onClose: () => void;
  lastError: { code: string; retry_after_seconds?: number } | null;
  cooldownSecondsLeft: number | null;
  tokenExpired: boolean;
  hasToken: boolean;
}) {
  const reason = !hasToken
    ? {
        title: "No QR token in the link",
        body: "The link you opened is missing the QR token. Ask your opponent to open the match page and let you scan their fresh QR.",
        next: "Scan again from your opponent's screen.",
      }
    : tokenExpired
      ? {
          title: "QR code expired",
          body: "For your security, QR tokens expire 24 hours after the match is accepted.",
          next: "Ask your opponent to re-open the match — accepting it again issues a brand-new QR.",
        }
      : cooldownSecondsLeft
        ? {
            title: "Too many invalid attempts",
            body: `Scanning is paused to prevent abuse. You can try again in ${cooldownSecondsLeft}s${lastError?.retry_after_seconds ? ` (server reported retry_after_seconds=${lastError.retry_after_seconds})` : ""}.`,
            next: "Wait for the countdown, then ask your opponent to show a fresh QR.",
          }
        : lastError?.code === "invalid_qr_token"
          ? {
              title: "Invalid QR code",
              body: "The QR you scanned doesn't match the active match. The token may have been refreshed.",
              next: "Ask your opponent to reopen the match — then scan the new QR.",
            }
          : lastError?.code === "not_participant"
            ? {
                title: "You're not in this match",
                body: "Only the two accepted players can verify attendance.",
                next: "Double-check you opened the right match link.",
              }
            : lastError?.code === "match_not_ready"
              ? {
                  title: "Match not accepted yet",
                  body: "Both players must accept before QR verification opens.",
                  next: "Confirm both sides have tapped Accept, then try again.",
                }
              : lastError?.code === "match_not_found"
                ? {
                    title: "Match not found",
                    body: "The match may have been cancelled or the link is wrong.",
                    next: "Go back to Compete and reopen the match.",
                  }
                : {
                    title: "How QR Trust verification works",
                    body: "Both players must scan the match QR at the venue. No scan, no score reporting.",
                    next: "Tap the verify button when you're at the venue with your opponent.",
                  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="scan-help-title"
      className="fixed inset-0 z-50 grid place-items-center bg-onyx/80 px-5 py-10"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-3xl border border-border bg-card p-6 text-left shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close help"
          className="absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full border border-border bg-card/60 text-mist hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className="flex items-center gap-2">
          <HelpCircle className="h-5 w-5 text-emerald-glow" aria-hidden="true" />
          <h2 id="scan-help-title" className="font-display text-lg font-bold text-pearl">
            {reason.title}
          </h2>
        </div>
        <p className="mt-3 text-sm text-mist leading-relaxed">{reason.body}</p>
        <div className="mt-4 rounded-2xl border border-emerald-core/30 bg-emerald-core/5 p-4">
          <p className="text-[10px] uppercase tracking-wider text-emerald-glow">Next step</p>
          <p className="mt-1 text-sm text-pearl">{reason.next}</p>
        </div>
        {lastError && (
          <p className="mt-3 font-mono text-[10px] text-mist break-all">
            code: {lastError.code}
            {lastError.retry_after_seconds
              ? ` · retry_after_seconds=${lastError.retry_after_seconds}`
              : ""}
          </p>
        )}
        <button
          type="button"
          onClick={onClose}
          className="mt-5 w-full rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow py-2.5 text-[12px] font-bold text-onyx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          Got it
        </button>
      </div>
    </div>
  );
}
