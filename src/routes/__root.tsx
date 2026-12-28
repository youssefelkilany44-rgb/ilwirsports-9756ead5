import type { ErrorComponentProps } from "@tanstack/react-router";
import { track } from "@/lib/analytics";
import { lazy, Suspense, useEffect } from "react";
import { MotionConfig } from "framer-motion";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { Toaster } from "sonner";
import { BottomNav } from "@/components/layout/BottomNav";
import { AdSlot, isWorshipSurface } from "@/components/ads/AdSlot";
import { TikTokPixelLoader } from "@/components/ads/TikTokPixelLoader";
import { MonetagVignetteLive } from "@/components/ads/MonetagVignetteLive";
import { MonetagDirectLinkCard, isMonetagPublicFooterRoute } from "@/components/ads/MonetagDirectLinkCard";
import { HilltopAdsLiveBanner } from "@/components/ads/HilltopAdsSandboxPreview";
import { AdcashDisplaySlot, isAdcashDisplayEligibleRoute } from "@/components/ads/AdcashDisplaySlot";
import { adsEnabled, adsAllowedOnRoute } from "@/lib/ads-config";
import { isArenaRoute } from "@/lib/arena-routes";
// A genuinely offline Arena keeps the full local timer, players, scores and
// history even when the root data loader cannot reach the server.
const OfflineStandaloneArena = lazy(() =>
  import("@/components/arena/StandaloneArenaPage").then((m) => ({ default: m.StandaloneArenaPage })),
);
import { ORG_LEGAL_NAME, ORG_NAME, ORG_SAME_AS } from "@/lib/seo-jsonld";
import { isCommerceConversionRoute, isWorshipContext } from "@/lib/worship-privacy";
import { captureCommerceAttribution } from "@/lib/commerce-attribution";
import { getPublicAdPixels } from "@/lib/ad-tracking-settings.functions";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getPublishedBranding } from "@/lib/public-branding.functions";
import { FALLBACK_PUBLIC_BRANDING, socialForRoute } from "@/lib/public-branding";
import { withTimeout } from "@/lib/timeout";
import { readEdgeCachedPublicSetting } from "@/lib/edge-public-settings.server";
import { releaseOrphanedScrollLocks } from "@/lib/scroll-unlock";

import { reportClientError } from "@/lib/error-reporter";
import { useTabSwitchTti } from "@/lib/perf";
import { QueryErrorBoundary } from "@/components/QueryErrorBoundary";
import { AnalyticsDebugOverlay } from "@/components/AnalyticsDebugOverlay";
import { SeoDiagnosticsPanel } from "@/components/seo/SeoDiagnosticsPanel";
import { PerfLoggerOverlay } from "@/components/PerfLoggerOverlay";
import { BackendErrorsOverlay } from "@/components/BackendErrorsOverlay";
import { NetworkStatusIndicator } from "@/components/NetworkStatusIndicator";
import { AuthLapseEmpty } from "@/components/AuthLapseEmpty";
import { IntroSplash } from "@/components/intro/IntroSplash";
import { FeatureFlagsProvider } from "@/lib/feature-flags";
import { RegionProvider } from "@/lib/region-context";
import { useThemePrefsStore, applyThemeMode, applyClarityMode } from "@/lib/theme-prefs";
import { RootShell } from "@/components/root/RootShell";
import "@/lib/haptics-prefs";
import { useRealtimeNotifications } from "@/hooks/use-realtime-notifications";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { I18nDirEffect, LocaleStoreProvider, useI18n } from "@/lib/i18n";
import { resolveRequestLocale } from "@/lib/locale-resolution";
import { getRootDocumentAttributesFromCookieHeader } from "@/lib/root-document-attrs";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

/**
 * 021 FR-001/FR-002 — the request-resolved locale for the first paint.
 * Server: from the request (route + cookie + Accept-Language), so SSR text matches the
 * `<html lang/dir>` that RootShell already derives from the same request.
 * Client: from the document, so hydration starts from the same value.
 */
function rootLocaleData(cookie: string | null, pathname: string, acceptLanguage: string | null) {
  const requestLocale = resolveRequestLocale({
    routeLocale: pathname.split("/").filter(Boolean)[0] ?? null,
    cookie: readCookie(cookie, "ilwir_locale"),
    acceptLanguage,
  });
  const attributes = getRootDocumentAttributesFromCookieHeader(cookie, { pathname });
  // Regional metadata may be retained only when its language really matches
  // the UI dictionary selected for this request.
  const lang = attributes.lang.toLowerCase().split("-")[0] === requestLocale.locale
    ? attributes.lang : requestLocale.locale;
  return { requestLocale, documentAttributes: { ...attributes, lang, dir: requestLocale.dir } };
}

const getRequestLocale = createIsomorphicFn()
  .server(() => {
    const request = getRequest();
    return rootLocaleData(request.headers.get("cookie"), new URL(request.url).pathname,
      request.headers.get("accept-language"));
  })
  .client(() => rootLocaleData(document.cookie, window.location.pathname,
    document.documentElement.lang || navigator.language));

// Never use the visitor's locale, timezone or manually selected sports city
// as a proxy for legal advertising jurisdiction.
const getTrustedAdCountry = createIsomorphicFn()
  .server(() => {
    const headers = getRequest()?.headers;
    return parseTrustedAdCountry(
      headers?.get("cf-ipcountry") ?? headers?.get("x-vercel-ip-country"),
    );
  })
  .client(() => {
    // Revalidating the root loader on client navigation must not erase the
    // country that SSR observed (never infer it from device locale).
    return parseTrustedAdCountry(
      document.querySelector('meta[name="ilwir-edge-ad-country"]')?.getAttribute("content"),
    );
  });

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  // Last match wins: browsers send a narrower-path copy of the same cookie
  // first, and a stale /settings-scoped locale must not beat the path-wide one.
  let found: string | null = null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) found = v.join("=") || null;
  }
  return found;
}
import { LegalConsentGate } from "@/components/legal/LegalConsentGate";
import { BarakahAmbience } from "@/components/BarakahAmbience";
import { PwaInstallSheet } from "@/components/PwaInstallSheet";
import { PwaUnsupportedSheet } from "@/components/PwaUnsupportedSheet";
import { PwaUpdateSheet } from "@/components/PwaUpdateSheet";
import { PlayerIdentityProvider } from "@/components/identity/PlayerIdentityProvider";
import { useMembership } from "@/hooks/use-membership";
import { MembershipBanner } from "@/components/membership/MembershipBanner";
import { PlaybookPill } from "@/components/membership/PlaybookPill";
import { isChatSurface } from "@/lib/chat-surface-routes";
import { isCommercePurchaseSurface } from "@/lib/store/commerce-purchase-surface";
import { PlaybookCelebrationBridge } from "@/components/membership/PlaybookCelebrationBridge";

