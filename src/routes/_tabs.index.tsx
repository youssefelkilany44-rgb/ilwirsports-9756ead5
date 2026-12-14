import * as React from "react";
import { useEffect, useRef, useState } from "react";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { useFeatureFlag } from "@/lib/feature-flags";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useQuery, useIsMutating } from "@tanstack/react-query";
import { toast } from "sonner";
import { Compass, Copy, ExternalLink } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { TunedFiltersChips } from "@/components/home/TunedFiltersChips";
import { LiveNearYou } from "@/components/LiveNearYou";
import { RegionPicker } from "@/components/location/RegionPicker";
import { LocationConfirmPrompt } from "@/components/location/LocationConfirmPrompt";
import { SmartRegionSuggestion } from "@/components/location/SmartRegionSuggestion";
import { LocationBenefitCard } from "@/components/location/LocationBenefitCard";
import { LuxuryClubIcon } from "@/components/LuxuryClubIcon";
import { SectionHeader } from "@/components/SectionHeader";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { StaffOnly } from "@/components/staff/StaffOnly";
import { DevGpsSimulator } from "@/components/dev/DevGpsSimulator";
import { getHomeFeed } from "@/lib/home.functions";
import { normalizeHomeFeed, type HomeFeed } from "@/lib/home-feed";
import { imgProps } from "@/lib/img";
import { useAuth } from "@/lib/auth";
import { isAuthError } from "@/lib/query-client";
import { logQueryError } from "@/lib/query-logger";
import { PremiumSessionCard } from "@/components/cards/PremiumSessionCard";
import { SponsorDock } from "@/components/sponsors/SponsorDock";
import { FriendActivityRail } from "@/components/social/FriendActivityRail";
import { HomeLeaderboardCard } from "@/components/home/HomeLeaderboardCard";
import { GlobalProofTiles } from "@/components/home/GlobalProofTiles";
import { PostSessionRecapCard } from "@/components/sessions/PostSessionRecapCard";
import { HomeTopMoversRail } from "@/components/home/HomeTopMoversRail";
import { HomeFeedDiagnosticsPanel } from "@/components/home/HomeFeedDiagnosticsPanel";
import { HomeCompeteCard } from "@/components/home/HomeCompeteCard";
import { HomeIntro } from "@/components/home/HomeIntro";
import { HomeGettingStarted } from "@/components/home/HomeGettingStarted";
import { LatestGuidesRail } from "@/components/seo/LatestGuidesRail";
import { getRecentPublishedArticles } from "@/lib/recent-articles.functions";
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import { useI18n } from "@/lib/i18n";
import { isDebugSurfaceVisible } from "@/lib/debug-visibility";

import { StackedDiscoveryRail } from "@/components/home/StackedDiscoveryRail";
import { MembershipHomeSpotlight } from "@/components/membership/MembershipEntry";
import { StackedAiRecommendedRail } from "@/components/home/StackedAiRecommendedRail";
import { DiscoveryPrefsSheet } from "@/components/home/DiscoveryPrefsSheet";
import { getDiscoveryFeed } from "@/lib/discovery.functions";
import { getAiRecommendations } from "@/lib/ai-recommendations.functions";
import { useMySportPrefs } from "@/hooks/use-my-sport-prefs";
import { useUserId } from "@/hooks/use-user-id";
import { readForSessionActor } from "@/lib/session-query-actor";
import { buildRails, type DiscoverySession } from "@/lib/discovery";
import {
  filterSessionsByPrefs,
  getSessionFacts,
  validateReason,
  deterministicReason,
  factBadges,
  type SessionFacts,
} from "@/lib/recommendation-text";
import { track } from "@/lib/analytics";
import { useGeoStore, haversine } from "@/lib/geo";
import { useDiscoveryOrigin } from "@/lib/discovery-origin";
import {
  CheckCircle2,
  Trophy,
  MessagesSquare,
  Loader2,
  ShoppingBag,
  AlertTriangle,
  Sliders,
  Radar,
} from "lucide-react";
import { motion, type Variants } from "framer-motion";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { PROOF_MOTION_TOKENS } from "@/components/home/proof-tiles-motion";

export const Route = createFileRoute("/_tabs/")({
  loader: async () => {
    // SSR-latest guides for the signed-out rail; a slow DB must never hang the
    // homepage, so a timeout degrades to an empty rail (the rest of the page
    // renders unchanged).
    const latestGuides = await withDeadline(
      getRecentPublishedArticles({ data: { limit: 6 } }),
      SSR_LOADER_DEADLINE_MS,
      [],
      "home latest-guides",
    );
    return { latestGuides };
  },
  head: () => ({
    meta: [
      { title: "ILWIR Sports — Malaysia's Muslim Sports Community App" },
      {
        name: "description",
        content:
          "Find futsal, badminton, padel & pickleball sessions across KL, PJ, Subang, Penang & JB. Prayer-aware. No Ego. Join free today.",
      },
      { property: "og:title", content: "ILWIR Sports — Play with the Ummah" },
      {
        property: "og:description",
        content:
          "Malaysia's premium Muslim sports community. Find brotherhood sessions, join clubs, and compete in leagues. Prayer-first. Respect always.",
      },
      // The root head supplies the live published global image and dimensions.
      { property: "og:url", content: "https://ilwirsports.app/" },
      // Spec 016 FR-016-30: own twitter card + locale (the root's generic copy
      // otherwise wins, because meta dedupes by name child-first).
      { property: "og:type", content: "website" },
      { property: "og:locale", content: "en_MY" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "ILWIR Sports — Play with the Ummah" },
      {
        name: "twitter:description",
        content:
          "Malaysia's premium Muslim sports community. Find sessions, join clubs, compete in leagues. Prayer-first. Respect always.",
      },
      // Do not override the root Twitter image with a stale hard-coded default.
      {
        name: "keywords",
        content:
          "futsal malaysia, badminton malaysia, padel malaysia, muslim sports app, sports community malaysia, ILWIR sports, football malaysia, pickleball malaysia",
      },
      { name: "geo.region", content: "MY" },
      { name: "geo.placename", content: "Kuala Lumpur, Malaysia" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          "@id": "https://ilwirsports.app/#website",
          name: "ILWIR SPORTS",
          alternateName: ["ILWIR", "ILWIR Sports Malaysia", "ilwirsports.app"],
          url: "https://ilwirsports.app/",
          description:
            "Malaysia's faith-first sports community app for finding real sessions, joining clubs, checking in by QR, and building an earned player record.",
          inLanguage: ["en-MY", "ms-MY"],
          publisher: { "@id": "https://ilwirsports.app#organization" },
        }),
      },
    ],
  }),

  component: () => (
    <FeatureGate feature="home">
      <HomeRoute />
    </FeatureGate>
  ),
});

