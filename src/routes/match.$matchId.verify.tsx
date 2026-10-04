import { createFileRoute, Link } from "@tanstack/react-router";
import { useSignInSearch } from "@/components/auth/SignInToContinue";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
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
          "id, status, side_a_scanned_at, side_b_scanned_at, season_id, " +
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

  // T070 v2 ceremony: the issuer shows a 6-char rotating code; the scanner
  // types it here. A uuid-shaped ?token= is an OLD QR link — it now shows an
  // upgrade notice (the old RPC signature raises FLEX_CODE_UPGRADE_REQUIRED).
  const legacyToken =
    !!token &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token);
  const [code, setCode] = useState(() =>
    token && /^[A-Za-z0-9]{6}$/.test(token) ? token.toUpperCase() : "",
  );
  const [helpOpen, setHelpOpen] = useState(false);
  const [limitedUntil, setLimitedUntil] = useState<number | null>(null);

  const readGeo = (): Promise<{
    lat: number | null;
    lng: number | null;
    accuracy: number | null;
    denied: boolean;
  }> =>
    new Promise((resolve) => {
      if (!("geolocation" in navigator))
        return resolve({ lat: null, lng: null, accuracy: null, denied: true });
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy ?? null,
            denied: false,
          }),
        () => resolve({ lat: null, lng: null, accuracy: null, denied: true }),
        { timeout: 8000 },
      );
    });

  const scan = useMutation({
    mutationFn: async () => {
      const clean = code.trim().toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(clean)) throw new Error("invalid_code_entry");
      const geo = await readGeo();
      return scanFn({
        data: {
          match_id: matchId,
          code: clean,
          lat: geo.lat,
          lng: geo.lng,
          accuracy: geo.accuracy,
          geo_denied: geo.denied,
        },
      });
    },
    onSuccess: (res: any) => {
      if (res.attended) toast.success("Both players verified! Score reporting is now unlocked.");
      else if (res.alreadyScanned) toast.info("Already verified. Waiting for your opponent.");
      else if (res.needsReview)
        // Phase C (C8): no organizer queue exists for Flex reviews — the
        // honest next step is a fresh scan with location on for both phones.
        toast.info("Closeness couldn't be confirmed. Turn on location on both phones, then scan the next fresh code.");
      else toast.success("You're verified! Waiting for opponent to verify.");
      refetchMatch();
    },
    onError: (e: any) => {
      const msg = e?.message ?? "unknown_error";
      if (msg === "flex_scan_rate_limited") {
        setLimitedUntil(Date.now() + 60_000);
        toast.error("Too many attempts. Wait a minute, then try with a fresh code.");
        return;
      }
      if (msg === "invalid_code")
        toast.error("Wrong code. Ask your opponent to show the current code.");
      else if (msg === "flex_scan_already_consumed")
        toast.error("That code was already used. Ask for the fresh one.");
      else if (msg === "invalid_code_entry")
        toast.error("Enter the 6-character code from your opponent's screen.");
      else if (msg === "issuer_cannot_self_scan")
        toast.error("The code issuer can't verify their own side.");
      else if (msg === "not_participant") toast.error("You are not a participant in this match.");
      else if (msg === "match_not_ready")
        toast.error("This match is not ready for attendance verification.");
      else if (msg === "match_not_found")
        toast.error("Match not found — it may have been cancelled.");
      else toast.error(msg);
    },
  });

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
  const limited = !!(limitedUntil && limitedUntil > Date.now());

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
        Both players must verify in person at the venue. No code — no score. No exceptions.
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
        ) : legacyToken ? (
          <div
            className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-left"
            role="alert"
          >
            <AlertTriangle className="mb-2 h-6 w-6 text-amber-300" aria-hidden="true" />
            <p className="font-display text-base font-bold text-pearl">This QR is from an older version</p>
            <p className="mt-1 text-sm text-mist">
              Verification now uses a rotating 6-character code. Ask your opponent to open the
              match page and read you the current code.
            </p>
          </div>
        ) : limited ? (
          <div
            className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-left"
            role="alert"
            aria-live="polite"
          >
            <Clock className="mb-2 h-6 w-6 text-amber-300" aria-hidden="true" />
            <p className="font-display text-base font-bold text-pearl">Too many attempts</p>
            <p className="mt-1 text-sm text-mist">
              For your security, verification is paused. Wait a minute, then try with a fresh
              code from your opponent's screen.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-border bg-card/60 p-5 text-left">
            <label
              htmlFor="flex-scan-code"
              className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground"
            >
              6-character code from your opponent's screen
            </label>
            <input
              id="flex-scan-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
              placeholder="ABC123"
              autoComplete="off"
              autoCapitalize="characters"
              inputMode="text"
              maxLength={6}
              disabled={scan.isPending}
              className="w-full rounded-xl border border-border bg-background px-4 py-3 text-center font-mono text-2xl font-black tracking-[0.3em] text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
            />
            <p className="mt-2 text-[11px] text-mist leading-relaxed">
              Stand next to your opponent when you verify — your position confirms you are
              together. If location is off, verification goes to manual review instead.
            </p>
            {scan.isError && (
              <p className="mt-2 text-sm text-rose-300" role="alert">
                {(scan.error as any)?.message === "invalid_code"
                  ? "Wrong code. Ask your opponent to show the current one."
                  : (scan.error as any)?.message === "flex_scan_already_consumed"
                    ? "That code was already used. Ask for the fresh one."
                    : (scan.error as any)?.message === "not_participant"
                      ? "You are not a participant in this match."
                      : (scan.error as any)?.message === "match_not_found"
                        ? "Match not found — it may have been cancelled."
                        : (scan.error as any)?.message === "match_not_ready"
                          ? "Match isn't accepted yet — try again once both players have accepted."
                          : (scan.error as any)?.message === "issuer_cannot_self_scan"
                            ? "The code issuer can't verify their own side."
                            : "Something went wrong. Please try again."}
              </p>
            )}
            <button
              type="button"
              onClick={() => scan.mutate()}
              disabled={scan.isPending || code.trim().length !== 6}
              aria-label="Confirm I am at the venue and verify attendance"
              aria-busy={scan.isPending}
              className="mt-3 w-full rounded-2xl bg-gradient-to-r from-emerald-core to-emerald-glow py-4 font-display text-base font-bold uppercase tracking-[0.18em] text-onyx shadow-[0_8px_24px_-8px_oklch(0.45_0.16_160_/_0.6)] transition-all hover:scale-[1.02] active:scale-[0.97] disabled:opacity-60 motion-reduce:hover:scale-100 motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              {scan.isPending ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Verifying…
                </span>
              ) : (
                "I'm at the venue — confirm attendance"
              )}
            </button>
          </div>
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
          limited={limited}
          legacyToken={legacyToken}
        />
      )}
    </main>
  );
}