function MembershipHydrator() {
  useMembership();
  return null;
}
import { usePresenceHeartbeat } from "@/hooks/use-presence-heartbeat";
import { installDynamicImportRecovery, safeClientImport } from "@/lib/dynamic-import-recovery";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { SessionExpiredSheet } from "@/components/auth/SessionExpiredSheet";
import { AuthIdentityBridge } from "@/lib/debug/auth-identity-bridge";
import { ReferralBridge } from "@/components/growth/ReferralBridge";
import { installServerFnBreadcrumbs, recordVisitedRoute } from "@/lib/server-fn-client-breadcrumb";
import { recordAppPath } from "@/lib/last-app-path";
import { toast } from "sonner";
import { XpRealtimeWatcher } from "@/components/xp/XpRealtimeWatcher";
import { XpRevealHud } from "@/components/xp/XpRevealHud";
import { FlexCelebrationsHost } from "@/components/leagues/flex/FlexCelebrationsHost";
import { LeagueSeasonCelebrationsHost } from "@/components/leagues/LeagueSeasonCelebrationsHost";
import { TournamentCelebrationsHost } from "@/components/tournaments/TournamentCelebrationsHost";
import { VerificationCelebrationHost } from "@/components/identity/VerificationCelebrationHost";
import { StaffLensBanner } from "@/components/staff/StaffLensBanner";
import { AdSenseLoader, getAdsConsent } from "@/components/ads/AdSenseLoader";
import { getPublicAdProviderSettings } from "@/lib/play-page.functions";
import { AdProviderContext } from "@/components/ads/AdProviderContext";
import { AdRegionContext } from "@/components/ads/AdRegionContext";
import { parseTrustedAdCountry } from "@/lib/publisher-display-policy";
import { DEFAULT_AD_PROVIDER_SETTINGS } from "@/lib/ad-provider";

type MetaPixelFunction = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  queue?: unknown[][];
  loaded?: boolean;
  version?: string;
  push?: (...args: unknown[]) => void;
};

function MetaPixelLoader() {
  const fetchPixels = useServerFn(getPublicAdPixels);
  const { data: pixels } = useQuery({
    queryKey: ["public-ad-pixels"],
    queryFn: () => fetchPixels(),
    staleTime: 5 * 60_000,
    enabled: typeof window !== "undefined" && !isWorshipContext(window.location.pathname),
  });
  const resolvedPixelId = String(
    pixels?.meta_pixel_id || import.meta.env.VITE_META_PIXEL_ID || "",
  ).trim();

  useEffect(() => {
    const pixelId = resolvedPixelId;
    if (!pixelId || typeof window === "undefined" || typeof document === "undefined") return;
    if (isWorshipContext(window.location.pathname)) return;

    const w = window as Window & { fbq?: MetaPixelFunction };
    let installed: MetaPixelFunction | null = null;

    const remove = () => {
      document.querySelector('script[data-ilwir-meta-pixel="1"]')?.remove();
      if (installed && w.fbq === installed) delete w.fbq;
      installed = null;
    };

    const inject = () => {
      if (getAdsConsent() !== "granted") return;
      if (typeof w.fbq === "function") return;
      const fbq = ((...args: unknown[]) => {
        if (fbq.callMethod) fbq.callMethod(...args);
        else fbq.queue?.push(args);
      }) as MetaPixelFunction;
      fbq.queue = [];
      fbq.loaded = true;
      fbq.version = "2.0";
      fbq.push = fbq;
      installed = fbq;
      w.fbq = fbq;
      fbq("init", pixelId);
      fbq("track", "PageView");

      const script = document.createElement("script");
      script.async = true;
      script.src = "https://connect.facebook.net/en_US/fbevents.js";
      script.dataset.ilwirMetaPixel = "1";
      document.head.appendChild(script);
    };

    if (getAdsConsent() === "granted") inject();
    const onConsent = (event: Event) => {
      const next = (event as CustomEvent<"granted" | "denied">).detail;
      if (next === "granted") inject();
      else remove();
    };
    window.addEventListener("ilwir:ads-consent", onConsent);
    return () => {
      window.removeEventListener("ilwir:ads-consent", onConsent);
      remove();
    };
  }, [resolvedPixelId]);

  return null;
}

function RealtimeNotifications() {
  useRealtimeNotifications();
  useKeyboardInset();
  usePresenceHeartbeat();
  return null;
}

import appCss from "../styles.css?url";
import { buildHreflangAlternates } from "@/lib/seo-i18n";

/** Leaf routes whose own head() already emits a full hreflang set. */
const LEAF_HREFLANG_ROUTE_IDS = new Set<string>([
  "/$sportCity",
  "/$locale/$sportCity",
  "/$locale/club/$slug",
  "/$locale/session/$slug",
  "/$locale/tournament/$id",
]);

function NotFoundComponent() {
  // A dead invite link is the page a stranger lands on when someone shares an
  // old link, so it gets its own words. The status still comes from the router
  // (this component renders inside a real 404), and the copy branches on the
  // path rather than on a route-level notFoundComponent: giving /join its own
  // component made the router answer 200 with the route shell instead.
  const notFoundPath = useRouterState({ select: (s) => s.location.pathname });
  const isInviteLink = notFoundPath.startsWith("/join/");
  // The route head belongs to whatever route was being attempted, so a 404
  // inherited a title like "Sports in Malaysia | ILWIR SPORTS" — a page that
  // announces itself as real while returning 404 is a mixed signal. Say what
  // this is, and add noindex so the page can never be indexed on its own.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const previousTitle = document.title;
    document.title = "Page not found — ILWIR SPORTS";
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, follow";
    document.head.appendChild(meta);
    return () => {
      // Do not clobber a title the next route already set during SPA navigation.
      if (document.title === "Page not found — ILWIR SPORTS") document.title = previousTitle;
      meta.remove();
    };
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        {isInviteLink ? (
          <>
            <h1 className="text-3xl font-bold text-foreground">This invite link is not valid</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              The link may be mistyped, or the session it pointed at was removed. Ask the host for
              a fresh link, or find a session to join.
            </p>
          </>
        ) : (
          <>
            <h1 className="text-7xl font-bold text-foreground">404</h1>
            <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              The page you're looking for doesn't exist or has been moved.
            </p>
          </>
        )}
        {/* A dead end with one exit sends most people back to the tab they came
            from. Offer the two things they were most likely looking for. */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
          <Link
            to="/sessions"
            className="inline-flex items-center justify-center rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-card"
          >
            Find a session
          </Link>
          <Link
            to="/blog"
            className="inline-flex items-center justify-center rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-card"
          >
            Read the guides
          </Link>
        </div>
      </div>
    </div>
  );
}

