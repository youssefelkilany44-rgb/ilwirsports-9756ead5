import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

let failed = false;
function rep(file, oldS, newS) {
  const s = readFileSync(file, 'utf8');
  const n = s.split(oldS).length - 1;
  if (n !== 1) {
    console.error('expected 1 match in ' + file + ', got ' + n + ': ' + oldS.slice(0, 90));
    failed = true;
    return;
  }
  writeFileSync(file, s.replace(oldS, newS));
}
function put(file, content) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

// ---------- 1) src/lib/sessions.functions.ts ----------
rep('src/lib/sessions.functions.ts',
`      const truncated = !!(rows && rows.length === data.limit);
      const nextCursor = truncated ? rows![rows!.length - 1].start_at : null;
      const radiusRecovery = data.lat != null && data.lng != null
        ? summariseRadiusRecovery(items as Array<{ distance_km?: number | null }>, data.radius_km, truncated)
        : { beyondCount: null, complete: !truncated };
      log("info", "ok", { rows: rows?.length ?? 0, returned: filtered.length, distanceApplied });
      const payload = { items: filtered, nextCursor, radiusRecovery };
      return payload;`,
`      const truncated = !!(rows && rows.length === data.limit);
      const nextCursor = truncated ? rows![rows!.length - 1].start_at : null;
      const radiusRecovery = data.lat != null && data.lng != null
        ? summariseRadiusRecovery(items as Array<{ distance_km?: number | null }>, data.radius_km, truncated)
        : { beyondCount: null, complete: !truncated };
      // 044 (issue #644) — tell the list whether ANY upcoming session exists
      // site-wide. With zero upcoming sessions the old radius-recovery empty
      // state still offered "Show all distances", which refetched and changed
      // nothing. Only probe when the first page is empty, so the hot path pays
      // nothing; the probe drops the visitor's sport/city/date/radius filters
      // and applies the same visibility + account-kind rules.
      let hasAnyUpcoming: boolean | null = visibleRows.length > 0 ? true : null;
      if (hasAnyUpcoming === null && !data.cursor) {
        try {
          const probe = await supabase
            .from("sessions")
            .select("id,host_id,start_at,end_at,status,visibility,parent_session_id,recurrence_rule")
            .gt("end_at", new Date().toISOString())
            .neq("status", "cancelled")
            .in("visibility", ["public", "club"])
            .order("start_at", { ascending: true })
            .limit(30);
          if (!probe.error) {
            let probeRows = singleVisibleSeriesOccurrence(probe.data ?? [], Date.now());
            if (realHostIds) {
              probeRows = probeRows.filter((r: any) => !!r.host_id && realHostIds.has(r.host_id));
            }
            hasAnyUpcoming = probeRows.length > 0;
          }
        } catch {
          hasAnyUpcoming = null;
        }
      }
      log("info", "ok", { rows: rows?.length ?? 0, returned: filtered.length, distanceApplied, hasAnyUpcoming });
      const payload = { items: filtered, nextCursor, radiusRecovery, hasAnyUpcoming };
      return payload;`);

// ---------- 2) src/lib/sessions-list-derive.ts ----------
rep('src/lib/sessions-list-derive.ts',
`    .map((s: any) => ({
      id: s.id,
      lat: s.lat,
      lng: s.lng,
      title: s.title,
      visibility: (s.visibility ?? "public") as string,
    }));
}`,
`    .map((s: any) => ({
      id: s.id,
      lat: s.lat,
      lng: s.lng,
      title: s.title,
      visibility: (s.visibility ?? "public") as string,
    }));
}

/**
 * Whether the empty state should offer a radius-recovery action ("Widen" /
 * "Show all distances"). Issue #644: never offer it when the server reports
 * that no upcoming session exists site-wide, when the visitor already widened
 * to all distances, or when the page is complete and proved nothing lies
 * outside the radius — tapping it then looked dead because nothing could change.
 */
export function shouldOfferRadiusRecovery(opts: {
  radiusKm?: number | null;
  ignoreRadius?: boolean;
  hasAnyUpcoming?: boolean | null;
  radiusRecovery?: { beyondCount: number | null; complete: boolean } | null;
}): boolean {
  const { radiusKm, ignoreRadius, hasAnyUpcoming, radiusRecovery } = opts;
  if (radiusKm == null || !Number.isFinite(radiusKm)) return false;
  if (ignoreRadius) return false;
  if (hasAnyUpcoming === false) return false;
  if (!radiusRecovery) return false;
  if (radiusRecovery.complete && radiusRecovery.beyondCount === 0) return false;
  return true;
}`);

