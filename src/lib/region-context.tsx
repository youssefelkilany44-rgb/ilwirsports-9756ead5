/**
 * RegionContext — single source of truth for the user's resolved region.
 *
 * Resolves the region via the priority chain in `src/lib/location.ts`,
 * exposes it to the whole app, persists user overrides across sessions
 * (localStorage + DB when authenticated), and instruments which signal
 * (saved / locale / timezone / ip / default / user / gps) was used.
 *
 * Also computes an `autoDetected` region (locale → timezone → ip, ignoring
 * any cached/saved choice) so we can show a SMART, non-intrusive suggestion
 * when the current ecosystem clearly mismatches where the device says the
 * user is. The user's manual choice is always the source of truth — we never
 * auto-switch once they have picked, only suggest.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { withAuthFallback } from "@/lib/query-client";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { track } from "@/lib/analytics";
import {
  buildRegion,
  clearRegionCache,
  resolveRegion,
  detectFromLocale,
  detectFromTimezone,
  readCountryOverrideFromSearch,
  COUNTRY_CURRENCY,
  DEFAULT_REGION,
  type Region,
} from "@/lib/location";
import {
  autoBackfillCityFromEdgeFn,
  getMyRegionFn,
  resolveLocationFn,
  setRegionFn,
} from "@/lib/location.functions";

const DISMISS_KEY = "ilwir.region.confirm.dismissed.v1";
const MANUAL_KEY = "ilwir.region.manual.v1";
const SUGGEST_DISMISS_KEY = "ilwir.region.suggest.dismissed.v1";
const SUGGEST_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 days per country

// Coarse continent map — used to decide whether a region mismatch is
// "major" (different continent) vs minor (same region, e.g. SG↔MY). Only
// major mismatches surface a suggestion banner; minor ones stay silent.
const CONTINENT: Record<string, string> = {
  // SE Asia / APAC
  MY: "APAC",
  SG: "APAC",
  ID: "APAC",
  TH: "APAC",
  VN: "APAC",
  PH: "APAC",
  BN: "APAC",
  KH: "APAC",
  LA: "APAC",
  MM: "APAC",
  JP: "APAC",
  KR: "APAC",
  CN: "APAC",
  HK: "APAC",
  TW: "APAC",
  MO: "APAC",
  AU: "APAC",
  NZ: "APAC",
  IN: "APAC",
  PK: "APAC",
  BD: "APAC",
  LK: "APAC",
  // MENA
  AE: "MENA",
  SA: "MENA",
  QA: "MENA",
  KW: "MENA",
  BH: "MENA",
  OM: "MENA",
  EG: "MENA",
  JO: "MENA",
  LB: "MENA",
  IQ: "MENA",
  SY: "MENA",
  YE: "MENA",
  MA: "MENA",
  DZ: "MENA",
  TN: "MENA",
  LY: "MENA",
  PS: "MENA",
  IR: "MENA",
  TR: "MENA",
  // Europe
  GB: "EU",
  IE: "EU",
  FR: "EU",
  DE: "EU",
  ES: "EU",
  IT: "EU",
  PT: "EU",
  NL: "EU",
  BE: "EU",
  CH: "EU",
  AT: "EU",
  SE: "EU",
  NO: "EU",
  DK: "EU",
  FI: "EU",
  PL: "EU",
  CZ: "EU",
  GR: "EU",
  RO: "EU",
  HU: "EU",
  RU: "EU",
  UA: "EU",
  // Americas
  US: "AM",
  CA: "AM",
  MX: "AM",
  BR: "AM",
  AR: "AM",
  CL: "AM",
  CO: "AM",
  PE: "AM",
  VE: "AM",
  // Africa (sub-Saharan)
  NG: "AF",
  KE: "AF",
  ZA: "AF",
  GH: "AF",
  ET: "AF",
  TZ: "AF",
  UG: "AF",
  SN: "AF",
};

type RegionCtx = {
  region: Region;
  setRegion: (country: string, city?: string | null) => void;
  /** True when the user manually picked the region (DB or local override). */
  manualOverride: boolean;
  /** True once a high-/medium-confidence resolution is available. */
  ready: boolean;
  /** True when the resolver had to fall back to "default" / "low" confidence. */
  needsConfirmation: boolean;
  /** Mark the low-confidence prompt as dismissed for this browser. */
  dismissConfirmation: () => void;
  /** What locale/timezone/IP think the user's country is. */
  autoDetected: Region;
  /** A region the user should consider switching to, or null. */
  suggestion: Region | null;
  acceptSuggestion: () => void;
  dismissSuggestion: () => void;
};