function extractErrorDetails(error: unknown): { headline: string; detail: string | null } {
  // TanStack server-fn failures often surface as Error whose message is the raw
  // Response (renders as "[object Response]") or includes "status: 500". Pull
  // out the HTTP status when we can, and fall back to a readable summary.
  const raw = (error as { message?: string } | null)?.message ?? String(error ?? "");
  const status =
    (error as { status?: number } | null)?.status ??
    Number(raw.match(/\b(4\d{2}|5\d{2})\b/)?.[1] ?? NaN);
  const isResponseShaped =
    raw.includes("[object Response]") || (error as { name?: string } | null)?.name === "HTTPError";

  if (Number.isFinite(status)) {
    const reason =
      status === 401
        ? "You're signed out. Please sign in again."
        : status === 403
          ? "You don't have permission to view this."
          : status === 404
            ? "We couldn't find what you were looking for."
            : status === 429
              ? "Too many requests — please slow down and retry."
              : status >= 500
                ? "Our server hit an error. Please try again in a moment."
                : "Request failed.";
    return { headline: `Request failed (HTTP ${status})`, detail: reason };
  }
  if (isResponseShaped) {
    return {
      headline: "Server returned an error",
      detail: "The server couldn't complete this request. Please try again.",
    };
  }
  return { headline: "This page didn't load", detail: raw ? raw.slice(0, 240) : null };
}