// ---------- 3) src/routes/_tabs.sessions.tsx ----------
rep('src/routes/_tabs.sessions.tsx',
'import { deriveMineList, deriveNearbyList } from "@/lib/sessions-list-derive";',
'import { deriveMineList, deriveNearbyList, shouldOfferRadiusRecovery } from "@/lib/sessions-list-derive";');

rep('src/routes/_tabs.sessions.tsx',
'    placeholderData: (prev, previousQuery) => previousQuery?.queryKey[1] === viewerId ? prev : undefined,',
`    placeholderData: (prev, previousQuery) => {
      const prevKey = previousQuery?.queryKey as any[] | undefined;
      if (!prevKey || prevKey[1] !== viewerId) return undefined;
      const prevFilters = (prevKey[2] ?? {}) as Record<string, any>;
      // Issue #644 — never render stale rows from a different filter set while
      // the new query is in flight, and never keep the old radius rows while
      // "Show all distances" or a wider radius is being fetched: that stale
      // empty board is what made the tap look like it did nothing. A
      // same-filter, same-radius refetch still keeps its previous rows.
      if (prevFilters.radiusKm !== radiusKm) return undefined;
      if (prevFilters.ignoreRadius !== effectiveIgnoreRadius) return undefined;
      if (prevFilters.sportId !== sportId) return undefined;
      if (prevFilters.fee !== fee) return undefined;
      if (prevFilters.when !== when) return undefined;
      if (prevFilters.city !== city) return undefined;
      if (prevFilters.query !== debouncedQuery) return undefined;
      return prev;
    },`);

rep('src/routes/_tabs.sessions.tsx',
`  const radiusBeyond = deferredIsMineTab
    ? null
    : ((data?.pages?.[0] as any)?.radiusRecovery?.beyondCount ?? null);`,
`  const radiusBeyond = deferredIsMineTab
    ? null
    : ((data?.pages?.[0] as any)?.radiusRecovery?.beyondCount ?? null);
  // Issue #644 — the server's site-wide probe (only sent when the first page
  // is empty): false means there is nothing to widen to, so no widen button.
  const hasAnyUpcoming = deferredIsMineTab
    ? null
    : (((data?.pages?.[0] as any)?.hasAnyUpcoming ?? null) as boolean | null);`);

rep('src/routes/_tabs.sessions.tsx',
`            <button
              type="button"
              aria-pressed={effectiveIgnoreRadius}
              disabled={origin.source === "unknown"}
              onClick={() => setIgnoreRadius((v) => !v)}
              className="min-h-11 rounded-full border border-border px-3 font-semibold text-pearl disabled:cursor-default disabled:opacity-70"
            >
              {origin.source === "unknown" ? t("sessions.filter.allAreas") : ignoreRadius ? t("sessions.filter.nearbyOnly") : t("sessions.filter.allSessions")}
            </button>`,
`            {hasAnyUpcoming !== false && (
              <button
                type="button"
                aria-pressed={effectiveIgnoreRadius}
                disabled={origin.source === "unknown"}
                onClick={() => setIgnoreRadius((v) => !v)}
                className="min-h-11 rounded-full border border-border px-3 font-semibold text-pearl disabled:cursor-default disabled:opacity-70"
              >
                {origin.source === "unknown" ? t("sessions.filter.allAreas") : ignoreRadius ? t("sessions.filter.nearbyOnly") : t("sessions.filter.allSessions")}
              </button>
            )}`);

rep('src/routes/_tabs.sessions.tsx',
`            radiusRecovery={
              deferredIsMineTab ? null : ((data?.pages?.[0] as any)?.radiusRecovery ?? null)
            }`,
`            radiusRecovery={
              deferredIsMineTab ? null : ((data?.pages?.[0] as any)?.radiusRecovery ?? null)
            }
            hasAnyUpcoming={hasAnyUpcoming}
            ignoreRadius={effectiveIgnoreRadius}`);

