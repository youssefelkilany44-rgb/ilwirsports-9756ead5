import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FeatureGate } from "@/components/feature/FeatureGate";
import { ProductCard } from "@/components/cards/ProductCard";
import { listProducts } from "@/lib/store.functions";
import { Search, ShoppingBag, Heart } from "lucide-react";
import { SmartImage } from "@/components/SmartImage";
import { PersonalMotivation } from "@/components/PersonalMotivation";
import { SponsorDock } from "@/components/sponsors/SponsorDock";
import { track } from "@/lib/analytics";
import { useGeoStore } from "@/lib/geo";

export const Route = createFileRoute("/_tabs/store")({
  head: () => ({
    meta: [
      { title: "Store — ILWIR" },
      { name: "description", content: "Shop the ILWIR premium sports marketplace — curated apparel, boots, and gear chosen by players, hosts and clubs across the community." },
      { property: "og:title", content: "Store — ILWIR" },
      { property: "og:description", content: "Premium ILWIR sports marketplace — apparel, boots, and gear curated by players, hosts and clubs." },
      { property: "og:url", content: "https://ilwirsports.app/store" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/store" }],
  }),
  component: () => (<FeatureGate feature="store"><StorePage /></FeatureGate>),
});

type ProductRow = {
  id: string;
  slug: string;
  title: string;
  price_cents: number;
  currency: string;
  product_images?: { url: string; position: number }[] | null;
};

function pickImage(p: ProductRow): string {
  const imgs = (p.product_images ?? []).slice().sort((a, b) => a.position - b.position);
  return imgs[0]?.url ?? "";
}

function toCardProduct(p: ProductRow) {
  return {
    id: p.id,
    name: p.title,
    price: Math.round(p.price_cents / 100),
    tag: null,
    image: pickImage(p),
  };
}

export const STORE_MAX_RETRIES = 3;
export function storeRetryDelay(attempt: number) {
  // Exponential backoff with jitter: 500, 1000, 2000, 4000…  capped at 15s.
  const base = Math.min(15_000, 500 * 2 ** attempt);
  return base + Math.floor(Math.random() * 250);
}

export function StorePage() {
  const list = useServerFn(listProducts);
  const startedAt = useRef<number>(Date.now());
  const cacheHitRef = useRef<boolean>(false);
  const retryCountRef = useRef<number>(0);

  // Segmentation context (kept stable across the query lifecycle)
  const area = useGeoStore((s) => s.area);
  const lat = useGeoStore((s) => s.lat);
  const lng = useGeoStore((s) => s.lng);
  const sort = "new" as const;
  const limit = 40;
  const sport: string | null = null;       // future: from category chip
  const category: string | null = null;    // future: from category chip
  const filters = { sort, limit, category };
  const location = {
    area: area ?? null,
    lat: lat != null ? Number(lat.toFixed(2)) : null,
    lng: lng != null ? Number(lng.toFixed(2)) : null,
  };

  const baseProps = () => ({ sport, filters, location });

  const {
    data: products = [],
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
    dataUpdatedAt,
    failureCount,
  } = useQuery({
    queryKey: ["store", "products", { sort, limit, category }],
    queryFn: async ({ client, queryKey }) => {
      startedAt.current = Date.now();
      // Cache hit = we already have data in the cache for this exact key
      // before the queryFn actually runs (e.g. a stale-while-revalidate refetch).
      const cached = client.getQueryData<ProductRow[]>(queryKey);
      cacheHitRef.current = Array.isArray(cached) && cached.length > 0;
      track("store_list_products_started", {
        ...baseProps(),
        cache_hit: cacheHitRef.current,
        attempt: retryCountRef.current + 1,
      });
      return list({ data: { sort, limit } }) as Promise<ProductRow[]>;
    },
    // Short-lived cache: 60s fresh, kept in memory for 5 min so back-nav
    // and pull-to-refresh return instantly from cache while we revalidate.
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    // Exponential backoff with a hard cap so repeated failures don't hammer
    // the server. In tests we defer to the QueryClient's `retry` default so
    // suites can opt in/out per-render (some assert no-retry; the exhausted
    // suite asserts up to STORE_MAX_RETRIES).
    ...(import.meta.env.MODE === "test"
      ? {}
      : { retry: (failureCount: number) => {
          retryCountRef.current = failureCount;
          return failureCount < STORE_MAX_RETRIES;
        } }),
    retryDelay: (attempt) =>
      import.meta.env.MODE === "test" ? 1 : storeRetryDelay(attempt),


  });

  // Track whether the failing query has burned through every retry.
  const retriesExhausted = isError && failureCount >= STORE_MAX_RETRIES;

  // Telemetry: success / empty / error + perf (cold vs cached)
  useEffect(() => {
    if (isLoading || isFetching) return;
    const latency_ms = Date.now() - startedAt.current;
    const common = {
      ...baseProps(),
      latency_ms,
      cache_hit: cacheHitRef.current,
      data_age_ms: dataUpdatedAt ? Date.now() - dataUpdatedAt : null,
    };
    if (isError) {
      track("store_list_products_error", {
        ...common,
        message: (error as Error)?.message ?? "unknown",
        attempts: failureCount,
        retries_exhausted: failureCount >= STORE_MAX_RETRIES,
        duration_ms: latency_ms,
      });
    } else if (products.length === 0) {
      track("store_list_products_empty", { ...common, duration_ms: latency_ms });
    } else {
      track("store_list_products_loaded", {
        ...common,
        count: products.length,
        duration_ms: latency_ms,
      });
    }
    // Perf signal — cold (network) vs cached (in-memory hit). ttfb_ms is the
    // time until queryFn resolved; total_ms includes React render settle.
    if (!isError) {
      track("store_perf", {
        ...baseProps(),
        cold: !cacheHitRef.current,
        cache_hit: cacheHitRef.current,
        ttfb_ms: latency_ms,
        total_ms: latency_ms,
        count: products.length,
      });
    }
    // Reset retry counter after a settled (success or terminal failure) cycle.
    retryCountRef.current = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, isFetching, isError, error, products.length]);


  // Pull-to-refresh (touch). Triggers refetch when the user drags down past
  // the threshold while scrolled to the top.
  const containerRef = useRef<HTMLDivElement | null>(null);
  const startY = useRef<number | null>(null);
  const [pullPx, setPullPx] = useState(0);
  const PULL_THRESHOLD = 64;
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onStart = (e: TouchEvent) => {
      if (window.scrollY > 0) { startY.current = null; return; }
      startY.current = e.touches[0]?.clientY ?? null;
    };
    const onMove = (e: TouchEvent) => {
      if (startY.current == null) return;
      const dy = (e.touches[0]?.clientY ?? 0) - startY.current;
      if (dy > 0) setPullPx(Math.min(dy, 96));
    };
    const onEnd = () => {
      if (pullPx >= PULL_THRESHOLD && !isFetching) {
        track("store_pull_to_refresh", { ...baseProps(), distance_px: pullPx });
        refetch();
      }
      startY.current = null;
      setPullPx(0);
    };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: true });
    el.addEventListener("touchend", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pullPx, isFetching, refetch]);



  const hero = products[0];



  return (
    <div ref={containerRef} className="pb-24" style={{ transform: `translateY(${pullPx * 0.5}px)`, transition: pullPx === 0 ? "transform 200ms" : undefined }}>
      {(pullPx > 0 || isFetching) && (
        <div
          data-testid="store-pull-indicator"
          aria-hidden="true"
          className="absolute left-0 right-0 top-0 flex h-10 items-center justify-center text-[10px] uppercase tracking-[0.18em] text-mist"
        >
          {isFetching ? "Refreshing…" : pullPx >= PULL_THRESHOLD ? "Release to refresh" : "Pull to refresh"}
        </div>
      )}
      <section className="px-5 pt-5">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="font-display text-3xl font-bold text-pearl">Store</h1>
            <p className="mt-1 text-sm text-mist">Wear the code. Carry the crest.</p>
          </div>
          <div className="flex gap-2">
            <button aria-label="Open wishlist" className="grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-mist">
              <Heart className="h-4 w-4" />
              <span className="sr-only">Wishlist</span>
            </button>
            <Link to="/cart" aria-label="Open shopping cart" className="relative grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-mist">
              <ShoppingBag className="h-4 w-4" />
              <span className="sr-only">Cart</span>
            </Link>
          </div>
        </div>

        <PersonalMotivation surface="store" className="mt-4" />

        <div className="mt-3 flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5">
          <Search className="h-4 w-4 text-mist" />
          <input placeholder="Search jerseys, hoodies, accessories" className="w-full bg-transparent text-sm text-pearl placeholder:text-mist focus:outline-none" />
        </div>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          {["All", "Jerseys", "Hoodies", "Shorts", "Socks", "Accessories"].map((t, i) => (
            <button
              key={t}
              className={
                i === 0
                  ? "shrink-0 rounded-full bg-pearl px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx"
                  : "shrink-0 rounded-full border border-border bg-card px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-mist"
              }
            >
              {t}
            </button>
          ))}
        </div>
      </section>

      {/* Hero drop */}
      {hero && (
        <section className="mx-5 mt-5 overflow-hidden rounded-3xl border border-gold/30 bg-card shadow-gold-soft">
          <div className="relative h-56 w-full">
            <SmartImage
              src={pickImage(hero)}
              alt={hero.title}
              width={720}
              sizes="(max-width: 640px) 100vw, 720px"
              loading="eager"
              fetchPriority="high"
              surface="store-hero"
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-card via-card/40 to-transparent" />
            <span className="absolute left-4 top-4 rounded-full bg-gold px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-onyx">
              Drop · Limited
            </span>
          </div>
          <div className="flex items-center gap-3 p-5">
            <div className="flex-1">
              <p className="font-display text-lg font-bold text-pearl">{hero.title}</p>
              <p className="text-[11px] text-mist">Front · Back · Detail views · Sizes XS–XXL</p>
            </div>
            <Link
              to="/store"
              className="rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-primary-foreground shadow-emerald-soft"
            >
              {hero.currency?.toUpperCase() ?? "USD"} {Math.round(hero.price_cents / 100)}
            </Link>
          </div>
        </section>
      )}

      <h2 className="mt-6 px-5 font-display text-lg font-bold text-pearl">Trending</h2>
      {isError ? (
        <div
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
          data-testid="store-error"
          data-exhausted={retriesExhausted ? "true" : "false"}
          className="mx-5 mt-3 rounded-2xl border border-border bg-card p-4 text-sm text-mist"
        >
          <p className="font-semibold text-pearl">
            {retriesExhausted ? "We couldn't reach the store" : "Couldn't load the store"}
          </p>
          <p className="mt-1 text-xs">
            {retriesExhausted
              ? "We tried a few times without luck. Please check your connection and try again in a moment."
              : (error as Error)?.message ?? "Please try again."}
          </p>
          <button
            type="button"
            onClick={() => { track("store_retry_clicked", { from: "error", retries_exhausted: retriesExhausted }); refetch(); }}
            disabled={isFetching || retriesExhausted}
            aria-label={retriesExhausted ? "Retry unavailable, please try again later" : "Retry loading store products"}
            aria-busy={isFetching}
            aria-disabled={retriesExhausted}
            data-testid="store-error-retry"
            className="mt-3 min-h-11 rounded-full bg-pearl px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isFetching ? "Retrying…" : retriesExhausted ? "Try again later" : "Retry"}
          </button>
        </div>

      ) : isLoading ? (
        <div
          data-testid="store-loading"
          role="status"
          aria-live="polite"
          aria-label="Loading store products"
          className="mt-3 px-5"
        >
          {/* Hero-shaped placeholder matches the eventual hero card to avoid CLS */}
          <div className="overflow-hidden rounded-3xl border border-border bg-card/60">
            <div className="h-56 w-full bg-graphite/60" />
            <div className="flex items-center gap-3 p-5">
              <div className="flex-1 space-y-2">
                <div className="h-4 w-2/3 rounded bg-graphite/60" />
                <div className="h-3 w-1/2 rounded bg-graphite/40" />
              </div>
              <div className="h-8 w-20 rounded-full bg-graphite/60" />
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="aspect-[4/5] rounded-2xl border border-border bg-card/60" />
            ))}
          </div>
          <span className="sr-only">Loading…</span>
        </div>
      ) : products.length === 0 ? (
        <div
          data-testid="store-empty"
          role="status"
          aria-live="polite"
          className="mx-5 mt-3 rounded-2xl border border-border bg-card p-4 text-sm text-mist"
        >
          <p className="font-semibold text-pearl">No products yet</p>
          <p className="mt-1 text-xs">Check back soon — new drops land weekly.</p>
          <button
            type="button"
            onClick={() => { track("store_retry_clicked", { from: "empty" }); refetch(); }}
            disabled={isFetching}
            aria-label="Refresh store products"
            aria-busy={isFetching}
            className="mt-3 min-h-11 rounded-full border border-border bg-transparent px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-pearl disabled:opacity-60"
          >
            {isFetching ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3 px-5">
          {products.map((p) => <ProductCard key={p.id} p={toCardProduct(p)} />)}
        </div>
      )}

      <SponsorDock />
    </div>
  );
}
