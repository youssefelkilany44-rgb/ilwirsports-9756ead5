// @vitest-environment happy-dom
/**
 * 031 — session-detail UI & reliability repair (owner annotations 2026-11-06).
 *
 * Covers: responsive prayer/arrival panel + hero line, functional Google Maps
 * URLs, tile load / failure status, mosque outage fallback link, and Qibla
 * sensor permission states. Unit/component level only — not E2E.
 */
import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ context: null as unknown }));

vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-start")>()),
  useServerFn: () =>
    vi.fn(async (args: { data?: { session_id?: string } }) =>
      args.data?.session_id ? mocks.context : { found: false, reason: "unavailable" },
    ),
}));
vi.mock("@/lib/weather", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/weather")>()),
  fetchVenueForecast: vi.fn(async () => null),
  fetchVenueAirQuality: vi.fn(async () => null),
}));
vi.mock("framer-motion", () => ({
  motion: {
    div: ({
      children,
      animate: _a,
      initial: _i,
      transition: _t,
      ...rest
    }: Record<string, unknown>) => <div {...(rest as object)}>{children as React.ReactNode}</div>,
  },
}));

import { SessionQuickStrip } from "@/components/sessions/SessionQuickStrip";
import { LuxuryQiblaCompass } from "@/components/sessions/LuxuryQiblaCompass";
import { createBaseLayer } from "@/lib/map/tile-provider";
import {
  detectCompassSupport,
  nearbyMosquesSearchUrl,
  routedSummary,
} from "@/lib/map/session-map-links";
import { buildVenueDirectionsUrl } from "@/lib/venue-directions";

const CONTEXT = {
  prayer: "Isha",
  time: "20:31",
  tz: "Asia/Kuala_Lumpur",
  access_verified: true,
  before_kickoff: true,
  minutes_before_kickoff: 50,
};

function renderStrip(props: Partial<Parameters<typeof SessionQuickStrip>[0]> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <SessionQuickStrip
        sessionId="s1"
        startAt={new Date(Date.now() + 3 * 3600_000).toISOString()}
        lat={3.139}
        lng={101.6869}
        venueName="Padang Merbok"
        viewerId="u1"
        venueType="outdoor"
        isPastSession={false}
        {...props}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.context = CONTEXT;
});
afterEach(() => cleanup());

describe("prayer & arrival panel", () => {
  it("wraps into a grid that collapses to one column below 360px, with a >=44px Get directions CTA", async () => {
    renderStrip();
    await screen.findByTestId("quick-strip-prayer");
    const grid = screen.getByTestId("quick-strip-prayer").closest("dl")!;
    expect(grid.className).toContain("grid-cols-1");
    expect(grid.className).toContain("min-[360px]:grid-cols-2");
    const nav = screen.getByTestId("quick-strip-navigate");
    expect(nav.className).toContain("min-h-12");
    expect(nav.className).toContain("w-full");
    expect(nav.textContent).toContain("Get directions");
  });

  it("hero variant shows prayer, the ikhlas line once and a Google directions link", async () => {
    renderStrip({ variant: "hero" });
    expect((await screen.findByTestId("hero-prayer")).textContent).toContain("Isha");
    expect(screen.getByTestId("hero-ikhlas-line").textContent).toContain(
      "Pray on time. Play with ikhlas.",
    );
    expect(screen.getByTestId("hero-prayer").textContent).toContain("50m before kickoff");
    const href = screen.getByTestId("hero-navigate").getAttribute("href")!;
    expect(href.startsWith("https://www.google.com/maps/dir/?api=1&destination=")).toBe(true);
    expect(screen.getByTestId("hero-navigate").className).toContain("min-h-11");
  });

  it("uses a prayer DURING a session instead of calling the earlier one next", async () => {
    mocks.context = {
      ...CONTEXT,
      display_prayer: {
        name: "isha",
        label: "Isha",
        time: "20:31",
        relation: "during",
        minutes_gap: 31,
      },
    };
    renderStrip({ variant: "hero" });
    const prayer = await screen.findByTestId("hero-prayer");
    expect(prayer.textContent).toContain("Prayer during session");
    expect(prayer.textContent).toContain("31m after kickoff");
  });

  it("explains a prayer shortly AFTER the session ends", async () => {
    mocks.context = {
      ...CONTEXT,
      prayer: null,
      before_kickoff: false,
      display_prayer: {
        name: "fajr",
        label: "Fajr",
        time: "05:48",
        relation: "after",
        minutes_gap: 40,
      },
    };
    renderStrip();
    const prayer = await screen.findByTestId("quick-strip-prayer");
    expect(prayer.textContent).toContain("Fajr");
    expect(prayer.textContent).toContain("40m after session ends");
    expect(prayer.closest("div")?.querySelector("dt")?.textContent).toContain(
      "Prayer after session",
    );
  });

  it("panel can drop the line when the hero already shows it", async () => {
    renderStrip({ showLine: false });
    await screen.findByTestId("quick-strip-prayer");
    expect(screen.queryByText("Pray on time. Play with ikhlas.")).toBeNull();
  });

  it("never shows a guessed prayer when access is not verified", async () => {
    mocks.context = { prayer: "Isha", time: "20:31", access_verified: false };
    renderStrip({ variant: "hero" });
    await screen.findByTestId("hero-navigate");
    expect(screen.queryByTestId("hero-prayer")).toBeNull();
  });
});