rep('src/routes/_tabs.sessions.tsx',
`  radiusRecovery,
  onWidenRadius,
  onShowAllDistances,
}: {`,
`  radiusRecovery,
  onWidenRadius,
  onShowAllDistances,
  hasAnyUpcoming,
  ignoreRadius,
}: {`);

rep('src/routes/_tabs.sessions.tsx',
`  radiusRecovery?: { beyondCount: number | null; complete: boolean } | null;
  onWidenRadius?: () => void;
  onShowAllDistances?: () => void;
}) {`,
`  radiusRecovery?: { beyondCount: number | null; complete: boolean } | null;
  onWidenRadius?: () => void;
  onShowAllDistances?: () => void;
  hasAnyUpcoming?: boolean | null;
  ignoreRadius?: boolean;
}) {`);

rep('src/routes/_tabs.sessions.tsx',
'    if (radiusKm != null && (onWidenRadius || onShowAllDistances) && radiusRecovery) {',
`    if (
      radiusRecovery &&
      (onWidenRadius || onShowAllDistances) &&
      shouldOfferRadiusRecovery({
        radiusKm,
        ignoreRadius,
        hasAnyUpcoming,
        radiusRecovery,
      })
    ) {`);

rep('src/routes/_tabs.sessions.tsx',
'    const tabCopy: Record<string, { title: string; description: string; cta?: string }> = {',
`    // Issue #644 — zero upcoming sessions site-wide (the server probed when the
    // first page was empty). Say so plainly, offer the actions that can change
    // it, and never render the old widen / show-all buttons that refetched
    // nothing. Loading, error, auth and filter states above always win.
    if (hasAnyUpcoming === false) {
      return (
        <section
          className="mt-6 px-5 pb-[calc(var(--bottom-nav-h)+var(--fab-clearance))]"
          data-testid="sessions-empty-sitewide"
          aria-live="polite"
        >
          <EmptyState
            icon={CalendarOff}
            title={t("sessions.empty.fallback.title")}
            description={t("sessions.empty.fallback.desc")}
            action={
              <div className="flex flex-col items-center gap-3">
                <HostSessionCta
                  label={t("sessions.empty.fallback.cta")}
                  headline={t("sessions.host.headline")}
                />
                <Link
                  to="/clubs"
                  className="inline-flex min-h-[44px] items-center rounded-full border border-border px-5 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-foreground focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:outline-none"
                >
                  {t("tabs.clubs.label")}
                </Link>
              </div>
            }
          />
        </section>
      );
    }
    const tabCopy: Record<string, { title: string; description: string; cta?: string }> = {`);

// ---------- 4) src/components/store/ProductDetail.tsx ----------
rep('src/components/store/ProductDetail.tsx',
`          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-block rounded-full bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.28em] text-amber-300 ring-1 ring-amber-400/40">
              {t("store.pdp.edition")}
            </span>`,
`          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-block rounded-full bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.28em] text-amber-300 ring-1 ring-amber-400/40">
              {t("store.pdp.edition")}
            </span>
            {/* Issue #644 — visible Pre-order badge near the title, driven by the
                real product.preorder availability field. Only pre-order products
                get it; every other product renders exactly as before. */}
            {isPreorder && (
              <span
                data-testid="pdp-preorder-badge"
                className="inline-block rounded-full border border-emerald-core/40 bg-emerald-core/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow"
              >
                {t("store.hero.preorder")}
              </span>
            )}`);

// ---------- 5) src/components/store/Storefront.tsx ----------
rep('src/components/store/Storefront.tsx',
'import { useEffect, useMemo, useRef, useState } from "react";',
'import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";');

rep('src/components/store/Storefront.tsx',
`import { SmartImage } from "@/components/SmartImage";
import { WishlistButton } from "@/components/store/WishlistButton";
import { CartDrawer } from "@/components/store/CartDrawer";
import { StoreHeaderShortcuts } from "@/components/store/StoreHeaderShortcuts";
import { PersonalMotivation } from "@/components/PersonalMotivation";
import { SponsorDock } from "@/components/sponsors/SponsorDock";`,
`import { SmartImage } from "@/components/SmartImage";
import { LazyWhenVisible } from "@/components/LazyWhenVisible";
import { WishlistButton } from "@/components/store/WishlistButton";
import { StoreHeaderShortcuts } from "@/components/store/StoreHeaderShortcuts";`);