function HomeRoute() {
  return (
    <ReportingErrorBoundary
      source="home-feed"
      fallback={({ error, reset, componentStack }) => (
        <HomeFallback error={error} reset={reset} componentStack={componentStack} />
      )}
    >
      <HomePage />
    </ReportingErrorBoundary>
  );
}

// React minified errors carry the original message in the URL hash as
// `?args[]=...`. Decoding it lets us show the real text even in prod builds.
function decodeMinifiedReactError(message: string): {
  code: string | null;
  decodedMessage: string | null;
  docsUrl: string | null;
} {
  const codeMatch = message.match(/Minified React error #(\d+)/);
  if (!codeMatch) return { code: null, decodedMessage: null, docsUrl: null };
  const code = codeMatch[1];
  const argMatches = [...message.matchAll(/[?&]args\[\]=([^&\s]+)/g)];
  const args = argMatches.map((m) => decodeURIComponent(m[1]));
  const docsUrl =
    `https://react.dev/errors/${code}` +
    (args.length ? `?${args.map((a) => `args[]=${encodeURIComponent(a)}`).join("&")}` : "");
  // Known #310 phrasing — surface a friendlier description regardless of args.
  const decodedMessage =
    code === "310"
      ? "Rendered more hooks than during the previous render. A component called a hook conditionally or after an early return."
      : args.length
        ? `React error #${code}: ${args.join(" / ")}`
        : `React error #${code}`;
  return { code, decodedMessage, docsUrl };
}

function HomeFallback({
  error,
  reset,
  componentStack,
}: {
  error: Error;
  reset: () => void;
  componentStack: string | null;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const messageSectionRef = useRef<HTMLDivElement | null>(null);
  const dialogScrollRef = useRef<HTMLDivElement | null>(null);
  const isDev = import.meta.env.DEV;
  const reactInfo = decodeMinifiedReactError(error.message);
  const ctx = {
    route: typeof window !== "undefined" ? window.location.pathname : "/",
    userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "n/a",
    timestamp: new Date().toISOString(),
    reactErrorCode: reactInfo.code,
    decodedReactMessage: reactInfo.decodedMessage,
    componentName: extractComponentName(componentStack),
    hookStack: extractHookStack(componentStack),
    keyState: {
      route: typeof window !== "undefined" ? window.location.pathname : "/",
      online: typeof navigator !== "undefined" ? navigator.onLine : null,
      devMode: isDev,
    },
  };

  // Toast on first mount so the user can quickly jump to the dialog and
  // screenshot the full details. Single shot per mount.
  const toastedRef = useRef(false);
  useEffect(() => {
    if (toastedRef.current) return;
    toastedRef.current = true;
    if (reactInfo.code) {
      toast.error(t("home.error.react", { code: reactInfo.code }), {
        description: t("home.error.openDetailsDescription"),
        action: { label: t("home.error.openDetails"), onClick: () => setOpen(true) },
        duration: 10_000,
      });
    }
  }, [reactInfo.code]);

  // When the dialog opens after an error, scroll to the message section so
  // the most important info is in frame for screenshots.
  useEffect(() => {
    if (!open) return;
    const id = window.requestAnimationFrame(() => {
      if (dialogScrollRef.current) dialogScrollRef.current.scrollTop = 0;
      messageSectionRef.current?.scrollIntoView({ block: "start", behavior: "auto" });
    });
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  const reportPayload = {
    source: "home-feed",
    message: error.message,
    decodedMessage: reactInfo.decodedMessage,
    docsUrl: reactInfo.docsUrl,
    stack: error.stack ?? null,
    componentStack,
    ...ctx,
  };

  const handleCopy = async () => {
    const text = [
      `# Error: ${error.message}`,
      reactInfo.decodedMessage ? `\nDecoded: ${reactInfo.decodedMessage}` : "",
      reactInfo.docsUrl ? `Docs: ${reactInfo.docsUrl}` : "",
      `\n## Stack trace\n${error.stack ?? "(no stack)"}`,
      `\n## Component stack\n${componentStack ?? "(none)"}`,
      `\n## Report context\n${JSON.stringify(reportPayload, null, 2)}`,
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("home.error.copied"));
    } catch {
      toast.error(t("home.error.copyFailed"));
    }
  };

  return (
    <>
      <div className="mx-5 my-12 rounded-3xl border border-border bg-card p-6 text-center shadow-elegant">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-muted">
          <AlertTriangle className="h-5 w-5 text-gold" />
        </div>
        <h2 className="mt-3 font-display text-lg font-bold text-pearl">
          {t("home.error.title")}
        </h2>
        <p className="mt-1 text-[12px] text-mist">
          {t("home.error.description")}
        </p>
        <pre className="mt-3 max-h-24 overflow-auto rounded-xl border border-border bg-graphite/60 p-2 text-left text-[10px] text-mist">
          {reactInfo.decodedMessage ?? error.message}
        </pre>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              reset();
              router.invalidate();
            }}
            className="rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-primary-foreground"
          >
            {t("home.error.tryAgain")}
          </button>
          <button
            onClick={() => setOpen(true)}
            className="rounded-full border border-border bg-card px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-pearl"
          >
            {t("home.error.details")}
          </button>
          <Link
            to="/sessions"
            className="rounded-full border border-border bg-card px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-pearl"
          >
            {t("home.error.browseSessions")}
          </Link>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[85vh] w-[calc(100vw-2rem)] max-w-lg flex-col overflow-hidden p-0">
          <DialogHeader className="shrink-0 border-b border-border px-5 py-3">
            <div className="flex items-center justify-between gap-3">
              <DialogTitle>{t("home.error.details")}</DialogTitle>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-emerald-glow hover:bg-emerald-core/15"
              >
                <Copy className="h-3 w-3" /> {t("home.error.copy")}
              </button>
            </div>
          </DialogHeader>
          <div
            ref={dialogScrollRef}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4 text-[12px]"
          >
            <div ref={messageSectionRef}>
              <p className="text-[10px] uppercase tracking-[0.2em] text-mist">{t("home.error.message")}</p>
              <p className="mt-1 break-words font-mono text-pearl">{error.message}</p>
              {reactInfo.decodedMessage && (
                <div className="mt-2 rounded-md border border-emerald-core/30 bg-emerald-core/10 p-2 text-[11px] text-emerald-glow">
                  <p className="font-semibold">{t("home.error.decoded", { code: reactInfo.code ?? "" })}</p>
                  <p className="mt-0.5 break-words text-pearl/90">{reactInfo.decodedMessage}</p>
                  {reactInfo.docsUrl && (
                    <a
                      href={reactInfo.docsUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-semibold underline-offset-2 hover:underline"
                    >
                      {t("home.error.openFullMessage")} <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
              {isDev && (
                <p className="mt-2 text-[10px] text-mist">
                  {t("home.error.devBuild")}
                </p>
              )}
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-mist">{t("home.error.stackTrace")}</p>
              <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded-md border border-border bg-graphite/60 p-2 font-mono text-[10px] text-mist">
                {error.stack ?? t("home.error.noStack")}
              </pre>
            </div>
            {componentStack && (
              <div>
                <p className="text-[10px] uppercase tracking-[0.2em] text-mist">{t("home.error.componentStack")}</p>
                <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded-md border border-border bg-graphite/60 p-2 font-mono text-[10px] text-mist">
                  {componentStack.trim()}
                </pre>
                {ctx.componentName && (
                  <p className="mt-1 text-[10px] text-mist">
                    {t("home.error.likelyCulprit")} {" "}
                    <span className="font-mono text-pearl">{ctx.componentName}</span>
                  </p>
                )}
              </div>
            )}
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-mist">{t("home.error.reportContext")}</p>
              <pre className="mt-1 overflow-x-auto whitespace-pre-wrap break-all rounded-md border border-border bg-graphite/60 p-2 font-mono text-[10px] text-mist">
                {JSON.stringify(reportPayload, null, 2)}
              </pre>
            </div>
            <p className="text-[10px] text-mist">
              {t("home.error.reportedAutomatically")}
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

// Pull the first user-land component name out of a React component stack
// (skips anonymous + framework frames like Suspense/ErrorBoundary).
function extractComponentName(componentStack: string | null): string | null {
  if (!componentStack) return null;
  const lines = componentStack
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    const match = line.match(/^(?:in\s+)?([A-Z][A-Za-z0-9_]+)/);
    if (!match) continue;
    const name = match[1];
    if (
      name === "ReportingErrorBoundary" ||
      name === "ErrorBoundary" ||
      name === "Suspense" ||
      name === "Fragment" ||
      name === "Outlet"
    ) {
      continue;
    }
    return name;
  }
  return null;
}

// Compact summary of the component stack restricted to the top-most user
// frames — handy in the report context for #310 hook-order debugging.
function extractHookStack(componentStack: string | null): string[] {
  if (!componentStack) return [];
  return componentStack
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 6);
}

/**
 * AboveFoldReveal — gentle staggered fade+rise for the first screenful.
 * Reuses PROOF_MOTION_TOKENS.subtle timing (stagger 0.06s, delayChildren 0.04s,
 * itemDuration 0.32s, ease [0.25,1,0.5,1]) so entrance motion feels consistent
 * with GlobalProofTiles. Content is tappable immediately — the motion is
 * decorative only (opacity/transform, no pointer-events gate). Reduced-motion
 * → children render instantly with no y-translate.
 */
function AboveFoldReveal({ children }: { children: React.ReactNode }) {
  const { reduced: reducedPref } = useMotionPreference();
  // SSR-safe: first client render must match server (no persisted zustand
  // store, no matchMedia). Only apply the real preference after mount,
  // otherwise framer-motion emits different `style` attrs and React logs a
  // hydration mismatch on the wrapper div.
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const reduced = mounted ? reducedPref : false;
  const container: Variants = {
    hidden: {},
    show: {
      transition: { staggerChildren: 0.035, delayChildren: 0.02 },
    },
  };
  const item: Variants = reduced
    ? {
        hidden: { opacity: 0 },
        show: { opacity: 1, transition: { duration: 0.12 } },
      }
    : {
        hidden: { opacity: 0, y: 6 },
        show: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.22, ease: PROOF_MOTION_TOKENS.subtle.itemEasing },
        },
      };
  const kids = React.Children.toArray(children);
  return (
    <motion.div variants={container} initial="hidden" animate="show">
      {kids.map((child, i) => (
        <motion.div key={i} variants={item}>
          {child}
        </motion.div>
      ))}
    </motion.div>
  );
}

function HomeSkeleton() {
  // Mirrors the REAL above-the-fold order in HomePage:
  //   hero greeting → GlobalProofTiles (3-col grid) → LiveNearYou card →
  //   HomeLeaderboardCard → HomeCompeteCard → HomeTopMoversRail (h-scroller).
  // Below-the-fold rails (AI/Discovery/Friends/etc.) are intentionally NOT
  // skeletoned — they pop in as their queries settle.
  //
  // The hero is NOT a grey rectangle any more. This branch is what the server
  // renders (the feed query never has data during SSR), so it was the entire
  // homepage as far as a crawler, a link preview or an AdSense reviewer was
  // concerned: 397 characters of tab bar and footer, measured 2026-09-07. It is
  // also what a person on a slow connection reads while they wait.
  const { t } = useI18n();
  const { latestGuides } = Route.useLoaderData();
  return (
    <div
      data-testid="home-skeleton"
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={t("home.loading")}
    >
      <HomeIntro />
      <HomeGettingStarted />
      <LatestGuidesRail
        items={latestGuides}
        eyebrow={t("clubs.tab.explore")}
        title={t("footer.sportsGuides")}
      />
      <div className="animate-pulse">

      {/* GlobalProofTiles — 3-col grid */}
      <section className="mx-5 mt-6 grid grid-cols-3 gap-2.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[72px] rounded-2xl border border-border bg-card" />
        ))}
      </section>

      {/* LiveNearYou hero-card */}
      <div className="mx-5 mt-5 h-[120px] rounded-3xl border border-border bg-card" />

      {/* HomeLeaderboardCard + HomeCompeteCard */}
      <div className="mx-5 mt-4 h-[104px] rounded-3xl border border-border bg-card" />
      <div className="mx-5 mt-3 h-[104px] rounded-3xl border border-border bg-card" />

      {/* HomeTopMoversRail — horizontal scroller of 160px cards */}
      <div className="mt-5 flex snap-x snap-mandatory items-stretch gap-3 overflow-x-hidden px-5 pb-2">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-[190px] w-[160px] shrink-0 snap-start rounded-3xl border border-border bg-card"
          />
        ))}
        </div>
      </div>
    </div>
  );
}