const Ctx = createContext<RegionCtx | null>(null);

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota */
  }
}

/**
 * Detect country purely from device signals (no cache, no user pref).
 * Returns the best-guess region PLUS the raw per-signal countries so we
 * can compute multi-signal agreement before nudging the user.
 */
function autoDetectRegion(ipCountry: string | null): {
  region: Region;
  signals: { locale: string | null; timezone: string | null; ip: string | null };
  agreement: number; // how many of {locale,timezone,ip} agree on `region.country`
} {
  const locale = typeof navigator !== "undefined" ? navigator.language : null;
  const lc = detectFromLocale(locale);
  let tz: string | null = null;
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    /* ignore */
  }
  const tc = detectFromTimezone(tz);

  // Priority for the "winning" signal: timezone > IP > locale, matching resolveRegion.
  // The device clock beats the egress address - with a US IP and a Malaysian timezone
  // the old order suggested "switch to United States" to someone in Kuala Lumpur.
  let region: Region;
  if (tc) region = buildRegion(tc, "timezone");
  else if (ipCountry) region = buildRegion(ipCountry, "ip");
  else if (lc) region = buildRegion(lc, "locale");
  else region = DEFAULT_REGION;

  const signals = { locale: lc, timezone: tc, ip: ipCountry };
  const agreement = [lc, tc, ipCountry].filter((c) => c && c === region.country).length;

  return { region, signals, agreement };
}