function ErrorComponent({ error: rawError, reset }: ErrorComponentProps) {
  const error = rawError instanceof Error ? rawError : new Error(String(rawError));
  // Offline /arena is a self-contained public scoreboard, not a server error.
  // This fallback runs when TanStack's root loader fails during a disconnected
  // reload; it must not report an expected offline fetch as a backend incident.
  const offlineArena = typeof window !== "undefined" &&
    window.location.pathname.replace(/\/$/, "") === "/arena" &&
    typeof navigator !== "undefined" && navigator.onLine === false;
  if (!offlineArena) {
    console.error(error);
    if (typeof window !== "undefined") {
      void reportClientError({
        source: "root-error-boundary",
        message: error?.message ?? String(error),
        stack: error?.stack ?? null,
      });
    }
  }
  const router = useRouter();
  if (offlineArena) {
    return <Suspense fallback={<div role="status" className="min-h-screen bg-background p-6 text-pearl">Opening your offline Arena…</div>}>
      <OfflineStandaloneArena />
    </Suspense>;
  }
  const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
  const { headline, detail } = isOffline
    ? {
        headline: "No connection",
        detail: "You appear to be offline. Check your connection and try again.",
      }
    : extractErrorDetails(error);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full border border-border bg-card text-mist">
          <span aria-hidden className="text-lg">
            !
          </span>
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">{headline}</h1>
        {detail && <p className="mt-2 text-sm text-muted-foreground">{detail}</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  staleTime: 5 * 60 * 1000,
  loader: async () => {
    const locale = getRequestLocale();
    const adCountry = getTrustedAdCountry();
    // The standalone Arena must never depend on a server round-trip during
    // offline reload. Its game, voice and goals use local persisted state.
    if (typeof window !== "undefined" && window.location.pathname.replace(/\/$/, "") === "/arena" &&
      navigator.onLine === false) {
      return { ...locale, adCountry: null, branding: FALLBACK_PUBLIC_BRANDING, adNetwork: DEFAULT_AD_PROVIDER_SETTINGS };
    }
    // Both requests are independent public settings reads. Awaiting them in
    // series added a full extra backend round trip to the SSR TTFB of every
    // tab, including Home and Sessions. Start both reads before awaiting either,
    // and bound each to 1500ms so a slow DB/network hiccup can never freeze app entry.
    // Both reads keep their 1.5s bound and their fallback; the edge cache in
    // front of them removes the database read from the critical path of the
    // first request in a fresh isolate and the first after the 60s memo window.
    const [branding, adNetwork] = await Promise.all([
      readEdgeCachedPublicSetting(
        "root:branding",
        () => withTimeout(getPublishedBranding(), 1500, "root branding"),
        FALLBACK_PUBLIC_BRANDING,
      ),
      readEdgeCachedPublicSetting(
        "root:ad-settings",
        () => withTimeout(getPublicAdProviderSettings(), 1500, "root ad settings"),
        DEFAULT_AD_PROVIDER_SETTINGS,
      ),
    ]);
    return {
      ...locale,
      adCountry,
      branding,
      adNetwork,
    };
  },
  head: ({ matches, loaderData }) => {
    // Locale pairing for every route the app renders. Without hreflang,
    // Google saw the ~27 /en-my and /ms-my variants as duplicate content
    // (~1.5k "Duplicate" Search Console exclusions). Normalize the path by
    // stripping any existing locale prefix so alternates never stack
    // (/en-my/en-my/...). The shared helper emits the full reciprocal set
    // (all seven locales + one x-default pointing at the un-prefixed
    // canonical) and stays silent when no locale twin resolves
    // (D-335/D-336/D-337).
    const last = matches[matches.length - 1];
    const raw = (last?.pathname ?? "/").replace(/\/+$/, "") || "/";
    // Stay quiet on leaves that already emit their own hreflang set — TanStack
    // concatenates `links`, so emitting here too produced duplicate,
    // conflicting entries.
    const leafOwnsHreflang = LEAF_HREFLANG_ROUTE_IDS.has(String(last?.routeId ?? ""));
    const alternateLinks = leafOwnsHreflang ? [] : buildHreflangAlternates(raw);
    const branding = loaderData?.branding ?? FALLBACK_PUBLIC_BRANDING;
    const selectedSocial = socialForRoute(branding, raw === "/play" ? "play" : "global");
    const portraitSocial = branding.social[raw === "/play" ? "play_portrait" : "global_portrait"];
    // Product leaves own their image, type and alt. Never inherit site-wide image dimensions for a product whose image has a different aspect.
    const productLeaf = /(?:^|\/)product\/[^/]+$/.test(raw) && !!last?.loaderData && typeof (last.loaderData as { title?: unknown }).title === "string";
    return {
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      { name: "theme-color", content: "#0A0A0A" },
      ...(loaderData?.adCountry ? [{ name: "ilwir-edge-ad-country", content: loaderData.adCountry }] : []),
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "ILWIR SPORTS" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "format-detection", content: "telephone=no" },
      { name: "google-site-verification", content: "s5FabM1AClnfXAEwWeGx-_tdlC9Jkf5_S-yRhV1zUqM" },
      { name: "google-adsense-account", content: "ca-pub-8601180242474373" },
      { name: "p:domain_verify", content: "7a80bedd3fdc919eb63dad3913c37498" },
      { title: "ILWIR SPORTS — Sports Community, Sessions & Clubs" },
      {
        name: "description",
        content:
          "ILWIR Sports — Malaysia's premium sports community. Find futsal, badminton, padel, pickleball & more in KL, PJ, Penang & JB. Free to join, prayer-aware.",
      },
      { property: "og:site_name", content: "ILWIR SPORTS" },
      { property: "og:title", content: "ILWIR SPORTS — Sports Community, Sessions & Clubs" },
      {
        property: "og:description",
        content:
          "ILWIR Sports — Malaysia's premium sports community. Find futsal, badminton, padel, pickleball & more in KL, PJ, Penang & JB. Free to join, prayer-aware.",
      },
      { property: "og:type", content: "website" },
      ...(!productLeaf ? [
      { property: "og:image", content: selectedSocial.url },
      { property: "og:image:secure_url", content: selectedSocial.url },
      { property: "og:image:type", content: selectedSocial.type },
      { property: "og:image:width", content: String(selectedSocial.width) },
      { property: "og:image:height", content: String(selectedSocial.height) },
      { property: "og:image:alt", content: "ILWIR SPORTS link preview image" },
      ] : []),
      { name: "twitter:card", content: "summary_large_image" },
      ...(!productLeaf && portraitSocial && portraitSocial.url !== selectedSocial.url ? [
        { property: "og:image", content: portraitSocial.url },
        { property: "og:image:secure_url", content: portraitSocial.url },
        { property: "og:image:type", content: portraitSocial.type },
        { property: "og:image:width", content: String(portraitSocial.width) },
        { property: "og:image:height", content: String(portraitSocial.height) },
        { property: "og:image:alt", content: "ILWIR SPORTS portrait link preview image" },
      ] : []),
      ...(!productLeaf ? [{ name: "twitter:image", content: selectedSocial.url }] : []),
      { name: "twitter:title", content: "ILWIR SPORTS — Sports Community, Sessions & Clubs" },
      {
        name: "twitter:description",
        content:
          "ILWIR Sports — Malaysia's premium sports community. Find futsal, badminton, padel, pickleball & more in KL, PJ, Penang & JB. Free to join, prayer-aware.",
      },
    ],
    links: [
      // R195: The root sees the ACTUAL active leaf, unlike a parent route's
      // typed head matches. On a sport-only page emit the self canonical here;
      // on a nested sport/city page ONLY the city leaf emits its canonical.
      ...(String(last?.routeId ?? "") === "/sports/$sport"
        ? [{ rel: "canonical", href: "https://ilwirsports.app" + raw }]
        : []),
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      /*
        T081 / D11-F2 — preload the font stylesheet as a style, then load it.
        `display=swap` already lets text paint in the fallback face, but the
        stylesheet itself is a cross-origin render-blocking request, and the
        hero h1's webfont is on the LCP path. Preconnect alone warms the socket;
        a preload starts the fetch at the highest priority the parser allows.
        The two entries must stay in this order and must carry the same href.
      */
      {
        rel: "preload",
        as: "style",
        href: "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;700&family=Amiri:wght@400;700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;700&family=Amiri:wght@400;700&family=Inter:wght@400;500;600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap",
      },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", type: "image/png", sizes: "16x16", href: branding.favicon16 },
      { rel: "icon", type: "image/png", sizes: "32x32", href: branding.favicon32 },
      { rel: "icon", type: "image/png", sizes: "48x48", href: branding.favicon48 },
      { rel: "apple-touch-icon", sizes: "180x180", href: branding.apple180 },
      {
        rel: "icon",
        type: "image/png",
        sizes: "192x192",
        href: branding.icon192,
      },
      {
        rel: "icon",
        type: "image/png",
        sizes: "512x512",
        href: branding.icon512,
      },
      ...alternateLinks,
    ],
    scripts: [
      // NOTE: gtag.js and adsbygoogle.js are deliberately NOT declared here.
      //
      // React 19 hoists `<script async src>` to the very top of <head> —
      // measured: both tags landed above <title> and above every inline
      // script, whichever order we wrote them in. That made it impossible to
      // land Google Consent Mode v2 *defaults* before the tags, so ad storage
      // and personalisation were never actually gated.
      //
      // Both tags are now appended by the consent bootstrap in RootShell,
      // immediately after the defaults are set (and omitted on /deen & worship
      // routes for strict zero-tracker isolation). Site ownership for AdSense is
      // asserted by the `google-adsense-account` meta tag above, which is
      // Google's documented verification signal and does not depend on the
      // loader tag being present in the raw HTML.
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": ["Organization", "SportsOrganization"],
          "@id": "https://ilwirsports.app#organization",
          name: ORG_NAME,
          alternateName: ["ILWIR", "ILWIR Sports Malaysia"],
          url: "https://ilwirsports.app",
          logo: "https://ilwirsports.app/icon-512.png",
          description:
            "Malaysia's premium faith-first sports community app. Find futsal, badminton, padel and pickleball sessions. Prayer-aware scheduling, clubs, tournaments.",
          foundingLocation: "Kuala Lumpur, Malaysia",
          legalName: ORG_LEGAL_NAME,
          slogan: "No Ego. Just ILWIR.",
          areaServed: [
            { "@type": "Country", name: "Malaysia" },
            { "@type": "Country", name: "Indonesia" },
            { "@type": "Country", name: "United Kingdom" },
            { "@type": "Country", name: "United Arab Emirates" },
          ],
          sameAs: ORG_SAME_AS,
          sport: ["Futsal", "Badminton", "Padel", "Pickleball", "Basketball", "Football"],
        }),
      },
    ],
  };
  },
  shellComponent: RootDocumentShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootDocumentShell({ children }: { children: import("react").ReactNode }) {
  const data = Route.useLoaderData();
  return (
    <RootShell
      documentAttributes={data?.documentAttributes}
      adProvider={data?.adNetwork?.provider ?? "adsense"}
      enabledProviders={data?.adNetwork?.enabledProviders}
      infolinksPid={data?.adNetwork?.infolinksPid}
      infolinksApproved={data?.adNetwork?.infolinksApproved}
      infolinksServingEnabled={data?.adNetwork?.infolinksServingEnabled}
      monetagVerificationName={data?.adNetwork?.monetagVerificationName}
      monetagVerificationContent={data?.adNetwork?.monetagVerificationContent}
        monetagAccountApproved={data?.adNetwork?.monetagAccountApproved}
    >
      {children}
    </RootShell>
  );
}