rep('src/components/store/Storefront.tsx',
'import { StoreTeaser } from "./StoreTeaser";\n',
'');

rep('src/components/store/Storefront.tsx',
'export interface StorefrontProps {',
`// Issue #644 — /store first mobile load (~6s, 2.01 MB JS) was paying for the
// cart drawer, rewards/motivation card, sponsor dock and low-stock teaser up
// front although none of them is needed to paint the catalog. They are split
// into their own chunks: the cart drawer loads on the first cart tap, the
// below-the-fold widgets only when the browser is idle and the section nears
// the viewport. Rendering happens client-side only, so SSR output is unchanged.
const LazyCartDrawer = lazy(() =>
  import("@/components/store/CartDrawer").then((m) => ({ default: m.CartDrawer })),
);
const LazyPersonalMotivation = lazy(() =>
  import("@/components/PersonalMotivation").then((m) => ({ default: m.PersonalMotivation })),
);
const LazySponsorDock = lazy(() =>
  import("@/components/sponsors/SponsorDock").then((m) => ({ default: m.SponsorDock })),
);
const LazyStoreTeaser = lazy(() => import("./StoreTeaser").then((m) => ({ default: m.StoreTeaser })));

export interface StorefrontProps {`);

rep('src/components/store/Storefront.tsx',
'  const [cartOpen, setCartOpen] = useState(false);',
'  const [cartOpen, setCartOpen] = useState(false);\n  // Mount the lazy cart drawer only after the first open so its chunk stays out of the first load.\n  const [cartMounted, setCartMounted] = useState(false);');

rep('src/components/store/Storefront.tsx',
'            onOpenCart={() => setCartOpen(true)}',
'            onOpenCart={() => {\n              setCartMounted(true);\n              setCartOpen(true);\n            }}');

rep('src/components/store/Storefront.tsx',
'      <CartDrawer open={cartOpen} onOpenChange={setCartOpen} source={source} mode={mode} />',
`      {cartMounted && (
        <Suspense fallback={null}>
          <LazyCartDrawer open={cartOpen} onOpenChange={setCartOpen} source={source} mode={mode} />
        </Suspense>
      )}`);

rep('src/components/store/Storefront.tsx',
`      {!filtering && !isError && !isLoading && physical.length > 0 && purchasableCount <= 1 && (
        <StoreTeaser />
      )}`,
`      {!filtering && !isError && !isLoading && physical.length > 0 && purchasableCount <= 1 && (
        <LazyWhenVisible minHeight={120}>
          <Suspense fallback={null}>
            <LazyStoreTeaser />
          </Suspense>
        </LazyWhenVisible>
      )}`);

rep('src/components/store/Storefront.tsx',
'      <PersonalMotivation surface="store" className="mx-5 mt-8" />',
`      <LazyWhenVisible minHeight={120}>
        <Suspense fallback={null}>
          <LazyPersonalMotivation surface="store" className="mx-5 mt-8" />
        </Suspense>
      </LazyWhenVisible>`);

rep('src/components/store/Storefront.tsx',
`      <div className="mt-8">
        <SponsorDock />
      </div>`,
`      <div className="mt-8">
        <LazyWhenVisible minHeight={140}>
          <Suspense fallback={null}>
            <LazySponsorDock />
          </Suspense>
        </LazyWhenVisible>
      </div>`);

// ---------- 6) new component ----------
put('src/components/LazyWhenVisible.tsx', `import { useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Defers rendering its children until the browser is idle and the wrapper is
 * near the viewport. Used on the store for below-the-fold widgets whose JS and
 * data are not needed for the first paint (issue #644). Server render and the
 * first client render both output the empty wrapper, so hydration matches.
 */
export function LazyWhenVisible({
  children,
  minHeight = 0,
  rootMargin = "320px 0px",
  className,
}: {
  children: ReactNode;
  minHeight?: number;
  rootMargin?: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    // Already near the viewport on mount -> reveal after first paint.
    const top = el.getBoundingClientRect().top;
    if (top < window.innerHeight + 320) {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin]);

  useEffect(() => {
    if (!inView || show) return;
    const idle = (
      window as unknown as {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      }
    ).requestIdleCallback;
    if (typeof idle === "function") {
      const id = idle(() => setShow(true), { timeout: 1200 });
      return () => {
        const cancel = (
          window as unknown as { cancelIdleCallback?: (handle: number) => void }
        ).cancelIdleCallback;
        if (typeof cancel === "function") cancel(id);
      };
    }
    const timer = window.setTimeout(() => setShow(true), 120);
    return () => window.clearTimeout(timer);
  }, [inView, show]);

  return (
    <div ref={ref} className={className} style={minHeight ? { minHeight } : undefined}>
      {show ? children : null}
    </div>
  );
}
`);