export function RegionProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const resolveLocation = useServerFn(resolveLocationFn);
  const getMyRegion = useServerFn(getMyRegionFn);
  const persistRegion = useServerFn(setRegionFn);
  const autoBackfillCityFromEdge = useServerFn(autoBackfillCityFromEdgeFn);

  const { data: ipData } = useQuery({
    queryKey: ["location", "ip"],
    queryFn: () => resolveLocation({ data: undefined as any }),
    staleTime: 60 * 60_000,
    retry: false,
    // Region is progressive enhancement: a transient geo-lookup failure must
    // not escalate through the global throwOnError default and take down the
    // root route for every page. Fall back to no-region UI instead.
    throwOnError: false,
  });

  const { data: savedRegion } = useQuery({
    queryKey: ["location", "me"],
    enabled: isAuthenticated,
    queryFn: withAuthFallback(() => getMyRegion({ data: undefined as any }), null),
    staleTime: 60_000,
    retry: false,
    // Same rationale as the ip lookup above: never crash the app chrome for
    // a saved-region read.
    throwOnError: false,
  });

  const userPreferredCountry = savedRegion?.country ?? null;
  const userPreferredCity = savedRegion?.city ?? null;
  const ipCountry = ipData?.country ?? null;

  // Silent edge-city backfill: once per session, when authed and the profile
  // has no city, let the server fill it from the CDN geo headers. Fire-and-
  // forget — never blocks or fails the provider.
  const backfillRan = useRef(false);
  useEffect(() => {
    if (!isAuthenticated || backfillRan.current) return;
    if (!(ipData as any)?.city) return; // no edge city signal → nothing to do
    backfillRan.current = true;
    void autoBackfillCityFromEdge()
      .then((res: any) => {
        if (res?.ok) track("location.edge_city_backfilled", { city: res.city });
      })
      .catch(() => {});
  }, [isAuthenticated, ipData]);

  // The server flags "user" when the row was saved via setRegionFn — treat as manual.
  const serverManual = savedRegion?.source === "user";

  // Hydration law: SSR has no navigator or localStorage. Rendering the
  // browser locale/cache here gave e.g. New York on the first en-US client
  // paint while SSR had Malaysia, causing React text mismatch #418 on
  // /sessions. Start from the same neutral server value on both sides;
  // the existing effect resolves and persists the real preference on mount.
  const [region, setRegionState] = useState<Region>(DEFAULT_REGION);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  // Re-resolve whenever any input signal changes (also honoring ?country=SG|BN|TH|ID|US|MY|reset).
  useEffect(() => {
    if (typeof window !== "undefined") {
      const override = readCountryOverrideFromSearch(window.location.search);
      if (override === "RESET") {
        clearRegionCache();
        writeJson(MANUAL_KEY, false);
        setLocalManual(false);
        try {
          document.cookie = "ilwir_market=; Path=/; Max-Age=0; SameSite=Lax";
        } catch {
          /* ignore */
        }
      } else if (override) {
        const next = buildRegion(override, "user", null);
        setRegionState(next);
        try {
          localStorage.setItem("ilwir.region.v1", JSON.stringify({ region: next, ts: Date.now() }));
          document.cookie = `ilwir_market=${encodeURIComponent(override)}; Path=/; Max-Age=2592000; SameSite=Lax`;
        } catch {
          /* ignore */
        }
        writeJson(MANUAL_KEY, true);
        setLocalManual(true);
        return;
      }
    }
    const next = resolveRegion({
      userPreferredCountry,
      userPreferredCity,
      ipCountry,
    });
    setRegionState((prev) =>
      prev.country === next.country && prev.city === next.city && prev.source === next.source
        ? prev
        : next,
    );
  }, [userPreferredCountry, userPreferredCity, ipCountry]);

  // Local manual-override flag (survives reloads even when not signed in).
  const [localManual, setLocalManual] = useState<boolean>(false);
  useEffect(() => {
    setLocalManual(readJson<boolean>(MANUAL_KEY, false));
  }, []);
  const manualOverride = serverManual || localManual;

  // Analytics: emit once per (source, country) combination.
  const lastEmitted = useRef<string | null>(null);
  useEffect(() => {
    const key = `${region.source}::${region.country}`;
    if (lastEmitted.current === key) return;
    lastEmitted.current = key;
    track("location.resolved", {
      source: region.source,
      country: region.country,
      city: region.city,
      currency: region.currency,
      confidence: region.confidence,
      authenticated: isAuthenticated,
      manual: manualOverride,
    });
  }, [region, isAuthenticated, manualOverride]);

  const setRegion = useCallback(
    (country: string, city?: string | null) => {
      const next = buildRegion(country, "user", city ?? null);
      setRegionState(next);
      try {
        localStorage.setItem("ilwir.region.v1", JSON.stringify({ region: next, ts: Date.now() }));
        localStorage.setItem(DISMISS_KEY, "1");
      } catch {
        /* quota */
      }
      writeJson(MANUAL_KEY, true);
      setLocalManual(true);
      track("location.user_override", { country, city: city ?? null });
      if (isAuthenticated) {
        void persistRegion({
          data: {
            country,
            city: city ?? null,
            currency: COUNTRY_CURRENCY[country],
          },
        }).catch((e) => console.error("[setRegion]", e));
      }
    },
    [isAuthenticated, persistRegion],
  );

  // Low-confidence fallback prompt.
  const [dismissed, setDismissed] = useState<boolean>(false);
  useEffect(() => {
    try {
      setDismissed(!!localStorage.getItem(DISMISS_KEY));
    } catch { /* private mode */ }
  }, []);
  const needsConfirmation =
    hydrated &&
    !dismissed &&
    region.source === "default" &&
    !userPreferredCountry &&
    region.confidence === "low";

  const dismissConfirmation = useCallback(() => {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* quota */
    }
    setDismissed(true);
    track("location.prompt_dismissed", { country: region.country });
  }, [region.country]);

  // ─── Smart suggestion ──────────────────────────────────────────────
  // Compare current ecosystem with what device signals think. If they
  // disagree, offer a one-tap switch. Respect per-country cooldown so we
  // never nag. Never shown for the same country twice within the window.
  const detection = useMemo(() => autoDetectRegion(ipCountry), [ipCountry]);
  const autoDetected = detection.region;

  const [suggestDismissed, setSuggestDismissed] = useState<Record<string, number>>({});
  useEffect(() => {
    setSuggestDismissed(readJson<Record<string, number>>(SUGGEST_DISMISS_KEY, {}));
  }, []);
  // Session-level instant hide — clears the banner the moment the user
  // accepts or dismisses, without waiting for cross-state re-renders.
  const [sessionHidden, setSessionHidden] = useState(false);

  const suggestion = useMemo<Region | null>(() => {
    // Locale/timezone are browser-only. A suggestion cannot render until
    // hydration, otherwise SSR and an en-US client paint different banners.
    if (!hydrated || sessionHidden) return null;
    if (!autoDetected || autoDetected.source === "default") return null;
    if (autoDetected.country === region.country) return null;
    const ts = suggestDismissed[autoDetected.country] ?? 0;
    if (Date.now() - ts < SUGGEST_COOLDOWN_MS) return null;

    // ─── Confidence gate ─────────────────────────────────────────────
    // Locale alone is noisy (English speakers anywhere can have en-US,
    // travellers carry their phone language). Timezone alone is also
    // noisy near borders / DST overlaps. Only trust the signal when:
    //   • IP says so (physical network location), OR
    //   • at least 2 of {locale, timezone, ip} agree.
    const ipBacked = detection.signals.ip === autoDetected.country;
    const multiSignal = detection.agreement >= 2;
    if (!ipBacked && !multiSignal) return null;

    // ─── Meaningful-discrepancy gate ─────────────────────────────────
    // Suppress noise between neighbour countries that share an ecosystem
    // (same continent bucket). Only surface when the mismatch crosses
    // continents — that's where currency, culture, and venues all change.
    const sameContinent =
      !!CONTINENT[autoDetected.country] &&
      !!CONTINENT[region.country] &&
      CONTINENT[autoDetected.country] === CONTINENT[region.country];

    const firstLaunch = !manualOverride;
    const majorMismatch = !sameContinent;
    const majorTravel = manualOverride && ipBacked && !sameContinent;

    // First-launch nudge still requires high confidence (above gate),
    // but doesn't need a cross-continent jump — any clearly-detected
    // country beats the default.
    if (!(firstLaunch || majorMismatch || majorTravel)) return null;
    return autoDetected;
  }, [hydrated, autoDetected, detection, region.country, suggestDismissed, sessionHidden, manualOverride]);

  const acceptSuggestion = useCallback(() => {
    if (!suggestion) return;
    track("location.suggestion_accepted", {
      from: region.country,
      to: suggestion.country,
      source: suggestion.source,
    });
    setSessionHidden(true);
    setRegion(suggestion.country);
  }, [suggestion, region.country, setRegion]);

  const dismissSuggestion = useCallback(() => {
    if (!suggestion) return;
    const next = { ...suggestDismissed, [suggestion.country]: Date.now() };
    setSuggestDismissed(next);
    writeJson(SUGGEST_DISMISS_KEY, next);
    setSessionHidden(true);
    track("location.suggestion_dismissed", {
      from: region.country,
      to: suggestion.country,
    });
  }, [suggestion, region.country, suggestDismissed]);

  const value = useMemo<RegionCtx>(
    () => ({
      region,
      setRegion,
      manualOverride,
      ready: region.source !== "default",
      needsConfirmation,
      dismissConfirmation,
      autoDetected,
      suggestion,
      acceptSuggestion,
      dismissSuggestion,
    }),
    [
      region,
      setRegion,
      manualOverride,
      needsConfirmation,
      dismissConfirmation,
      autoDetected,
      suggestion,
      acceptSuggestion,
      dismissSuggestion,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRegionContext(): RegionCtx {
  const v = useContext(Ctx);
  if (!v) {
    const region = resolveRegion();
    const autoDetected = autoDetectRegion(null).region;
    return {
      region,
      setRegion: () => {},
      manualOverride: false,
      ready: region.source !== "default",
      needsConfirmation: false,
      dismissConfirmation: () => {},
      autoDetected,
      suggestion: null,
      acceptSuggestion: () => {},
      dismissSuggestion: () => {},
    };
  }
  return v;
}