describe("maps URLs", () => {
  it("builds official Google Maps universal links", () => {
    expect(buildVenueDirectionsUrl({ latitude: 3.139, longitude: 101.6869 })).toMatch(
      /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=3\.139%2C101\.6869|^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=3\.139,101\.6869/,
    );
    const mosque = nearbyMosquesSearchUrl(3.139, 101.6869)!;
    expect(mosque.startsWith("https://www.google.com/maps/search/?api=1&query=")).toBe(true);
    expect(decodeURIComponent(mosque)).toContain("mosque near 3.13900,101.68690");
    expect(nearbyMosquesSearchUrl(Number.NaN, 1)).toBeNull();
  });

  it("only summarises a real routed result, never a fabricated ETA", () => {
    expect(routedSummary(4200, 600)).toBe("4.2 km · 10 min drive");
    expect(routedSummary(undefined, 600)).toBeNull();
    expect(routedSummary(Number.NaN, 600)).toBeNull();
  });
});

describe("tile status", () => {
  function fakeL() {
    const layers: Array<{ fire: (e: string) => void; url: string }> = [];
    const L = {
      tileLayer(url: string) {
        const h = new Map<string, Set<() => void>>();
        const layer = {
          url,
          on(e: string, f: () => void) {
            (h.get(e) ?? h.set(e, new Set()).get(e)!).add(f);
            return layer;
          },
          off(e: string, f: () => void) {
            h.get(e)?.delete(f);
            return layer;
          },
          fire(e: string) {
            for (const f of h.get(e) ?? []) f();
          },
        };
        layers.push(layer);
        return layer;
      },
      layerGroup() {
        return {
          addLayer() {
            return this;
          },
          removeLayer() {
            return this;
          },
        };
      },
    };
    return { L: L as never, layers };
  }

  afterEach(() => vi.unstubAllEnvs());

  it("reports ready on the first painted tile", () => {
    vi.stubEnv("VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN", "");
    const { L, layers } = fakeL();
    const statuses: string[] = [];
    createBaseLayer(L, { onStatusChange: (s) => statuses.push(s) });
    layers[0].fire("tileload");
    expect(statuses).toEqual(["ready"]);
  });

  it("tries OpenStreetMap first, falls back to keyed CARTO, then reports failure", () => {
    vi.stubEnv("VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN", "pk.fixture");
    vi.stubEnv("VITE_CARTO_BASEMAP_PUBLIC_KEY", "public-key");
    const { L, layers } = fakeL();
    const statuses: string[] = [];
    createBaseLayer(L, { onStatusChange: (s) => statuses.push(s) });
    expect(layers[0].url).toContain("tile.openstreetmap.org");
    for (let i = 0; i < 4; i++) layers[0].fire("tileerror");
    expect(layers).toHaveLength(2);
    expect(layers[1].url).toContain("basemaps.cartocdn.com");
    for (let i = 0; i < 3; i++) layers[1].fire("tileerror");
    expect(statuses).toEqual(["failed"]);
  });

  it("OpenStreetMap labels stay readable without dark inversion", () => {
    const css = readFileSync("src/styles.css", "utf8");
    expect(css).toContain("filter: saturate(0.96) contrast(1.04)");
    expect(css).not.toContain("invert(0.92)");
    expect(css).toContain(".ilwir-map-provider-carto-dark .leaflet-tile");
  });

  it("the session map renders a labelled fallback card with an external map link", () => {
    const src = readFileSync("src/components/sessions/PremiumSessionMap.tsx", "utf8");
    expect(src).toContain('data-testid="psm-tile-fallback"');
    expect(src).toContain("Open in Google Maps");
    expect(src).toContain("TILE_LOAD_TIMEOUT_MS");
    expect(src).toContain("Search nearby mosques on Google Maps");
  });
});

describe("Qibla sensor permission states", () => {
  const base = {
    bearingDeg: 293,
    cardinal: "north-west",
    headingDeg: null,
    approximate: true,
    origin: "venue" as const,
    accuracyM: null,
    onEnableLive: vi.fn(),
    onUseMyLocation: vi.fn(),
    compassEnabled: false,
  };

  it("detects auto vs iOS gesture vs unsupported", () => {
    expect(detectCompassSupport({ DeviceOrientationEvent: class {} })).toBe("auto");
    const ios = class {} as unknown as { requestPermission?: () => void };
    ios.requestPermission = () => undefined;
    expect(detectCompassSupport({ DeviceOrientationEvent: ios })).toBe("needs-gesture");
    expect(detectCompassSupport({})).toBe("unsupported");
    expect(detectCompassSupport(null)).toBe("unsupported");
  });

  it("iOS: one explicit tap CTA to activate the live dial", () => {
    render(<LuxuryQiblaCompass {...base} mode="auto" liveNeedsGesture />);
    expect(screen.getByTestId("lqc-cta").textContent).toBe("Activate live compass");
  });

  it("auto-subscribe browsers do not offer a pretend 'activate'; CTA is the location request", () => {
    render(<LuxuryQiblaCompass {...base} mode="auto" liveNeedsGesture={false} />);
    expect(screen.getByTestId("lqc-cta").textContent).toBe("Use my location");
  });

  it("unsupported sensor stays in fallback mode and never claims live", () => {
    render(<LuxuryQiblaCompass {...base} mode="unsupported" liveNeedsGesture={false} />);
    expect(screen.getByTestId("lqc-root").getAttribute("data-mode")).toBe("unsupported");
    expect(screen.getByTestId("lqc-dial").getAttribute("aria-label")).toMatch(
      /live compass not enabled/,
    );
  });

  it("states location denied vs venue default", () => {
    const { unmount } = render(
      <LuxuryQiblaCompass {...base} mode="auto" liveNeedsGesture={false} locationDenied />,
    );
    expect(screen.getByTestId("lqc-origin-note").textContent).toBe(
      "Location denied — using the session venue",
    );
    unmount();
    render(<LuxuryQiblaCompass {...base} mode="auto" liveNeedsGesture={false} />);
    expect(screen.getByTestId("lqc-origin-note").textContent).toBe("Using the session venue");
  });
});
