/**
 * /invite/<TOKEN> — premium signed-invite reader.
 *
 * Token shape: `<CODE>-<SIG>` (see `src/lib/invite-tokens.ts`).
 * Flow:
 *   1. Parse + signature-verify (HMAC) before any DB lookup.
 *   2. Preview server fn fetches a cinematic card without consuming a use.
 *   3. If unauthenticated, stash a deferred deep-link and route to /login;
 *      the auth listener replays the redemption after sign-in.
 *   4. If authenticated, redeem (atomic-ish use counter) and redirect to
 *      the canonical session screen.
 */
import { createFileRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Loader2, ShieldCheck, ShieldAlert } from "lucide-react";
import { APP_BRAND, APP_ORIGIN, shareUrl } from "@/lib/routes";
import { parseInviteToken } from "@/lib/invite-tokens";
import { previewShortInvite, redeemShortInvite } from "@/lib/invite-tokens.functions";
import { redeemSessionInvite } from "@/lib/sessions.functions";
import { stashDeepLink } from "@/lib/deferred-deeplink";
import { useAuth } from "@/lib/auth";
import { track } from "@/lib/analytics";
import { InstalledAppBanner } from "@/components/InstalledAppBanner";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { TabErrorFallback } from "@/components/TabErrorFallback";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/invite/$code")({
  head: ({ params }) => {
    const token = params.code;
    // WhatsApp/iMessage/Facebook require PNG/JPEG; the dynamic SVG
    // endpoint is dropped by these crawlers. Use the static branded JPG.
    const ogImage = `${APP_ORIGIN}/og-default.jpg?v=3`;
    return {
      meta: [
        { title: `Invite ${token.toUpperCase()} — ${APP_BRAND}` },
        { name: "description", content: "A premium ILWIR invite is waiting. No Ego. Just ILWIR." },
        { property: "og:title", content: `You're invited — ${APP_BRAND}` },
        { property: "og:description", content: "Tap to accept your ILWIR invite." },
        { property: "og:url", content: shareUrl.invite(token) },
        { property: "og:image", content: ogImage },
        { property: "og:image:secure_url", content: ogImage },
        { property: "og:image:type", content: "image/jpeg" },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: `You're invited — ${APP_BRAND}` },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: `You're invited — ${APP_BRAND}` },
        { name: "twitter:description", content: "Tap to accept your ILWIR invite." },
        { name: "twitter:image", content: ogImage },
        { name: "robots", content: "noindex, nofollow" },
      ],
      links: [{ rel: "canonical", href: shareUrl.invite(token) }],
    };
  },
  component: () => (
    <ReportingErrorBoundary
      source="invite-deep-link"
      fallback={({ error, reset }) => (
        <TabErrorFallback error={error} reset={reset} labelKey="tabs.invite.label" />
      )}
    >
      <InviteReader />
    </ReportingErrorBoundary>
  ),
});

type Phase =
  | { phase: "parsing" }
  | { phase: "invalid"; reason: string }
  | { phase: "previewing" }
  | { phase: "ready"; sessionTitle: string | null; venue: string | null; startAt: string | null }
  | { phase: "needs-auth" }
  | { phase: "redeeming" }
  | { phase: "redeemed"; sessionId: string }
  | { phase: "error"; message: string };

