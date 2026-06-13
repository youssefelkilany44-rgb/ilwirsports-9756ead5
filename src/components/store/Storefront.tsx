// Single source of truth for the storefront — rendered live (public) and preview (admin).
// Never fork. New store features land here once and appear in both modes.
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Search, ShoppingBag, Heart } from "lucide-react";
import { SmartImage } from "@/components/SmartImage";
import { PersonalMotivation } from "@/components/PersonalMotivation";
import { SponsorDock } from "@/components/sponsors/SponsorDock";
import { track } from "@/lib/analytics";
import { useStorefrontProducts } from "./useStorefrontData";
import type { StorefrontProduct, StorefrontSource, StorefrontMode } from "./types";
import { pickImage } from "./types";

export interface StorefrontProps {
  source: StorefrontSource;
  mode: StorefrontMode;
  versionId?: string | null;
}

export function Storefront({ source, mode }: StorefrontProps) {
  const { data: products = [], isLoading, isError, error, refetch, isFetching } =
    useStorefrontProducts(source);

  // Pull-to-refresh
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
        track("store_pull_to_refresh", { source, mode, distance_px: pullPx });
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

  useEffect(() => {
    if (isLoading || isFetching) return;
    if (isError) {
      track("storefront_load_error", { source, mode, message: (error as Error)?.message ?? "unknown" });
    } else {
      track("storefront_loaded", { source, mode, count: products.length });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, isFetching, isError, products.length]);

  const hero = products[0];
  const cartHref = source === "live" ? "/cart" : "/admin/store/preview/cart";

  return (
    <div
      ref={containerRef}
      className="pb-24"
      style={{ transform: `translateY(${pullPx * 0.5}px)`, transition: pullPx === 0 ? "transform 200ms" : undefined }}
    >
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
            <Link
              to={cartHref as any}
              aria-label="Open shopping cart"
              className="relative grid h-10 w-10 place-items-center rounded-full border border-border bg-card text-mist"
            >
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
            <ProductLink source={source} slug={hero.slug}
              className="rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-primary-foreground shadow-emerald-soft"
            >
              {hero.currency?.toUpperCase() ?? "USD"} {Math.round(hero.price_cents / 100)}
            </ProductLink>
          </div>
        </section>
      )}

      <h2 className="mt-6 px-5 font-display text-lg font-bold text-pearl">Trending</h2>

      {isError ? (
        <div role="alert" data-testid="store-error" className="mx-5 mt-3 rounded-2xl border border-border bg-card p-4 text-sm text-mist">
          <p className="font-semibold text-pearl">Couldn't load the store</p>
          <p className="mt-1 text-xs">{(error as Error)?.message ?? "Please try again."}</p>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="mt-3 min-h-11 rounded-full bg-pearl px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx disabled:opacity-60"
          >
            {isFetching ? "Retrying…" : "Retry"}
          </button>
        </div>
      ) : isLoading ? (
        <div data-testid="store-loading" role="status" aria-label="Loading store products" className="mt-3 px-5">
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
        </div>
      ) : products.length === 0 ? (
        <div data-testid="store-empty" className="mx-5 mt-3 rounded-2xl border border-border bg-card p-4 text-sm text-mist">
          <p className="font-semibold text-pearl">No products yet</p>
          <p className="mt-1 text-xs">Check back soon — new drops land weekly.</p>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3 px-5">
          {products.map((p) => <StorefrontProductCard key={p.id} p={p} source={source} />)}
        </div>
      )}

      <SponsorDock />
    </div>
  );
}

function ProductLink({
  source,
  slug,
  className,
  children,
}: {
  source: StorefrontSource;
  slug: string;
  className?: string;
  children: React.ReactNode;
}) {
  if (source === "preview") {
    return (
      <Link to={"/admin/store/preview/product/$slug" as any} params={{ slug } as any} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <Link to={"/product/$slug" as any} params={{ slug } as any} className={className}>
      {children}
    </Link>
  );
}

function StorefrontProductCard({ p, source }: { p: StorefrontProduct; source: StorefrontSource }) {
  const img = pickImage(p);
  return (
    <ProductLink
      source={source}
      slug={p.slug}
      className="group relative block overflow-hidden rounded-[var(--radius-card)] border border-border bg-card shadow-depth-1 transition-[border-color,box-shadow] duration-[var(--dur-base)] hover:border-[var(--border-active-emerald)] hover:glow-emerald-sm"
    >
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-graphite">
        {img ? (
          <SmartImage
            src={img}
            alt={p.title}
            width={320}
            sizes="(max-width: 640px) 50vw, 320px"
            surface="store-grid"
            className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.06]"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-graphite to-card" />
        )}
      </div>
      <div className="flex items-end justify-between gap-2 p-3">
        <div className="min-w-0">
          <p className="truncate font-display text-[13px] font-semibold text-pearl">{p.title}</p>
          <p className="text-[11px] text-mist">
            {(p.currency || "USD").toUpperCase()} {Math.round(p.price_cents / 100)}
          </p>
        </div>
        <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-emerald text-primary-foreground glow-emerald-sm transition-transform duration-[var(--dur-base)] group-hover:scale-110">
          +
        </span>
      </div>
    </ProductLink>
  );
}