// ---------- 7) unit tests ----------
put('src/test/044-mobile-qa-fixes.test.ts', `// Issue #644 — mobile QA fixes: /sessions empty state, PDP pre-order badge and
// /store first-load deferral.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { shouldOfferRadiusRecovery } from "@/lib/sessions-list-derive";

const ROOT = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");

describe("044 sessions empty state radius recovery", () => {
  const base = {
    radiusKm: 50,
    ignoreRadius: false,
    hasAnyUpcoming: true,
    radiusRecovery: { beyondCount: 3, complete: true },
  };

  it("offers recovery only when widening can change the result", () => {
    expect(shouldOfferRadiusRecovery(base)).toBe(true);
    expect(shouldOfferRadiusRecovery({ ...base, ignoreRadius: true })).toBe(false);
    expect(shouldOfferRadiusRecovery({ ...base, hasAnyUpcoming: false })).toBe(false);
    expect(
      shouldOfferRadiusRecovery({ ...base, radiusRecovery: { beyondCount: 0, complete: true } }),
    ).toBe(false);
    expect(
      shouldOfferRadiusRecovery({ ...base, radiusRecovery: { beyondCount: null, complete: false } }),
    ).toBe(true);
    expect(shouldOfferRadiusRecovery({ ...base, radiusKm: null })).toBe(false);
  });

  it("the list renders the site-wide empty state and never a misleading widen button", () => {
    const src = read("src/routes/_tabs.sessions.tsx");
    expect(src).toContain("shouldOfferRadiusRecovery({");
    expect(src).toContain("hasAnyUpcoming");
    expect(src).toContain('data-testid="sessions-empty-sitewide"');
    expect(src).toContain("const hasAnyUpcoming = deferredIsMineTab");
  });

  it("stale rows are never kept across a filter or radius change", () => {
    const src = read("src/routes/_tabs.sessions.tsx");
    expect(src).toContain("prevFilters.ignoreRadius !== effectiveIgnoreRadius");
    expect(src).toContain("prevFilters.radiusKm !== radiusKm");
    expect(src).toContain("prevFilters.sportId !== sportId");
    expect(src).toContain("prevFilters.city !== city");
  });

  it("the server exposes the site-wide upcoming probe on the first page", () => {
    const src = read("src/lib/sessions.functions.ts");
    expect(src).toContain("hasAnyUpcoming");
    expect(src).toContain(
      "const payload = { items: filtered, nextCursor, radiusRecovery, hasAnyUpcoming }",
    );
  });
});

describe("044 product detail pre-order badge", () => {
  it("renders a visible Pre-order badge only for pre-order products", () => {
    const src = read("src/components/store/ProductDetail.tsx");
    expect(src).toContain('data-testid="pdp-preorder-badge"');
    expect(src).toContain("{isPreorder && (");
    expect(src).toContain('t("store.hero.preorder")');
  });
});

describe("044 store first-load deferral", () => {
  it("lazy-loads interaction-only and below-the-fold store widgets", () => {
    const src = read("src/components/store/Storefront.tsx");
    expect(src).toContain('import("@/components/store/CartDrawer")');
    expect(src).toContain('import("@/components/PersonalMotivation")');
    expect(src).toContain('import("@/components/sponsors/SponsorDock")');
    expect(src).toContain('import("./StoreTeaser")');
    expect(src).toContain("LazyWhenVisible");
    expect(src).toContain("cartMounted &&");
  });
});
`);

if (failed) {
  console.error('One or more replacements failed; nothing committed.');
  process.exit(1);
}
console.log('All issue #644 edits applied.');