function HomePage() {
  const { t, locale } = useI18n();
  const { latestGuides } = Route.useLoaderData();
  const fetchFeed = useServerFn(getHomeFeed);
  const homeStoreFlagEnabled = useFeatureFlag("home_store_drops").enabled;
  const { isAuthenticated, loading: authLoading } = useAuth();
  const geoStatus = useGeoStore((s) => s.status);
  const degradedRef = useRef<null | "timeout" | "error">(null);
  const [degraded, setDegraded] = useState<null | "timeout" | "error">(null);
  const toastedDegradedRef = useRef(false);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["home-feed"],
    // The _tabs route guard already enforces a real session before this
    // component mounts. We always fetch — never gate on `isAuthenticated`,
    // which would leave the UI stuck on a skeleton if the auth snapshot
    // briefly disagrees with the guard's verdict.
    queryFn: async () => {
      // Hard 7s timeout: if the server fn hangs (cold worker, slow DB, one of
      // the parallel queries stalls) stop waiting without caching empty success.
      // React Query retains previously loaded data until the controlled retry.
      degradedRef.current = null;
      // Wrap the server-fn call so that if the timeout wins the race, a
      // later rejection (e.g. 401 thrown Response → "[object Response]")
      // does NOT surface as an unhandledrejection / blank-screen runtime
      // error. We log auth errors quietly and other errors via the logger.
      const feedPromise = fetchFeed({ data: {} as any }).catch((err) => {
        if (isAuthError(err)) {
          degradedRef.current = degradedRef.current ?? "error";
          return null;
        }
        logQueryError(["home-feed"], err, { source: "home-feed.query" });
        degradedRef.current = "error";
        return null;
      });
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 7000));
      const result = await Promise.race([feedPromise, timeout]);
      if (result == null) {
        if (degradedRef.current == null) {
          logQueryError(["home-feed"], new Error("home-feed timeout (7s)"), {
            source: "home-feed.timeout",
          });
          degradedRef.current = "timeout";
        }
        throw new Error("Home feed unavailable");
      }
      return result;
    },
    retry: false,
    throwOnError: false,
    meta: { errorHandledLocally: true },
    // DB-load: the feed fans out to several reads per call — reuse it for
    // 5 min across tab switches and never re-run on window focus.
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    gcTime: 10 * 60_000,
    placeholderData: (prev) => prev,
  });

  // Surface a degraded-feed banner + one-shot toast on failed reads. Clears on a
  // successful refetch lands.
  useEffect(() => {
    if (isFetching) return;
    const next = degradedRef.current;
    setDegraded(next);
    if (next && !toastedDegradedRef.current) {
      toastedDegradedRef.current = true;
      toast.error(next === "timeout" ? t("home.feedSlow") : t("home.feedError"), {
        description: t("home.retryDescription"),
        action: { label: t("home.retry"), onClick: () => refetch() },
        duration: 8_000,
      });
    }
    if (!next) toastedDegradedRef.current = false;
  }, [data, isFetching, refetch]);

  // Skeleton ONLY during the very first fetch with no cached data. Auth
  // hydration is handled by the route guard, so we don't gate on authLoading
  // here — otherwise a brief auth-snapshot race could lock the UI.
  if (isLoading && !data) return <HomeSkeleton />;
  // Defensive: if we somehow rendered with no auth (shouldn't happen since
  // the guard redirects), still show a static skeleton instead of crashing.
  if (!isAuthenticated && authLoading) return <HomeSkeleton />;

  const feed: HomeFeed = normalizeHomeFeed(data);
  const greetingName = feed.profile?.display_name?.split(" ")[0] ?? t("home.greetingDefaultName");
  const {
    sessions,
    joinedCounts,
    preferredDistanceKm,
    liveCount,
    liveSessionId,
    clubs,
    products,
    whatsapp,
    stats,
    latestPostSessionRecap,
  } = feed;
  const isDegraded = degraded !== null;

  return (
    <div>
      {isDegraded ? (
        <div
          data-testid="home-feed-degraded-banner"
          role="status"
          className="mx-5 mt-3 flex items-start gap-2 rounded-2xl border border-gold/30 bg-gold/5 px-3 py-2 text-[11.5px] text-pearl"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-gold" aria-hidden />
          <div className="flex-1">
            <p className="font-semibold">
              {degraded === "timeout" ? t("home.feedSlow") : t("home.feedError")}
            </p>
            <p className="text-mist">{t("home.limited")}</p>
            {data && <p className="text-mist">{t("tabs.home.staleData")}</p>}
          </div>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            data-testid="home-feed-retry"
            className="shrink-0 rounded-full bg-gradient-emerald px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.18em] text-primary-foreground disabled:opacity-60"
          >
            {isFetching ? t("home.retrying") : t("home.retry")}
          </button>
        </div>
      ) : null}
      {/* Hero greeting — cinematic aurora */}
      {/*
        T081 / D11-F2 — this section is deliberately OUTSIDE AboveFoldReveal.
        The Phase D trace put 2364 ms of the 2666 ms LCP into load delay: the
        hero heading (the page's h1) is the LCP element, and it was gated behind an opacity-0
        entrance animation, so it could not paint until React hydrated. An
        element at opacity 0 is not a painted LCP candidate. Keep the hero
        ungated; the staggered motion below is where the effect actually reads.
        Do not "tidy" this back inside the wrapper.
      */}
      <section className="relative px-5 pt-6 overflow-hidden">
          {/* AURORA BACKDROP */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 -top-10 h-[360px] -z-10"
          >
            {/* Base deep radial */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(70% 80% at 30% 0%, oklch(0.45 0.16 160 / 0.32), transparent 65%), radial-gradient(60% 70% at 90% 10%, oklch(0.55 0.14 180 / 0.18), transparent 70%)",
              }}
            />
            {/* Gold accent streak */}
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(40% 50% at 75% 30%, oklch(0.78 0.15 92 / 0.18), transparent 75%)",
              }}
            />
            {/* Islamic 8-point star lattice */}
            <svg
              aria-hidden
              className="absolute inset-0 h-full w-full opacity-[0.07]"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <pattern
                  id="ilwir-star-lattice"
                  x="0"
                  y="0"
                  width="44"
                  height="44"
                  patternUnits="userSpaceOnUse"
                >
                  <path
                    d="M22 4 L26 14 L36 14 L28 21 L31 31 L22 25 L13 31 L16 21 L8 14 L18 14 Z"
                    fill="none"
                    stroke="oklch(0.85 0.12 92)"
                    strokeWidth="0.6"
                  />
                  <circle cx="22" cy="22" r="1" fill="oklch(0.85 0.12 92)" />
                </pattern>
              </defs>
              <rect width="100%" height="100%" fill="url(#ilwir-star-lattice)" />
            </svg>
            {/* The subtle star lattice carries the brand identity without competing motion. */}
          </div>

          <div className="relative flex items-start justify-between gap-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-mist">
              {t("home.greeting", { name: greetingName })}
            </p>
            <RegionPicker />
          </div>
          <h1 className="relative mt-1 font-display text-[28px] font-bold leading-[1.05] text-pearl">
            {t("home.hero.title")}
          </h1>
          <span
            aria-hidden
            className="relative mt-3 block h-px w-16 rounded-full bg-gradient-emerald"
          />
          <div className="relative mt-4 flex flex-wrap items-center gap-2">
            <Link
              to="/sessions/map"
              aria-label={t("home.discoveryMap")}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-core px-4 py-2 text-[12px] font-bold tracking-[0.02em] text-onyx shadow-[0_6px_20px_-10px_rgba(0,0,0,0.7)] transition-colors hover:bg-emerald-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow active:scale-[0.99]"
            >
              <Radar className="h-3.5 w-3.5 text-onyx" />
              {t("home.discoveryMap")}
            </Link>
            <Link
              to="/discover"
              // D11-F5 (WCAG 2.5.3) — the name must contain the visible text.
              // The link shows the translated label ("Discover ILWIR"); the
              // description alone as the name left none of it in there, so the
              // label leads and the description follows.
              aria-label={`${t("home.discover.label")} — ${t("home.discover.aria")}`}
              className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 py-2 text-[12px] font-semibold tracking-normal text-gold underline-offset-4 transition hover:text-pearl hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
            >
              <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {t("home.discover.label")}
            </Link>
          </div>
        </section>

        <AboveFoldReveal>
        <LocationConfirmPrompt className="mx-5 mt-4" />
        <SmartRegionSuggestion className="mx-5 mt-4" />
        <LocationBenefitCard className="mx-5 mt-4" />
        <PostSessionRecapCard session={latestPostSessionRecap} />

        <LiveNearYou
          sessions={sessions as any}
          joinedCounts={joinedCounts}
          preferredDistanceKm={preferredDistanceKm ?? 15}
          locationStatus={geoStatus}
          liveSessionId={liveSessionId ?? undefined}
        />

        {/* ── GLOBAL PROOF TILES ── */}
        {/* Spec036 A90 — real validated public sessions, not all hosted, joined or currently open. */}
        <GlobalProofTiles sessions={stats?.validatedSessions} sessionsState={stats?.validatedSessionsState ?? null} clubs={stats?.clubs} mvps={stats?.mvps} />

        {/* Home → Leaderboards entry card (Part 2) */}
        <HomeLeaderboardCard />

        {/* Compete · Flex Leagues entry */}
        <HomeCompeteCard />

        {/* Weekly Top Movers — players climbing the XP board fastest */}
        <HomeTopMoversRail />
      </AboveFoldReveal>

      {/* 022 W5 — the panel renders only when the staff lens is ON and the server confirms admin. */}
      <HomeFeedDiagnosticsPanel />

      {/* Smart Discovery rails */}
      <DiscoveryFeed />

      <FriendActivityRail />

      {/* Public, session-independent ILWIR Arena. Staff shortcuts retain their own gate. */}
        <Link
          to="/arena"
          className="mx-3 my-2 flex items-center justify-between gap-3 rounded-3xl border border-white/10 bg-gradient-to-br from-emerald-500/15 via-cyan-500/10 to-fuchsia-500/10 p-4 ring-1 ring-white/10 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
          aria-label="Open ILWIR Arena — a free standalone timer and scoreboard"
        >
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-200/80">
              FREE · STANDALONE
            </div>
            <div className="mt-0.5 text-base font-black text-white">ILWIR Arena</div>
            <div className="mt-0.5 text-xs text-white/70">
              {t("home.staff.timer")}
            </div>
          </div>
          <div className="shrink-0 rounded-full bg-emerald-400 px-4 py-2 text-xs font-black uppercase tracking-[0.24em] text-black">
            {t("home.open")}
          </div>
        </Link>

      {/* Membership spotlight (free users only, flag-gated) */}
      <MembershipHomeSpotlight />

      {/* WhatsApp Communities */}
      {whatsapp.length > 0 && (
        <>
          <SectionHeader eyebrow={t("home.verified")} title={t("home.whatsappCommunities")} />
          <div className="space-y-2 px-5">
            {whatsapp.map((w: any) => (
              <div
                key={w.id}
                className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4"
              >
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-core/15">
                  <MessagesSquare className="h-5 w-5 text-emerald-glow" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate font-display text-sm font-semibold text-pearl">
                    {w.name}
                    {w.verified && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-glow" />}
                  </p>
                  <p className="text-[11px] text-mist">
                    {t("home.communityMeta", {
                      region: w.region ?? "—",
                      count: w.members_estimate ?? 0,
                    })}
                  </p>
                </div>
                <a
                  href={w.invite_url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-glow"
                >
                  {t("home.join")}
                </a>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Jersey drops */}
      {homeStoreFlagEnabled && (
        <>
          <SectionHeader
            eyebrow={t("home.drops")}
            title={t("home.jerseyDrops")}
            action={
              <Link
                to="/store"
                className="text-[10.5px] font-bold uppercase tracking-[0.22em] text-gold transition hover:text-gold/80"
              >
                {t("home.seeAll")}
              </Link>
            }
          />
          {isFetching && products.length === 0 ? (
            <div className="grid grid-cols-2 gap-3 px-5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="overflow-hidden rounded-3xl border border-border/60 bg-gradient-to-b from-card/60 to-card/30 shadow-depth-2"
                >
                  <div className="aspect-[4/5] w-full animate-pulse bg-graphite/80" />
                  <div className="flex items-end justify-between gap-2 p-3">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="h-3 w-3/4 animate-pulse rounded bg-graphite/80" />
                      <div className="h-2.5 w-1/3 animate-pulse rounded bg-graphite/60" />
                    </div>
                    <div className="h-8 w-8 animate-pulse rounded-full bg-graphite/80" />
                  </div>
                </div>
              ))}
            </div>
          ) : products.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 px-5">
              {products.slice(0, 4).map((p: any) => {
                const img = (p.product_images ?? []).sort(
                  (a: any, b: any) => (a.position ?? 0) - (b.position ?? 0),
                )[0]?.url;
                return (
                  <Link
                    key={p.id}
                    to="/store"
                    className="group relative block overflow-hidden rounded-3xl border border-border/60 bg-gradient-to-b from-card/80 to-card/40 backdrop-blur-md shadow-depth-2 transition-all hover:border-gold/30 hover:shadow-[0_8px_32px_-8px_oklch(0.78_0.15_92_/_0.25)] hover:scale-[1.02] active:scale-[0.98]"
                  >
                    <div className="relative aspect-[4/5] w-full overflow-hidden bg-graphite">
                      {img ? (
                        <img
                          {...imgProps(img, { width: 240, quality: 70 })}
                          alt={p.title ?? t("home.productImage")}
                          className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center text-mist">
                          <ShoppingBag className="h-8 w-8" />
                        </div>
                      )}
                    </div>
                    <div className="flex items-end justify-between gap-2 p-3">
                      <div className="min-w-0">
                        <p className="truncate font-display text-[13px] font-semibold text-pearl">
                          {p.title}
                        </p>
                        <p className="text-[11px] text-mist">
                          {p.currency ?? "MYR"} {new Intl.NumberFormat(locale).format(p.price_cents / 100)}
                        </p>
                      </div>
                      <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-gold to-gold/70 text-onyx shadow-[0_4px_12px_-4px_oklch(0.78_0.15_92_/_0.5)] transition-transform group-hover:scale-110">
                        +
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="mx-5 rounded-3xl border border-dashed border-gold/30 bg-gradient-to-br from-card/60 to-card/30 px-5 py-8 text-center backdrop-blur-md">
              <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-gold/20 to-gold/5 ring-1 ring-gold/30">
                <ShoppingBag className="h-6 w-6 text-gold" />
              </div>
              <p className="font-display text-[14px] font-semibold text-pearl">
                {t("home.noDrops")}
              </p>
              <p className="mx-auto mt-1 max-w-xs text-[12px] leading-relaxed text-mist">
                {t("home.noDropsBody")}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void refetch();
                    toast(t("home.checkingDrops"));
                  }}
                  disabled={isFetching}
                  className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-gold transition hover:bg-gold/20 disabled:opacity-50"
                >
                  {isFetching ? t("store.refreshing") : t("home.refreshProducts")}
                </button>
                <Link
                  to="/store"
                  className="inline-flex items-center gap-1 rounded-full border border-border/60 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-pearl/80 transition hover:text-pearl"
                >
                  {t("home.browseStore")}
                </Link>
              </div>
            </div>
          )}
        </>
      )}

      {/* Explore clubs — compact module */}
      {clubs.length > 0 && (
        <Link
          to="/clubs"
          className="group mx-5 mt-6 block overflow-hidden rounded-3xl border border-emerald-core/30 bg-gradient-to-br from-emerald-core/15 via-card/80 to-card/40 shadow-[0_8px_40px_-12px_oklch(0.45_0.16_160_/_0.4)] backdrop-blur-md transition-transform duration-300 hover:-translate-y-0.5"
        >
          {/* Islamic arch decorative element */}
          <svg
            aria-hidden
            viewBox="0 0 120 12"
            preserveAspectRatio="none"
            className="block h-3 w-full opacity-50"
          >
            <path
              d="M0 12 C20 0, 40 0, 60 6 C80 12, 100 12, 120 0"
              fill="none"
              stroke="oklch(0.78 0.15 92)"
              strokeWidth="0.6"
            />
          </svg>
          <div className="flex items-center gap-3 p-4">
            <LuxuryClubIcon size={48} />
            <div className="min-w-0 flex-1">
              <p className="font-display text-[16px] font-extrabold tracking-tight text-pearl">
                {t("home.exploreClubs")}
              </p>
              <div className="lux-marquee mt-0.5 space-y-0.5">
                <div className="lux-marquee-row">
                  <div className="lux-marquee-track lux-marquee-ltr">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <span key={`a${i}`} className="lux-marquee-item">
                        {t("home.pillar.iman")} <span className="text-emerald-glow/60">·</span>{" "}
                        {t("home.pillar.leadership")} <span className="text-emerald-glow/60">·</span>{" "}
                        {t("home.pillar.workrate")} <span className="text-emerald-glow/60">·</span>{" "}
                        {t("home.pillar.ikhlas")} <span className="text-emerald-glow/60">·</span>{" "}
                        {t("home.pillar.respect")} <span className="text-emerald-glow/60">·</span>
                        <span className="text-emerald-glow/60">·</span>
                      </span>
                    ))}
                  </div>
                </div>
                <div className="lux-marquee-row">
                  <div className="lux-marquee-track lux-marquee-rtl">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <span key={`b${i}`} className="lux-marquee-item lux-marquee-item--gold">
                        {t("home.pillar.respect")} <span className="text-gold">·</span>{" "}{t("home.pillar.ikhlas")}{" "}
                        <span className="text-gold">·</span>{" "}{t("home.pillar.workrate")}{" "}
                        <span className="text-gold">·</span>{" "}{t("home.pillar.leadership")}{" "}
                        <span className="text-gold">·</span>{" "}{t("home.pillar.iman")}{" "}
                        <span className="text-gold">·</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
              <style>{`
                .lux-marquee-row {
                  position: relative;
                  overflow: hidden;
                  mask-image: linear-gradient(to right, transparent, #000 12%, #000 88%, transparent);
                  -webkit-mask-image: linear-gradient(to right, transparent, #000 12%, #000 88%, transparent);
                }
                .lux-marquee-track {
                  display: inline-flex;
                  white-space: nowrap;
                  will-change: transform;
                }
                .lux-marquee-item {
                  display: inline-block;
                  padding-right: 1.25rem;
                  font-size: 10px;
                  letter-spacing: 0.18em;
                  text-transform: uppercase;
                  color: oklch(0.78 0.08 158);
                  font-weight: 600;
                }
                .lux-marquee-item--gold { color: oklch(0.82 0.10 82); }
                .lux-marquee-ltr { animation: lux-marquee-ltr 22s linear infinite; }
                .lux-marquee-rtl { animation: lux-marquee-rtl 26s linear infinite; }
                @keyframes lux-marquee-ltr {
                  0%   { transform: translateX(0); }
                  100% { transform: translateX(-50%); }
                }
                @keyframes lux-marquee-rtl {
                  0%   { transform: translateX(-50%); }
                  100% { transform: translateX(0); }
                }
              `}</style>
            </div>
            <span className="rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-5 py-2.5 font-display text-[11px] font-bold uppercase tracking-[0.22em] text-onyx shadow-[0_4px_16px_-4px_oklch(0.45_0.16_160_/_0.5)] transition-all hover:shadow-[0_8px_24px_-4px_oklch(0.45_0.16_160_/_0.7)] hover:scale-[1.03] active:scale-[0.98]">
              {t("home.explore")}
            </span>
          </div>
        </Link>
      )}

      {/* Sponsor dock — premium "Powered by" surface */}
      <SponsorDock variant="full" />

      {/* 5 Pillars — Islamic premium strip */}
      <div className="relative mx-5 mt-8 mb-2 overflow-hidden rounded-2xl border border-gold/20 bg-gradient-to-b from-gold/[0.04] to-transparent px-4 py-5">
        {/* Decorative top border */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-8 top-0 h-px"
          style={{
            background:
              "linear-gradient(90deg, transparent, color-mix(in oklab, var(--gold,#d4af37) 75%, transparent) 50%, transparent)",
          }}
        />
        <p className="text-center text-[9px] font-semibold uppercase tracking-[0.42em] text-gold/70">
          {t("home.pillarsTitle")}
        </p>
        <div className="mt-2.5 flex items-center justify-center gap-2 flex-wrap">
          {[
            "home.pillar.iman",
            "home.pillar.leadership",
            "home.pillar.workrate",
            "home.pillar.ikhlas",
            "home.pillar.respect",
          ].map((key, i, arr) => (
            <span key={key} className="flex items-center gap-2">
              <span className="font-display text-[12px] font-bold uppercase tracking-[0.2em] text-pearl/90">
                {t(key)}
              </span>
              {i < arr.length - 1 && (
                <span aria-hidden className="h-1 w-1 rounded-full bg-gold/60" />
              )}
            </span>
          ))}
        </div>
        <p className="mt-3 text-center text-[10px] font-semibold uppercase tracking-[0.32em] text-mist">
          {t("home.noEgo")}
        </p>
        {/* Decorative bottom border */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-12 bottom-0 h-px opacity-60"
          style={{
            background:
              "linear-gradient(90deg, transparent, color-mix(in oklab, var(--gold,#d4af37) 50%, transparent), transparent)",
          }}
        />
      </div>
      {/* Make verified public guidance available after hydration as well as SSR. */}
      {!isAuthenticated && <HomeGettingStarted />}
      {!isAuthenticated && (
        <div className="mx-5">
          <LatestGuidesRail
            items={latestGuides}
            eyebrow={t("clubs.tab.explore")}
            title={t("footer.sportsGuides")}
          />
        </div>
      )}
    </div>
  );
}

function DiscoveryFeed() {
  const { t } = useI18n();
  const fetchFeed = useServerFn(getDiscoveryFeed);
  const fetchAi = useServerFn(getAiRecommendations);
  const actor = useUserId() ?? null;
  const { isAuthenticated } = useAuth();
  // Honor the same GPS/region choice as Home radar, Sessions and Map.
  const discoveryOrigin = useDiscoveryOrigin();
  const lat = discoveryOrigin.lat;
  const lng = discoveryOrigin.lng;
  const area = discoveryOrigin.label;
  const geoStatus = useGeoStore((s) => s.status);
  const TUNE_OPEN_KEY = "ilwir.tuneSheet.open";
  // SSR-safe: never read sessionStorage during initial render (would mismatch
  // hydration). Start closed on both server + first client render, then sync
  // the persisted "open" state in an effect after mount.
  const [prefsOpen, setPrefsOpenRaw] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (sessionStorage.getItem(TUNE_OPEN_KEY) === "1") setPrefsOpenRaw(true);
    } catch {
      /* ignore */
    }
  }, []);
  const [focusField, setFocusField] = useState<
    import("@/components/home/DiscoveryPrefsSheet").PrefsField | null
  >(null);
  const [initialReset, setInitialReset] = useState(false);
  const setPrefsOpen = (v: boolean) => {
    setPrefsOpenRaw(v);
    if (typeof window !== "undefined") {
      try {
        if (v) sessionStorage.setItem(TUNE_OPEN_KEY, "1");
        else sessionStorage.removeItem(TUNE_OPEN_KEY);
      } catch {}
    }
    if (!v) {
      setFocusField(null);
      setInitialReset(false);
    }
  };
  const openSheetForField = (f: import("@/components/home/DiscoveryPrefsSheet").PrefsField) => {
    setFocusField(f);
    setInitialReset(false);
    setPrefsOpen(true);
  };
  const openSheetForReset = () => {
    setFocusField(null);
    setInitialReset(true);
    setPrefsOpen(true);
  };
  const savingPrefsCount =
    useIsMutating({ mutationKey: ["my-sport-prefs", "save", actor] }) +
    useIsMutating({ mutationKey: ["my-sport-prefs", "reset", actor] });
  const savingPrefs = savingPrefsCount > 0;

  // Personal preferences never share the public catalogue cache or another actor's placeholder.
  const { data: prefsData } = useMySportPrefs(isAuthenticated);
  useEffect(() => {
    if (!prefsData) return;
    if (prefsData.prefs) return;
    if (typeof window === "undefined") return;
    try {
      const k = "ilwir.prefs.prompted";
      if (sessionStorage.getItem(k) === "1") return;
      sessionStorage.setItem(k, "1");
    } catch {}
    setPrefsOpen(true);
  }, [prefsData]);

  const { data } = useQuery({
    queryKey: ["discovery-feed", actor, lat, lng, area],
    enabled: isAuthenticated && !!actor,
    queryFn: async () => {
      try {
        return (await readForSessionActor(actor, () => fetchFeed({ data: { lat, lng, area } as any }))) ?? null;
      } catch (err) {
        if (isAuthError(err)) return null;
        logQueryError(["discovery-feed"], err, { source: "discovery-feed.query" });
        return null;
      }
    },
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    placeholderData: undefined,
  });

  const sessionsRaw = (data?.sessions ?? []) as DiscoverySession[];
  const geo = data?.geo ?? null;
  const joinedCounts = (data?.joinedCounts ?? {}) as Record<string, number>;
  const friendsJoined = (data?.friendsJoined ?? {}) as Record<string, number>;
  const effectivePrefs = prefsData?.prefs ?? null;
  const radiusKm = Number(effectivePrefs?.preferred_distance_km ?? 0) || 0;

  // STEP 1 — deterministic backend filter. Distance / sport / skill / time
  // band / capacity are enforced here; AI never overrides them.
  const sessionsFiltered = filterSessionsByPrefs(sessionsRaw, {
    prefs: effectivePrefs,
    geo,
    joinedCounts,
  });
  // Attach distance_km when GPS is available so home cards show "X.X km away"
  // matching the sessions list. When geo is missing, distance_km stays null and
  // PremiumSessionCard falls back to the same "Distance unavailable" wording.
  const sessions = sessionsFiltered.map((s: any) =>
    geo && typeof s?.lat === "number" && typeof s?.lng === "number"
      ? { ...s, distance_km: haversine(geo.lat, geo.lng, s.lat, s.lng) }
      : s,
  );

  // STEP 2 — build the AI candidate payload from the FILTERED list, with
  // deterministic facts attached so the model can't hallucinate weekday,
  // time band, distance, or "today" claims.
  const now = new Date();
  const candidates = sessions.slice(0, 30).map((s) => {
    const f = getSessionFacts(s, {
      now,
      geo,
      radiusKm: radiusKm || 25,
      joined: joinedCounts[s.id] ?? 0,
      friendsJoined: friendsJoined[s.id] ?? 0,
    });
    return {
      id: s.id,
      title: s.title ?? null,
      sport: f.sport,
      start_at: s.start_at,
      venue: f.venue,
      distance_km: f.distanceKm,
      spots_left: f.spotsLeft,
      capacity: s.capacity ?? null,
      min_skill: s.min_skill ?? null,
      fee_cents: s.fee_cents ?? null,
      friends_joined: f.friendsJoined,
      weekday: f.weekday,
      time_band: f.timeBand,
      is_today: f.isToday,
      is_tomorrow: f.isTomorrow,
      distance_bucket: f.distanceBucket,
    };
  });

  const candidateKey = candidates.map((c) => c.id).join(",");
  const { data: aiData } = useQuery({
    queryKey: ["discovery-ai", actor, candidateKey],
    enabled: isAuthenticated && !!actor && candidates.length >= 3,
    queryFn: async () => {
      try {
        return (await readForSessionActor(actor, () => fetchAi({ data: { candidates } }))) ?? null;
      } catch (err) {
        if (isAuthError(err)) return null;
        logQueryError(["discovery-ai"], err, { source: "discovery-ai.query" });
        return null;
      }
    },
    staleTime: 10 * 60_000,
    gcTime: 30 * 60_000,
    placeholderData: undefined,
  });

  if (!data) return null;
  if (sessions.length === 0) {
    const noResultsCopy =
      sessionsRaw.length > 0
        ? "No sessions match your tuned filters yet."
        : "No upcoming sessions yet — be the first to host.";
    return (
      <>
        <TunedFiltersChips
          prefs={prefsData?.prefs ?? null}
          sports={prefsData?.sports ?? []}
          onTune={() => setPrefsOpen(true)}
          onEditField={openSheetForField}
          onClear={openSheetForReset}
        />
        <div className="mx-5 mt-6 rounded-3xl border border-border bg-card p-6 text-center">
          <p className="text-sm text-mist">{noResultsCopy}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            {sessionsRaw.length > 0 && (
              <button
                type="button"
                onClick={() => setPrefsOpen(true)}
                className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-glow"
              >
                {t("tabs.home.adjustFilters")}
              </button>
            )}
            <Link
              to="/sessions/new"
              className="rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground"
            >
              {t("tabs.home.hostSession")}
            </Link>
          </div>
        </div>
        <DiscoveryPrefsSheet
          open={prefsOpen}
          onOpenChange={setPrefsOpen}
          focusField={focusField}
          initialReset={initialReset}
        />
      </>
    );
  }
  const rails = buildRails(sessions, {
    now,
    geo: data.geo ?? null,
    area: data.area ?? null,
    prefs: effectivePrefs,
    joinedCounts: new Map(Object.entries(joinedCounts)),
    friendsJoined: new Map(Object.entries(friendsJoined)),
    viewVelocity: new Map(Object.entries(data.viewVelocity ?? {})),
    prayerStreak: (data as any).prayerStreak ?? 0,
  });

  // STEP 3 — validate AI captions against the real session facts. Anything
  // that contradicts weekday / time / today / nearby / friend count is
  // replaced with a deterministic caption built from backend truth.
  const factsById = new Map(
    sessions.map((s) => [
      s.id,
      getSessionFacts(s, {
        now,
        geo,
        radiusKm: radiusKm || 25,
        joined: joinedCounts[s.id] ?? 0,
        friendsJoined: friendsJoined[s.id] ?? 0,
      }),
    ]),
  );
  const aiPicks = (aiData?.recommendations ?? [])
    .map((p) => {
      const f = factsById.get(p.sessionId);
      if (!f) return null;
      const validation: ReturnType<typeof validateReason> = p.reason
        ? validateReason(p.reason, f)
        : { ok: false, rule: "empty" };
      let reason = p.reason;
      if (!validation.ok) {
        reason = deterministicReason(f);
        track("ai_caption_rejected", {
          session_id: p.sessionId,
          rule: validation.rule,
          detail: (validation as { detail?: string }).detail ?? null,
          original: (p.reason ?? "").slice(0, 200),
          replacement: reason,
        });
      }
      return { sessionId: p.sessionId, reason, facts: f };
    })
    .filter((p): p is { sessionId: string; reason: string; facts: SessionFacts } => Boolean(p));
  const friendsPerSession = (data as any).friendsPerSession ?? {};
  return (
    <>
      <div className="mt-6 flex items-center justify-between px-5">
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-mist">
          {t("home.discovery.header")}
        </p>
        <button
          type="button"
          onClick={() => setPrefsOpen(true)}
          disabled={savingPrefs}
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-core/30 bg-emerald-core/10 px-3 py-1.5 text-[11px] font-semibold text-emerald-glow transition-colors hover:border-emerald-core hover:bg-emerald-core/15 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {savingPrefs ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sliders className="h-3.5 w-3.5" />
          )}
          {savingPrefs ? t("home.prefs.updating") : t("home.prefs.playStyle")}
        </button>
      </div>
      <TunedFiltersChips
        prefs={prefsData?.prefs ?? null}
        sports={prefsData?.sports ?? []}
        onTune={() => setPrefsOpen(true)}
        onEditField={openSheetForField}
        onClear={openSheetForReset}
      />
      <div className="relative">
        {savingPrefs && (
          <div
            aria-live="polite"
            className="pointer-events-none absolute left-1/2 top-2 z-20 -translate-x-1/2 rounded-full border border-emerald-core/40 bg-graphite/80 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-glow shadow-emerald-soft backdrop-blur"
          >
            <span className="inline-flex items-center gap-1.5">
              <Loader2 className="h-3 w-3 animate-spin" /> {t("home.prefs.updatingRails")}
            </span>
          </div>
        )}
        <div
          className={
            "transition-opacity duration-300 " +
            (savingPrefs ? "pointer-events-none opacity-60" : "opacity-100")
          }
          aria-busy={savingPrefs || undefined}
        >
          {aiPicks.length > 0 && (
            <StackedAiRecommendedRail
              sessions={sessions}
              picks={aiPicks}
              source={(aiData as { source?: string } | undefined)?.source === "local" ? "local" : "ai"}
            />
          )}
          {rails.map((r) => (
            <StackedDiscoveryRail
              key={r.id}
              rail={r}
              friendsPerSession={friendsPerSession}
              joinedCounts={data.joinedCounts ?? {}}
            />
          ))}
        </div>
      </div>
      <DiscoveryPrefsSheet
        open={prefsOpen}
        onOpenChange={setPrefsOpen}
        focusField={focusField}
        initialReset={initialReset}
      />
      {isDebugSurfaceVisible() ? (
        <StaffOnly>
          <DevGpsSimulator />
        </StaffOnly>
      ) : null}
    </>
  );
}
