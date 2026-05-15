/**
 * RegionContext — single source of truth for the user's resolved region.
 *
 * Resolves the region via the priority chain in `src/lib/location.ts`,
 * exposes it to the whole app, persists user overrides across sessions
 * (localStorage + DB when authenticated), and instruments which signal
 * (saved / locale / timezone / ip / default / user / gps) was used.
 *
 * Components that need region-aware filtering (venue picker, region chip,
 * low-confidence prompts, etc.) should consume `useRegionContext()` rather
 * than re-running `resolveRegion()` themselves.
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
  COUNTRY_CURRENCY,
  type Region,
} from "@/lib/location";
import {
  getMyRegionFn,
  resolveLocationFn,
  setRegionFn,
} from "@/lib/location.functions";

const DISMISS_KEY = "ilwir.region.confirm.dismissed.v1";

type RegionCtx = {
  region: Region;
  setRegion: (country: string, city?: string | null) => void;
  /** True once a high-/medium-confidence resolution is available. */
  ready: boolean;
  /** True when the resolver had to fall back to "default" / "low" confidence. */
  needsConfirmation: boolean;
  /** Mark the low-confidence prompt as dismissed for this browser. */
  dismissConfirmation: () => void;
};

const Ctx = createContext<RegionCtx | null>(null);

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
    });
  }, [region, isAuthenticated]);

  const setRegion = useCallback(
    (country: string, city?: string | null) => {
      const next = buildRegion(country, "user", city ?? null);
      setRegionState(next);
      try {
        // Persist override to localStorage so it survives reloads.
        localStorage.setItem(
          "ilwir.region.v1",
          JSON.stringify({ region: next, ts: Date.now() }),
        );
        localStorage.setItem(DISMISS_KEY, "1");
      } catch {
        /* quota */
      }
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

  // Low-confidence fallback: prompt only when we truly had to default,
  // the user hasn't already chosen, and they haven't dismissed it.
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

  const value = useMemo<RegionCtx>(
    () => ({
      region,
      setRegion,
      ready: region.source !== "default",
      needsConfirmation,
      dismissConfirmation,
    }),
    [region, setRegion, needsConfirmation, dismissConfirmation],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useRegionContext(): RegionCtx {
  const v = useContext(Ctx);
  if (!v) {
    // Fail-safe fallback so unwrapped components don't crash — they get the
    // pure resolver result without persistence/analytics.
    const region = resolveRegion();
    return {
      region,
      setRegion: () => {},
      ready: region.source !== "default",
      needsConfirmation: false,
      dismissConfirmation: () => {},
    };
  }
  return v;
}
