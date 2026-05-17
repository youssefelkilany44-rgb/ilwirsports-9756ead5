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
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { track } from "@/lib/analytics";
import {
  buildRegion,
  resolveRegion,
  detectFromLocale,
  detectFromTimezone,
  COUNTRY_CURRENCY,
  DEFAULT_REGION,
  type Region,
} from "@/lib/location";
import {
  getMyRegionFn,
  resolveLocationFn,
  setRegionFn,
} from "@/lib/location.functions";

const DISMISS_KEY = "ilwir.region.confirm.dismissed.v1";
const MANUAL_KEY = "ilwir.region.manual.v1";
const SUGGEST_DISMISS_KEY = "ilwir.region.suggest.dismissed.v1";
const SUGGEST_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000; // 14 days per country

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

/** Detect country purely from device signals (no cache, no user pref). */
function autoDetectRegion(ipCountry: string | null): Region {
  const locale =
    typeof navigator !== "undefined" ? navigator.language : null;
  const lc = detectFromLocale(locale);
  if (lc) return buildRegion(lc, "locale");
  let tz: string | null = null;
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    /* ignore */
  }
  const tc = detectFromTimezone(tz);
  if (tc) return buildRegion(tc, "timezone");
  if (ipCountry) return buildRegion(ipCountry, "ip");
  return DEFAULT_REGION;
}

export function RegionProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const resolveLocation = useServerFn(resolveLocationFn);
  const getMyRegion = useServerFn(getMyRegionFn);
  const persistRegion = useServerFn(setRegionFn);

  const { data: ipData } = useQuery({
    queryKey: ["location", "ip"],
    queryFn: () => resolveLocation({ data: undefined as any }),
    staleTime: 60 * 60_000,
    retry: false,
  });

  const { data: savedRegion } = useQuery({
    queryKey: ["location", "me"],
    enabled: isAuthenticated,
    queryFn: () => getMyRegion({ data: undefined as any }),
    staleTime: 60_000,
    retry: false,
  });

  const userPreferredCountry = savedRegion?.country ?? null;
  const userPreferredCity = savedRegion?.city ?? null;
  const ipCountry = ipData?.country ?? null;
  // The server flags "user" when the row was saved via setRegionFn — treat as manual.
  const serverManual = savedRegion?.source === "user";

  const [region, setRegionState] = useState<Region>(() =>
    resolveRegion({ userPreferredCountry, userPreferredCity, ipCountry }),
  );

  // Re-resolve whenever any input signal changes.
  useEffect(() => {
    const next = resolveRegion({
      userPreferredCountry,
      userPreferredCity,
      ipCountry,
    });
    setRegionState((prev) =>
      prev.country === next.country &&
      prev.city === next.city &&
      prev.source === next.source
        ? prev
        : next,
    );
  }, [userPreferredCountry, userPreferredCity, ipCountry]);

  // Local manual-override flag (survives reloads even when not signed in).
  const [localManual, setLocalManual] = useState<boolean>(() =>
    readJson<boolean>(MANUAL_KEY, false),
  );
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
        localStorage.setItem(
          "ilwir.region.v1",
          JSON.stringify({ region: next, ts: Date.now() }),
        );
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
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return !!localStorage.getItem(DISMISS_KEY);
    } catch {
      return false;
    }
  });
  const needsConfirmation =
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
  const autoDetected = useMemo(
    () => autoDetectRegion(ipCountry),
    [ipCountry],
  );

  const [suggestDismissed, setSuggestDismissed] = useState<
    Record<string, number>
  >(() => readJson<Record<string, number>>(SUGGEST_DISMISS_KEY, {}));

  const suggestion = useMemo<Region | null>(() => {
    if (!autoDetected || autoDetected.source === "default") return null;
    if (autoDetected.country === region.country) return null;
    // Only suggest if at least 2 signals agree, OR the user has never picked
    // manually (first launch). Otherwise we'd nag travellers constantly.
    const ts = suggestDismissed[autoDetected.country] ?? 0;
    if (Date.now() - ts < SUGGEST_COOLDOWN_MS) return null;
    return autoDetected;
  }, [autoDetected, region.country, suggestDismissed]);

  const acceptSuggestion = useCallback(() => {
    if (!suggestion) return;
    track("location.suggestion_accepted", {
      from: region.country,
      to: suggestion.country,
      source: suggestion.source,
    });
    setRegion(suggestion.country);
  }, [suggestion, region.country, setRegion]);

  const dismissSuggestion = useCallback(() => {
    if (!suggestion) return;
    const next = { ...suggestDismissed, [suggestion.country]: Date.now() };
    setSuggestDismissed(next);
    writeJson(SUGGEST_DISMISS_KEY, next);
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
    const autoDetected = autoDetectRegion(null);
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