function ScanHelpModal({
  onClose,
  lastError,
  limited,
  legacyToken,
}: {
  onClose: () => void;
  lastError: { code: string; retry_after_seconds?: number } | null;
  limited: boolean;
  legacyToken: boolean;
}) {
  const reason = legacyToken
    ? {
        title: "Old QR link",
        body: "This link carries a retired QR token. Verification now uses the rotating 6-character code on the issuer's match screen.",
        next: "Ask your opponent to open the match and read you the current code.",
      }
    : limited
      ? {
          title: "Too many attempts",
          body: "Verification is paused for a minute to prevent abuse.",
          next: "Wait a minute, then ask your opponent to show a fresh code.",
        }
      : lastError?.code === "invalid_code"
        ? {
            title: "Wrong code",
            body: "The code doesn't match the active match. Codes rotate every 15 seconds.",
            next: "Ask your opponent to read the current code — then enter it quickly.",
          }
        : lastError?.code === "flex_scan_already_consumed"
          ? {
              title: "Code already used",
              body: "Each code works once. A screenshot of an older code won't verify.",
              next: "Ask your opponent to show the fresh code.",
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
                  body: "Both players must accept before verification opens.",
                  next: "Confirm both sides have tapped Accept, then try again.",
                }
              : lastError?.code === "match_not_found"
                ? {
                    title: "Match not found",
                    body: "The match may have been cancelled or the link is wrong.",
                    next: "Go back to Compete and reopen the match.",
                  }
                : {
                    title: "How code verification works",
                    body: "Stand next to your opponent, enter their 6-character code, and closeness confirms both sides. No code, no score reporting.",
                    next: "Verify when you're at the venue with your opponent.",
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