function RootComponent() {
  const { requestLocale, adCountry = null, adNetwork = DEFAULT_AD_PROVIDER_SETTINGS } = Route.useLoaderData();
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  // R166 + R166b: Capture UTM/fbclid/ttclid/gclid on non-worship routes, and
  // strictly disable GA4/GTM when SPA-navigating onto /deen or any worship route.
  useEffect(() => {
    if (typeof window !== "undefined") {
      const worship = isWorshipContext(pathname);
      (window as any)["ga-disable-G-275K6EML37"] = worship;
      if (worship) {
        const hadGtm = Boolean(
          (window as any).google_tag_manager ||
            document.querySelector('script[src*="googletagmanager.com"]'),
        );
        document.querySelectorAll('script[src*="googletagmanager.com"]').forEach((s) => s.remove());
        if (hadGtm) {
          window.location.replace(window.location.href);
          return;
        }
      }
    }
    captureCommerceAttribution();
  }, [pathname]);
  // Visitor-level live analytics: one page_view per SPA navigation. track()
  // itself refuses worship paths and buffers/persists with session+visitor ids.
  useEffect(() => {
    track("page_view", {
      path: pathname,
      referrer: typeof document !== "undefined" ? document.referrer || null : null,
      title: typeof document !== "undefined" ? document.title || null : null,
    });
  }, [pathname]);
  // A publisher toggle is applied without a hard page refresh. Changes
  // broadcast to other same-origin tabs, while public /play also polls every
  // 45s to pick up edits from a different visitor/device.
  useEffect(() => {
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ["play-page-config"] });
      void router.invalidate();
    };
    window.addEventListener("ilwir:ad-network-config-changed", refresh);
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel("ilwir-ad-network-config");
      channel.onmessage = (e) => { if (e.data === "updated") refresh(); };
    }
    return () => {
      window.removeEventListener("ilwir:ad-network-config-changed", refresh);
      channel?.close();
    };
  }, [queryClient, router]);
  useEffect(() => {
    // Infolinks dynamically injects third-party formats and does not expose a
    // trusted teardown API. A full reload on leaving /play prevents its ads
    // persisting into protected SPA routes such as checkout or prayer.
    if (pathname !== "/play" && typeof window !== "undefined" &&
        (window as typeof window & { __ilwirInfolinksLoaded?: boolean }).__ilwirInfolinksLoaded) {
      window.location.replace(window.location.href);
    }
  }, [pathname]);
  useTabSwitchTti();

  useEffect(() => installDynamicImportRecovery(), []);
  useEffect(() => installServerFnBreadcrumbs(), []);
  useEffect(() => {
    useThemePrefsStore.persist.rehydrate();
  }, []);
  // R158: Ensure no orphaned modal/sheet scroll lock (`overflow: hidden`,
  // `pointer-events: none`, Radix `data-scroll-locked`, `body.modal-open`)
  // ever survives a route navigation and freezes vertical scrolling.
  useEffect(() => {
    if (typeof window === "undefined") return;
    releaseOrphanedScrollLocks();
    const timer = window.setTimeout(() => {
      releaseOrphanedScrollLocks();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [pathname]);
  useEffect(() => {
    const search = typeof window !== "undefined" ? window.location.search : "";
    const full = `${pathname}${search}`;
    recordVisitedRoute(full);
    recordAppPath(full);
    // Friendly toast when redirected here by the admin guard.
    if (typeof window !== "undefined" && search.includes("notice=admin-only")) {
      toast.error("That area is staff-only. You've been returned to the app.");
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete("notice");
        window.history.replaceState(
          {},
          "",
          url.pathname + (url.search ? url.search : "") + url.hash,
        );
      } catch {
        /* ignore */
      }
    }
  }, [pathname]);

  // Apply persisted theme preference (day/night) to <html> on mount and
  // whenever it changes. SSR renders night by default; the .light class is
  // added on the client after hydration if the user picked day mode.
  const themeMode = useThemePrefsStore((s) => s.mode);
  const clarityMode = useThemePrefsStore((s) => s.clarity);
  useEffect(() => {
    applyThemeMode(themeMode);
  }, [themeMode]);
  useEffect(() => {
    applyClarityMode(clarityMode);
  }, [clarityMode]);
  const toasterTheme = themeMode === "day" ? "light" : "dark";

  // Stability policy: the ONLY service worker we keep registered is the
  // Firebase Cloud Messaging worker (`/firebase-messaging-sw.js`). Any other
  // legacy PWA service workers are unregistered on every boot so returning
  // users get the live build. Caches are pruned to anything other than the
  // ones FCM/Workbox might lazily create for the messaging worker itself.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) =>
          Promise.all(
            regs
              .filter((reg) => {
                const url = reg.active?.scriptURL || reg.installing?.scriptURL || "";
                return !url.includes("firebase-messaging-sw");
              })
              .map((reg) => reg.unregister()),
          ),
        )
        .catch(() => {});
    }
    if ("caches" in window) {
      caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              // Keep FCM's own caches and the offline shell the messaging SW
              // precaches on install (ilwir-offline-v1). Deleting the offline
              // shell on boot meant the SW install hook never re-fired, so
              // offline navigation fell through to the 503 text body.
              .filter(
                (k) =>
                  !k.startsWith("firebase-messaging") && k !== "ilwir-offline-v1",
              )
              .map((key) => caches.delete(key)),
          ),
        )
        .catch(() => {});
    }
  }, []);

  // Boot Firebase Cloud Messaging — registers SW + refreshes the device
  // token for the current user. Silent no-op when the user hasn't granted
  // permission yet; the actual permission prompt lives in settings.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    safeClientImport(() => import("@/lib/fcm"), "fcm-boot").then((m) => {
      if (!m) return;
      if (cancelled) return;
      m.bootFcmAfterAuth().catch(() => {});
    });
    let unsub: (() => void) | null = null;
    safeClientImport(() => import("@/integrations/supabase/client"), "supabase-auth-listener").then(
      (mod) => {
        if (!mod) return;
        const { supabase } = mod;
        if (cancelled) return;
        const { data } = supabase.auth.onAuthStateChange((event) => {
          if (event === "SIGNED_IN") {
            // A new session ends the "just signed out" window so a real lapse
            // later still gets the sign-in sheet.
            try {
              window.sessionStorage.removeItem("ilwir:signed-out");
            } catch {
              // Storage blocked: nothing to clear.
            }
          }
          if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
            safeClientImport(() => import("@/lib/fcm"), "fcm-auth-refresh").then((m) =>
              m?.bootFcmAfterAuth().catch(() => {}),
            );
          }
          if (event === "SIGNED_IN") {
            // Replay any pending card-share referral once the user is signed in.
            // Server enforces self-referral block + single-credit idempotency.
            Promise.all([import("@/lib/card-referral"), import("@/lib/player-share.functions")])
              .then(([ref, fns]) => ref.claimPendingCardRef((args) => fns.recordCardReferral(args)))
              .catch(() => {});
          }
        });
        unsub = () => data.subscription.unsubscribe();
      },
    );
    return () => {
      cancelled = true;
      if (unsub) unsub();
    };
  }, []);

  // Listen for PWA install signals so future browser opens can offer the
  // "Open in ILWIR app" handoff banner on shared invite/session links.
  useEffect(() => {
    let cancelled = false;
    safeClientImport(() => import("@/lib/app-handoff"), "app-handoff").then((m) => {
      if (!m) return;
      if (cancelled) return;
      m.bindInstallSignals();
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Capacitor native bridge — splash hide, status bar theming, native
  // keyboard inset, deep-link routing, hardware back, app-resume refresh,
  // network status. Pure no-op on web, SSR, and the Lovable preview iframe.
  useEffect(() => {
    let cancelled = false;
    safeClientImport(() => import("@/lib/native-bridge"), "native-bridge").then((m) => {
      if (!m) return;
      if (cancelled) return;
      m.installNativeBridge(router).catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  // Soft auth-lapse handler. When a query observes 401/403 we previously
  // hard-reloaded to /login, which destroyed all client state (modals,
  // forms, scroll, filters). Now we attempt a single session refresh; if a
  // session truly cannot be restored AND we're not already on a public
  // route, we navigate softly via the router so SPA state survives.
  useEffect(() => {
    if (typeof window === "undefined") return;
    let busy = false;
    const handler = async () => {
      if (busy) return;
      busy = true;
      try {
        const supabaseMod = await safeClientImport(
          () => import("@/integrations/supabase/client"),
          "auth-lapse-supabase",
        );
        const authLapseMod = await safeClientImport(
          () => import("@/lib/auth-lapse"),
          "auth-lapse-utils",
        );
        if (!supabaseMod || !authLapseMod) return;
        const { supabase } = supabaseMod;
        const { clearAuthLapse } = authLapseMod;
        // A deliberate sign-out clears the token first; any 401 that lands in
        // the same tick (an in-flight badge or profile query) is expected.
        // Never show the "session expired" sheet for it.
        try {
          if (window.sessionStorage.getItem("ilwir:signed-out") === "1") {
            clearAuthLapse();
            return;
          }
        } catch {
          // Storage blocked: fall through to the normal refresh path.
        }
        const { data: refreshed } = await supabase.auth.refreshSession();
        // A deliberate sign-out can start while refreshSession() is in flight,
        // so recheck the marker before deciding to prompt.
        try {
          if (window.sessionStorage.getItem("ilwir:signed-out") === "1") {
            clearAuthLapse();
            return;
          }
        } catch {
          // Storage blocked: fall through to the normal path.
        }
        if (refreshed?.session?.user) {
          clearAuthLapse();
          // Re-run loaders/queries now that the token is fresh.
          router.invalidate();
          return;
        }
        const path = window.location.pathname;
        const { isPublicRoute } = await import("@/lib/public-routes");
        const isPublic = isPublicRoute(path);

        if (!isPublic) {
          // Admin surfaces have their own sign-in page — hard redirect there
          // because the inline sheet doesn't cover admin role gating.
          if (path.startsWith("/admin")) {
            const redirectTrace = await safeClientImport(
              () => import("@/lib/redirect-trace"),
              "redirect-trace",
            );
            if (redirectTrace) {
              redirectTrace.traceRedirect("__root.auth-lapse", "/admin/login", { pathname: path });
            }
            router.navigate({ to: "/admin/login", search: { redirect: undefined } });
            clearAuthLapse();
            return;
          }
          // Show the friendly modal sheet instead of hard-redirecting — the
          // user keeps their place and signs in inline.
          try {
            window.dispatchEvent(new CustomEvent("ilwir:auth-lapse-prompt"));
          } catch {
            // ignore
          }
          return;
        }
        // Already on a public/auth route — clear the flag so queries on the
        // login page itself aren't short-circuited.
        clearAuthLapse();
      } finally {
        busy = false;
      }
    };
    window.addEventListener("ilwir:auth-lapse", handler);
    return () => window.removeEventListener("ilwir:auth-lapse", handler);
  }, [router]);

  // Full-screen Arena surfaces have no chrome (no bottom nav, no ads).
  // Route detection is centralized in src/lib/arena-routes.ts so AdSlot,
  // BottomNav, and future chrome all agree.
  const isArena = isArenaRoute(pathname);

  // Operational and shopping surfaces own their own chrome. The Playbook
  // onboarding chip and Ask pill must never float over admin controls or a
  // sticky buy bar.
  const isStoreSurface = pathname.startsWith("/store") || pathname.startsWith("/product");
  const isCommerceSurface = isCommercePurchaseSurface(pathname);
  const isAdminSurface = pathname.startsWith("/admin");

  // Hide the bottom nav on routes where the nav links would be irrelevant or
  // unauthenticated (auth, onboarding, admin console).
  const hideBottomNav =
    pathname === "/login" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    pathname === "/onboarding" ||
    pathname === "/play" ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/admin") ||
    // PDP owns its chrome: the sticky buy bar is the only bottom action
    // surface on /product/*, and the global tab bar would overlap and steal
    // taps from it. ProductDetail re-scopes --action-bar-offset accordingly.
    pathname.startsWith("/product") ||
    // Full-screen messaging surfaces — composer sits at the bottom edge,
    // so the global tab bar would overlap and hide the input.
    /^\/sessions\/[^/]+\/chat$/.test(pathname) ||
    /^\/sessions\/[^/]+\/dm\/[^/]+$/.test(pathname) ||
    /^\/clubs\/[^/]+\/(?:room|chat)$/.test(pathname) ||
    /^\/dm\/[^/]+$/.test(pathname) ||
    // Full-screen ILWIR Arena scoreboard — true edge-to-edge, no nav, no ads.
    isArena;

  // Ads are suppressed everywhere the bottom nav is hidden, explicitly on
  // every Arena surface, and strictly on worship surfaces (FR-013 / SC-007).
  // PLUS: AdSense policy forbids ads on transactional, private, and
  // account surfaces — checkout/cart/orders, private chats/DMs, settings,
  // membership checkout, payment flows, and auth/onboarding. Store PDP/cart
  // purchase-critical surfaces stay ad-free to protect conversion too.
  const isTransactionalOrPrivate =
    pathname.startsWith("/checkout") ||
    pathname.startsWith("/cart") ||
    pathname.startsWith("/orders") ||
    pathname.startsWith("/chats") ||
    pathname.startsWith("/settings") ||
    pathname.startsWith("/membership") ||
    pathname.startsWith("/payment") ||
    pathname.startsWith("/notifications") ||
    pathname === "/login" ||
    pathname === "/onboarding" ||
    pathname.startsWith("/product") ||
    pathname.startsWith("/auth");
  const hideAdSlot =
    pathname === "/play" || hideBottomNav || isArena || isStoreSurface ||
    isWorshipSurface(pathname) || isTransactionalOrPrivate;
  // The root footer can only serve a real ID after network approval; a
  // selected admin toggle without an approved slot must never make a fake box.
  const rootAdSenseReady = adNetwork.enabledProviders.includes("adsense") &&
    adNetwork.adsenseAccountApproved === true &&
    adNetwork.adsenseServingEnabled === true && Boolean(adNetwork.adsenseSlotId);
  const rootEzoicReady = adNetwork.enabledProviders.includes("ezoic") &&
    adNetwork.ezoicApproved && adNetwork.ezoicServingEnabled &&
    adNetwork.ezoicPlaceholderId !== null;
  // One narrow exception to the review-form ad ban: a substantial public,
  // indexed session article with an explicitly approved AdSense slot. This
  // comes from server loader evidence; never infer approval from a URL or the DOM.
  const allowPublicReviewArticleAd = router.state.matches.some((match) => {
    if (match.routeId !== "/sessions_/$sessionId/review" && match.routeId !== "/session_/$slug/review") return false;
    const data = match.loaderData as { adSlotId?: string | null } | undefined;
    return typeof data?.adSlotId === "string" && /^\d{9,11}$/.test(data.adSlotId);
  });

  return (
    <AdRegionContext.Provider value={adCountry}>
    <AdProviderContext.Provider value={adNetwork}>
    <LocaleStoreProvider initial={requestLocale.locale}>
    <QueryClientProvider client={queryClient}>
      {/* One place, app-wide: honour the OS "reduce motion" preference for
          every framer-motion animation that doesn't check it itself. */}
      <MotionConfig reducedMotion="user">
      <FeatureFlagsProvider>
        <RegionProvider>
          <PlayerIdentityProvider>
            <MembershipHydrator />
            <StaffLensBanner />
            <AdSenseLoader pathname={pathname} provider={adNetwork.provider} allowPublicReviewArticle={allowPublicReviewArticleAd} />
            {adsAllowedOnRoute(pathname) || isCommerceConversionRoute(pathname) ? <MetaPixelLoader /> : null}
            {adsAllowedOnRoute(pathname) || isCommerceConversionRoute(pathname) ? <TikTokPixelLoader /> : null}

            <MembershipBanner />
            <ReportingErrorBoundary
              source="root-react-boundary"
              fallback={({ error, reset }) => {
                const { headline, detail } = extractErrorDetails(error);
                return (
                  <div className="flex min-h-screen items-center justify-center bg-background px-4">
                    <div className="max-w-md text-center">
                      <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-full border border-border bg-card text-mist">
                        <span aria-hidden className="text-lg">
                          !
                        </span>
                      </div>
                      <h1 className="text-xl font-semibold text-foreground">{headline}</h1>
                      {detail && <p className="mt-2 text-sm text-muted-foreground">{detail}</p>}
                      <div className="mt-6 flex flex-wrap justify-center gap-2">
                        <button
                          onClick={() => {
                            router.invalidate();
                            reset();
                          }}
                          className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                        >
                          Try again
                        </button>
                        <a
                          href="/"
                          className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-accent"
                        >
                          Go home
                        </a>
                      </div>
                    </div>
                  </div>
                );
              }}
            >
              <QueryErrorBoundary
                fallback={(reset, error) => {
                  const msg = error instanceof Error ? error.message.toLowerCase() : String(error ?? "").toLowerCase();
                  const isAuth =
                    msg.includes("unauthorized") ||
                    msg.includes("[object response]") ||
                    msg.includes("not authenticated");
                  if (isAuth) {
                    return (
                      <div className="min-h-screen bg-background">
                        <AuthLapseEmpty />
                      </div>
                    );
                  }
                  return (
                    <div className="mx-auto max-w-md p-8 text-center">
                      <p className="text-sm text-mist">Something went wrong loading this view.</p>
                      <button
                        onClick={reset}
                        className="mt-4 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                      >
                        Try again
                      </button>
                    </div>
                  );
                }}
              >
                <main id="main-content" className="min-w-0 overflow-x-hidden">
                  <Outlet />
                </main>
                {pathname === "/" && <MonetagVignetteLive enabled={adNetwork.enabledProviders.includes("monetag") && adNetwork.monetagAccountApproved === true} />}
                {!hideAdSlot && adsEnabled() && (rootAdSenseReady || rootEzoicReady) && (
                  <AdSlot
                    slotId={rootAdSenseReady ? adNetwork.adsenseSlotId ?? undefined : undefined}
                    provider={rootAdSenseReady ? "adsense" : "ezoic"}
                    ezoicPlaceholderId={adNetwork.ezoicPlaceholderId}
                    ezoicApproved={adNetwork.ezoicApproved}
                    ezoicServingEnabled={adNetwork.ezoicServingEnabled}
                  />
                )}
                {isMonetagPublicFooterRoute(pathname) && (
                  <>
                    <MonetagDirectLinkCard enabled={adNetwork.enabledProviders.includes("monetag") &&
                      adNetwork.monetagAccountApproved === true} />
                    {!isChatSurface(pathname) && pathname !== "/profile" && (
                      <HilltopAdsLiveBanner enabled={adNetwork.enabledProviders.includes("hilltopads") &&
                        adNetwork.hilltopBannerOnlyApproved === true} />
                    )}
                    {isAdcashDisplayEligibleRoute(pathname) && (
                      <AdcashDisplaySlot
                        enabled={adNetwork.enabledProviders.includes("adcash") &&
                          adNetwork.adcashAccountApproved === true &&
                          adNetwork.adcashServingEnabled === true}
                        zoneId={adNetwork.adcashDisplayZoneId}
                      />
                    )}
                  </>
                )}
                {!isChatSurface(pathname) && (isCommerceSurface ? <CommerceSupportFooter hasBottomNav={!hideBottomNav} /> : <SiteFooterLinks hasBottomNav={!hideBottomNav} />)}
              </QueryErrorBoundary>
            </ReportingErrorBoundary>
            {!hideBottomNav && <BottomNav />}
            <Toaster theme={toasterTheme} position="top-center" richColors />
            {!isStoreSurface && !isCommerceSurface && !isAdminSurface && !isChatSurface(pathname) && <PlaybookPill />}
            <PlaybookCelebrationBridge />
            <NetworkStatusIndicator />
            <AnalyticsDebugOverlay />
            <SeoDiagnosticsPanel />
            <PerfLoggerOverlay />
            <BackendErrorsOverlay />
            <SessionExpiredSheet />
            {/* R256: no intrusive consent prompt; existing Settings and CMP choices remain authoritative. */}
            <IntroSplash />
            <RealtimeNotifications />
            <XpRealtimeWatcher />
            <XpRevealHud />
            <FlexCelebrationsHost />
            <LeagueSeasonCelebrationsHost />
            <TournamentCelebrationsHost />
            <VerificationCelebrationHost />

            <AuthIdentityBridge />
            <ReferralBridge />
            <I18nDirEffect />
            <LegalConsentGate />
            <BarakahAmbience />
            <PwaInstallSheet />
            <PwaUnsupportedSheet />
            <PwaUpdateSheet />
          </PlayerIdentityProvider>
        </RegionProvider>
      </FeatureFlagsProvider>
      </MotionConfig>
    </QueryClientProvider>
    </LocaleStoreProvider>
    </AdProviderContext.Provider>
    </AdRegionContext.Provider>
  );
}

/**
 * Static sitewide footer with hub links. Rendered on every page so the
 * SEO coverage scan finds the "Explore the network" marker + crawlable
 * internal links in SSR HTML (validateHtmlJsonLd → InternalLinkGraph
 * detector). Static markup only — no motion, no client-only data.
 */
function CommerceSupportFooter({ hasBottomNav }: { hasBottomNav: boolean }) {
  const { t } = useI18n();
  const links = [
    { label: t("footer.contact"), href: "/contact" },
    { label: t("footer.privacy"), href: "/privacy" },
    { label: t("footer.terms"), href: "/terms" },
    { label: t("footer.cookies"), href: "/cookies" },
    { label: t("footer.advertisingChoices"), href: "/cookies#advertising-choices" },
    { label: t("footer.faq"), href: "/faq" },
  ];
  return (
    <footer aria-label={t("footer.ariaHelpPolicies")} className={"mx-auto max-w-2xl px-5 pt-3 text-mist " + (hasBottomNav ? "pb-24" : "pb-[calc(2rem+var(--pdp-buy-bar-height,0px))]")}>
      <ul className="flex flex-wrap items-center justify-center gap-x-4 text-xs">
        {links.map(link => <li key={link.href}><a href={link.href} className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-gold">{link.label}</a></li>)}
      </ul>
    </footer>
  );
}

function SiteFooterLinks({ hasBottomNav }: { hasBottomNav: boolean }) {
  const { t } = useI18n();
  const hubs = [
    { label: t("footer.discoverSessions"), href: "/discover" },
    { label: t("footer.allClubs"), href: "/clubs" },
    { label: t("footer.play"), href: "/play" },
    { label: t("footer.sportsGuides"), href: "/blog" },
    { label: t("footer.askSetup"), href: "/connect" },
    { label: t("footer.about"), href: "/about" },
    { label: t("footer.contact"), href: "/contact" },
    { label: t("footer.privacy"), href: "/privacy" },
    { label: t("footer.terms"), href: "/terms" },
    { label: t("footer.cookies"), href: "/cookies" },
    { label: t("footer.advertisingChoices"), href: "/cookies#advertising-choices" },
    { label: t("footer.disclaimer"), href: "/disclaimer" },
    { label: t("footer.editorialPolicy"), href: "/editorial-policy" },
    { label: t("footer.faq"), href: "/faq" },

    { label: t("footer.sportsMalaysia"), href: "/sports-malaysia" },
    { label: t("footer.futsalKL"), href: "/futsal-kuala-lumpur" },
    { label: t("footer.badmintonPJ"), href: "/badminton-petaling-jaya" },
    { label: t("footer.padelSubang"), href: "/padel-subang" },
    { label: t("footer.pickleballMY"), href: "/pickleball-malaysia" },
    { label: t("footer.padelMY"), href: "/padel-malaysia" },
  ];
  return (
    <footer
      aria-label={t("footer.exploreNetwork")}
      className={`mx-auto mt-6 max-w-5xl px-4 pt-5 text-pearl ${hasBottomNav ? "pb-24" : "pb-8"}`}
    >
      <h2 className="text-[11px] font-bold uppercase tracking-[0.3em] text-gold">
        {t("footer.exploreNetwork")}
      </h2>
      {/*
        Each pill is its own 44px-tall tap target (min-h-11), so the hit box
        IS the element box and neighbouring rows can never overlap: a tap
        anywhere inside a pill lands on that pill.
      */}
      <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-2 text-[12px]">
        {hubs.map((h) => (
          <li key={h.href}>
            <a
              href={h.href}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-gold/20 bg-card/40 px-3 text-pearl transition hover:border-gold/40"
            >
              {h.label}
            </a>
          </li>
        ))}
      </ul>
    </footer>
  );
}