function InviteReader() {
  const { code: raw } = Route.useParams();
  const navigate = useNavigate();
  const { user, authConfirmed } = useAuth();
  const parsed = useMemo(() => parseInviteToken(raw), [raw]);
  // Long base64url session_invites tokens (`/invite/<longToken>`) don't fit
  // the CODE-SIG shape. We accept them here so every premium invite share
  // — signed short codes AND legacy session-invite link tokens — flows
  // through `/invite/<TOKEN>` (never `?invite=` query strings).
  const isLongToken = useMemo(
    () => !parsed && /^[A-Za-z0-9_-]{16,120}$/.test(raw ?? ""),
    [parsed, raw],
  );
  const preview = useServerFn(previewShortInvite);
  const redeem = useServerFn(redeemShortInvite);
  const redeemLong = useServerFn(redeemSessionInvite);
  const [state, setState] = useState<Phase>({ phase: "parsing" });
  const redeemedOnce = useRef(false);

  const previewQuery = useQuery({
    queryKey: ["invite-preview", parsed?.code, parsed?.signature],
    enabled: !!parsed,
    queryFn: () => preview({ data: { code: parsed!.code, signature: parsed!.signature } }),
    staleTime: 60_000,
  });

  // Stage 1: parse
  useEffect(() => {
    if (parsed) {
      track("invite.opened", { code: parsed.code });
      setState({ phase: "previewing" });
      return;
    }
    if (isLongToken) {
      // No signed preview for long tokens — go straight to the auth gate.
      track("invite.opened", { code: "long-token" });
      setState({ phase: "ready", sessionTitle: null, venue: null, startAt: null });
      return;
    }
    setState({ phase: "invalid", reason: "This invite link looks malformed." });
    track("invite.invalid", { reason: "parse" });
  }, [parsed, isLongToken]);

  // Stage 2: preview result
  useEffect(() => {
    if (!parsed) return;
    if (previewQuery.isLoading) return;
    if (previewQuery.error) {
      setState({ phase: "error", message: "We couldn't reach the invite service." });
      return;
    }
    const res = previewQuery.data;
    if (!res) return;
    if (res.status !== "ok") {
      const reason =
        res.status === "expired"
          ? "This invite has expired."
          : res.status === "exhausted"
            ? "This invite has reached its limit."
            : res.status === "revoked"
              ? "This invite has been revoked."
              : "This invite isn't valid.";
      setState({ phase: "invalid", reason });
      track("invite.invalid", { status: res.status });
      return;
    }
    setState({
      phase: "ready",
      sessionTitle: res.session?.title ?? null,
      venue: res.session?.venueName ?? null,
      startAt: res.session?.startAt ?? null,
    });
  }, [parsed, previewQuery.isLoading, previewQuery.error, previewQuery.data]);

  // Stage 3: gated redeem on auth + ready. Gated on authConfirmed (the auth
  // client actually answered), never on !authLoading: the boot/watchdog
  // timeouts manufacture "not loading" out of "still unknown", and redeeming
  // — or walling — from unknown strands signed-in players on slow restores.
  useEffect(() => {
    if (state.phase === "needs-auth") {
      if (!authConfirmed || !user) return;
      // Late restore: the wall was rendered while the answer was unknown and
      // the session has now arrived — re-enter ready so redeem proceeds
      // instead of stranding the player at needs-auth forever.
      const res = previewQuery.data;
      setState({
        phase: "ready",
        sessionTitle: res?.status === "ok" ? (res.session?.title ?? null) : null,
        venue: res?.status === "ok" ? (res.session?.venueName ?? null) : null,
        startAt: res?.status === "ok" ? (res.session?.startAt ?? null) : null,
      });
      return;
    }
    if (state.phase !== "ready") return;
    if (!parsed && !isLongToken) return;
    if (!authConfirmed) return;
    if (!user) {
      // Park intent (belt + suspenders alongside the explicit ?redirect= param).
      stashDeepLink({
        kind: "invite",
        token: raw,
        href: `/invite/${raw}`,
      });
      track("invite.deferred", { code: parsed?.code ?? "long-token" });
      setState({ phase: "needs-auth" });
      return;
    }
    if (redeemedOnce.current) return;
    redeemedOnce.current = true;
    setState({ phase: "redeeming" });
    const redeemPromise = parsed
      ? redeem({ data: { code: parsed.code, signature: parsed.signature } }).then(
          (res) => res.sessionId ?? null,
        )
      : redeemLong({ data: { token: raw } }).then((res) => res.session_id ?? null);
    redeemPromise
      .then((sessionId) => {
        if (sessionId) {
          track("invite.redeemed", {
            code: parsed?.code ?? "long-token",
            sessionId,
          });
          setState({ phase: "redeemed", sessionId });
        } else {
          setState({ phase: "error", message: "Invite redeemed but no destination was returned." });
        }
      })
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : "Couldn't redeem this invite.";
        track("invite.error", { code: parsed?.code ?? "long-token", message: msg });
        setState({ phase: "error", message: msg });
      });
  }, [state.phase, parsed, isLongToken, raw, user, authConfirmed, previewQuery.data, redeem, redeemLong]);

  if (state.phase === "redeemed") {
    return <Navigate to="/sessions/$sessionId" params={{ sessionId: state.sessionId }} />;
  }

  // Cinematic preview when explicitly unauthed: full session card + CTA.
  // Gated on authConfirmed — rendering this from unknown is the slow-auth
  // wall flash (a signed-in player told to sign in).
  if (state.phase === "needs-auth" || (state.phase === "ready" && authConfirmed && !user)) {
    const title = previewQuery.data?.status === "ok" ? previewQuery.data.session?.title : null;
    const venue = previewQuery.data?.status === "ok" ? previewQuery.data.session?.venueName : null;
    const startAt = previewQuery.data?.status === "ok" ? previewQuery.data.session?.startAt : null;
    const when = startAt ? new Date(startAt) : null;
    const whenLabel = when
      ? when.toLocaleString(undefined, {
          weekday: "short",
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
      : null;
    return (
      <div className="relative min-h-dvh overflow-hidden bg-background">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(55% 45% at 50% 0%, oklch(0.55 0.16 160 / 0.35), transparent 70%), radial-gradient(60% 50% at 80% 110%, oklch(0.55 0.10 82 / 0.18), transparent 70%)",
          }}
        />
        <div className="relative z-10 mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-[max(env(safe-area-inset-bottom),24px)] pt-12">
          <p className="text-[10px] font-bold uppercase tracking-[0.4em] text-emerald-glow">
            {APP_BRAND} · You're invited
          </p>
          <h1 className="mt-3 font-display text-3xl font-bold leading-tight text-pearl">
            {title ?? "A premium session is waiting"}
          </h1>

          <div className="mt-6 overflow-hidden rounded-3xl border border-emerald-core/20 bg-card/60 p-5 shadow-2xl backdrop-blur-xl">
            <div className="flex items-start gap-3">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-emerald shadow-emerald-soft">
                <DiamondIcon className="h-5 w-5 text-primary-foreground" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-[0.25em] text-mist">Session</p>
                <p className="mt-1 truncate font-display text-base font-bold text-pearl">
                  {title ?? "Loading session details…"}
                </p>
              </div>
            </div>
            {venue && (
              <div className="mt-4 flex items-center gap-2 text-sm text-pearl/85">
                <span className="text-[10px] uppercase tracking-[0.25em] text-mist">Venue</span>
                <span className="truncate">{venue}</span>
              </div>
            )}
            {whenLabel && (
              <div className="mt-2 flex items-center gap-2 text-sm text-pearl/85">
                <span className="text-[10px] uppercase tracking-[0.25em] text-mist">When</span>
                <span>{whenLabel}</span>
              </div>
            )}
            <div className="mt-4 flex items-center gap-2 rounded-2xl border border-emerald-core/20 bg-emerald-core/5 px-3 py-2 text-[11px] text-emerald-glow">
              <ShieldCheck className="h-3.5 w-3.5" />
              Premium signed invite · verified
            </div>
          </div>

          <div className="mt-auto pt-8">
            <p className="text-center text-[11px] text-mist">
              Sign in to instantly join. Your invite stays attached.
            </p>
            <button
              onClick={() =>
                navigate({ to: "/login", search: { redirect: `/invite/${raw}` } as never })
              }
              className="mt-3 block w-full rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow py-3.5 font-display text-xs font-bold uppercase tracking-[0.25em] text-background shadow-emerald-soft"
            >
              Sign in to join
            </button>
            <InstalledAppBanner href={`/invite/${raw}`} source="invite" />
            <Link
              to="/"
              className="mt-3 block text-center text-[10px] uppercase tracking-[0.3em] text-mist hover:text-pearl"
            >
              Browse ILWIR first
            </Link>
            <p className="mt-6 text-center text-[10px] uppercase tracking-[0.25em] text-mist">
              Code · {raw.toUpperCase()}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const title =
    state.phase === "invalid" || state.phase === "error"
      ? "Invite unavailable"
      : state.phase === "ready" && state.sessionTitle
        ? state.sessionTitle
        : "Opening your invite";

  const subtitle =
    state.phase === "invalid"
      ? state.reason
      : state.phase === "error"
        ? state.message
        : state.phase === "ready" && state.venue
          ? state.venue
          : "Verifying premium signature…";

  const Icon =
    state.phase === "invalid" || state.phase === "error"
      ? ShieldAlert
      : state.phase === "ready"
        ? DiamondIcon
        : Loader2;

  const spinning =
    state.phase === "parsing" || state.phase === "previewing" || state.phase === "redeeming";

  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div className="max-w-sm">
        <p className="text-[10px] font-bold uppercase tracking-[0.35em] text-emerald-glow">
          {APP_BRAND}
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">{title}</h1>
        <div className="mx-auto mt-6 grid h-14 w-14 place-items-center rounded-full bg-emerald-core/15">
          <Icon
            className={`h-6 w-6 ${
              state.phase === "invalid" || state.phase === "error"
                ? "text-rose-300"
                : "text-emerald-glow"
            } ${spinning ? "animate-spin" : ""}`}
          />
        </div>
        <p className="mt-4 text-sm text-mist">{subtitle}</p>
        {(state.phase === "invalid" || state.phase === "error") && (
          <Link
            to="/"
            className="mt-6 inline-block rounded-full border border-emerald-core/30 px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-pearl"
          >
            Back to ILWIR
          </Link>
        )}
        <p className="mt-6 text-[10px] uppercase tracking-[0.25em] text-mist">
          Code · {raw.toUpperCase()}
        </p>
      </div>
    </div>
  );
}
