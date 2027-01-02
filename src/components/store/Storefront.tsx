import { resolveProductMedia } from "@/lib/store/product-media-resolver";
// Single source of truth for the storefront — rendered live (public) and preview (admin).
// Never fork. New store features land here once and appear in both modes.
//
// ST-1 luxury redesign: obsidian black, gold accents, emerald energy, hex texture,
// Space Grotesk display + DM Sans body. Hero is admin-configurable via
// store_homepage_sections (draft preview or explicitly released theme version);
// without a configured hero, both surfaces fall back to the newest public drop.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Search, ShoppingBag, Heart, ArrowRight, BookHeart, Crown, Zap, HandHeart, Users, Clock, Plus, Loader2, Package, PencilLine, Library } from "lucide-react";
import { useCartCount } from "@/hooks/use-cart-count";
import { SmartImage } from "@/components/SmartImage";
import { LazyWhenVisible } from "@/components/LazyWhenVisible";
import { WishlistButton } from "@/components/store/WishlistButton";
import { StoreHeaderShortcuts } from "@/components/store/StoreHeaderShortcuts";
import { track } from "@/lib/analytics";
import { useStorePresence } from "./useStorePresence";
import { trackViewItemList, trackSelectItem } from "@/lib/commerce-events";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import {
  useStorefrontHome,
  type StorefrontHomePayload,
  type StorefrontCollection,
  type StorefrontSection,
} from "./useStorefrontData";
import type { StorefrontProduct, StorefrontSource, StorefrontMode } from "./types";
import { pickImage } from "./types";
import { MemberPrice } from "@/components/membership/MemberPrice";
import { BADGE_CLASS, LOW_STOCK_THRESHOLD, topBadge, type ProductBadge } from "@/lib/store-badges";
import { isVariantPurchasable } from "@/lib/store-availability";
import { resolveQuantityBreaks } from "@/lib/store/quantity-breaks";
import { kindDisplayLabel } from "@/lib/store/merchandising-presentation";
import { categoryOf, getStorefrontFilterOptions, matchesStorefrontFilter, normalizeStorefrontFilterId, STOREFRONT_FILTER_GROUPS } from "@/lib/store-category";
import { filterEnabledBadges, useBadgeDebug, useBadgeSettings } from "@/lib/store-badge-settings";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { useFeatureFlag } from "@/lib/feature-flags";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useAddToCartFlow } from "./useAddToCartFlow";
import { ActiveOrderNudge } from "./ActiveOrderNudge";
import { sortStorefrontDisplayItems, storefrontDropItems, type StorefrontSort } from "./storefront-discovery";

// Issue #644 — /store first mobile load (~6s, 2.01 MB JS) was paying for the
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

export interface StorefrontProps {
  source: StorefrontSource;
  mode: StorefrontMode;
  versionId?: string | null;
  initialCategory?: string;
  initialQuery?: string;
  /** Safe server-rendered public products; never supplied to preview mode. */
  initialHome?: StorefrontHomePayload | null;
}

// Forged-Ascension tier palette applied to each pillar for the trust strip.
const PILLARS = [
  {
    key: "IMAN",
    icon: BookHeart,
    tint: "text-amber-300",
    ring: "ring-amber-400/30",
    bg: "bg-amber-400/10",
  },
  {
    key: "LEADERSHIP",
    icon: Crown,
    tint: "text-emerald-300",
    ring: "ring-emerald-400/30",
    bg: "bg-emerald-400/10",
  },
  {
    key: "WORKRATE",
    icon: Zap,
    tint: "text-orange-300",
    ring: "ring-orange-400/30",
    bg: "bg-orange-400/10",
  },
  {
    key: "IKHLAS",
    icon: HandHeart,
    tint: "text-sky-300",
    ring: "ring-sky-400/30",
    bg: "bg-sky-400/10",
  },
  {
    key: "RESPECT",
    icon: Users,
    tint: "text-rose-300",
    ring: "ring-rose-400/30",
    bg: "bg-rose-400/10",
  },
] as const;

export function Storefront({ source, mode, initialCategory, initialQuery, initialHome }: StorefrontProps) {
  useStorePresence(source === "live" && mode === "real");
  const { t, dir } = useI18n();
  const { user } = useAuth();
  const earlyAccessPromoEnabled = useFeatureFlag("store_early_access_promo").enabled;
  const { data, isLoading, isError, error, refetch, isFetching } = useStorefrontHome(source, initialHome);
  const contentError = data?.contentError;

  const isPreviewOrSandbox = source === "preview" || mode === "sandbox";
  // Shared count hook — reads the SAME ["cart"]/["preview-cart"] cache the Cart
  // and Checkout use, so the header badge, the floating cart, the bottom-nav
  // Store tab, and the cart page can never disagree.
  const cartCount = useCartCount(isPreviewOrSandbox ? "preview" : "live");

  // Floating cart — the top-bar cart scrolls away, so shoppers lost sight of
  // where their items land. Reveal a fixed cart button once the header is out
  // of view so the bag (and its count) is always one tap away while browsing.
  const [showFloatingCart, setShowFloatingCart] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  // Mount the lazy cart drawer only after the first open so its chunk stays out of the first load.
  const [cartMounted, setCartMounted] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onScroll = () => setShowFloatingCart(window.scrollY > 260);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const products = useMemo(() => data?.products ?? [], [data?.products]);
  // Digital XP Power-Ups get their own premium rail — split them out of the
  // physical grids so they never mix into the drop / catalog / search results.
  const isPowerUp = (p: StorefrontProduct) =>
    p.product_kind === "power_up" || !!(p.metadata as Record<string, unknown> | null)?.power_up;
  const powerUps = useMemo(() => products.filter(isPowerUp), [products]);
  const physical = useMemo(() => products.filter((p) => !isPowerUp(p)), [products]);
  // Filter chips and counts describe the physical catalog only, so a category
  // that only holds XP Power-Ups (now on /rewards) never shows a dead chip.
  const storeFilters = useMemo(() => getStorefrontFilterOptions(physical), [physical]);

  const initialUrlC =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("c") || "all"
      : "all";
  const initialUrlQ =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("q") || ""
      : "";

  const [activeCat, setActiveCat] = useState(normalizeStorefrontFilterId(initialCategory || initialUrlC));
  const [rawQuery, setRawQuery] = useState(initialQuery || initialUrlQ);
  const [debouncedQuery, setDebouncedQuery] = useState(rawQuery);
  const [sortOrder, setSortOrder] = useState<StorefrontSort>("featured");

  // 250 ms debounced search on title
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(rawQuery);
    }, 250);
    return () => clearTimeout(timer);
  }, [rawQuery]);

  // Back button popstate listener
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPop = () => {
      const sp = new URLSearchParams(window.location.search);
      const c = sp.get("c") || "all";
      const q = sp.get("q") || "";
      setActiveCat(normalizeStorefrontFilterId(c));
      setRawQuery(q);
      setDebouncedQuery(q);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Catalog updates (and the first live fetch) may remove an old category.
  // Keep the URL, the selected chip and the visible result set in agreement.
  useEffect(() => {
    if (isLoading || isError || activeCat === "all") return;
    if (!storeFilters.some((filter) => filter.id === activeCat)) setActiveCat("all");
  }, [isLoading, isError, activeCat, storeFilters]);

  // Sync active filters to URL search params (?c=&q=)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const currC = url.searchParams.get("c") || "all";
    const currQ = url.searchParams.get("q") || "";
    let changed = false;
    if (activeCat !== currC) {
      if (activeCat === "all") url.searchParams.delete("c");
      else url.searchParams.set("c", activeCat);
      changed = true;
    }
    const cleanQ = debouncedQuery.trim();
    if (cleanQ !== currQ) {
      if (!cleanQ) url.searchParams.delete("q");
      else url.searchParams.set("q", cleanQ);
      changed = true;
    }
    if (changed) {
      window.history.pushState({}, "", url.pathname + url.search);
    }
  }, [activeCat, debouncedQuery]);

  const filtering = activeCat !== "all" || debouncedQuery.trim().length > 0 || sortOrder !== "featured";
  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    // Keep Agent 2 discovery/sorting and Agent 3's canonical taxonomy.
    // XP Power-Ups live on /rewards now; the storefront grid stays physical-only.
    const sourceList = physical;
    return sortStorefrontDisplayItems(sourceList.filter((p) => {
      const catOk = matchesStorefrontFilter(p, normalizeStorefrontFilterId(activeCat));
      const qOk =
        !q ||
        p.title.toLowerCase().includes(q) ||
        String(p.description ?? "").toLowerCase().includes(q);
      return catOk && qOk;
    }), sortOrder);
  }, [products, physical, activeCat, debouncedQuery, sortOrder]);
  const collections = useMemo(() => data?.collections ?? [], [data?.collections]);
  const sections = useMemo(() => data?.sections ?? [], [data?.sections]);
  // How many products the visitor can actually buy right now (same preorder/
  // stock rule the cards use). Drives the "locker fills as drops publish"
  // teaser so a near-empty live store never reads as broken.
  const purchasableCount = useMemo(
    () =>
      physical.filter((p) =>
        (p.product_variants ?? []).some((v) => isVariantPurchasable(v, { preorder: p.preorder })),
      ).length,
    [physical],
  );

  const { reduced } = useMotionPreference();

  // Pull-to-refresh
  const containerRef = useRef<HTMLDivElement | null>(null);
  const startY = useRef<number | null>(null);
  const [pullPx, setPullPx] = useState(0);
  const PULL_THRESHOLD = 64;
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onStart = (e: TouchEvent) => {
      if (window.scrollY > 0) {
        startY.current = null;
        return;
      }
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
    if (isError || contentError) {
      track("storefront_load_error", {
        source,
        mode,
        ...(contentError
          ? { code: contentError.code, stage: contentError.stage }
          : { message: (error as Error)?.message ?? "unknown" }),
      });
    } else {
      track("storefront_loaded", { source, mode, count: products.length });
      // Commerce funnel — directional store_view (once per mount).
      track("store_view", { source, mode });
      // Canonical GA4 list view: real item IDs, real prices, real currency.
      trackViewItemList(
        products.slice(0, 30).map((p) => ({
          item_id: p.id,
          item_name: p.title,
          price: (p.price_cents ?? 0) / 100,
          currency: p.currency ?? "MYR",
        })),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, isFetching, isError, contentError, products.length]);

  const themeSections = useMemo(
    () =>
      sections
        .filter((s) => ["hero", "hero_banner", "countdown", "rich_text"].includes(s.kind ?? ""))
        .slice()
        .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)),
    [sections],
  );
  const sectionProducts = useMemo(
    () => [...(data?.sectionProducts ?? []), ...products],
    [data?.sectionProducts, products],
  );
  const releasedHeroProduct = (s: StorefrontSection) => {
    const featuredId = s.featured_product_id?.toLowerCase();
    return featuredId
      ? sectionProducts.find((p) => p.id.toLowerCase() === featuredId && !isPowerUp(p))
      : undefined;
  };
  const canRenderReleasedHero = (section: StorefrontSection) =>
    (!contentError ||
      (!section.featured_product_id && !section.cta_href?.startsWith("/product/"))) &&
    (!section.featured_product_id || !!releasedHeroProduct(section));
  const hasAuthoredHero = themeSections.some(
    (s) => (s.kind === "hero" || s.kind === "hero_banner") && canRenderReleasedHero(s),
  );

  const eligibleHeroProducts = physical.filter(
    (p) => p.product_kind === "physical" || p.product_kind == null,
  );
  const jerseys = eligibleHeroProducts.filter((p) => categoryOf(p) === "jersey");
  const heroCandidates = jerseys.length > 0 ? jerseys : eligibleHeroProducts;
  const heroProduct =
    heroCandidates.find((p) => p.slug === "ilwir-obsidian-energy") ?? heroCandidates[0];

  // The fallback hero features one product in a full banner; repeating that
  // same product as the first tile directly below read as a duplicate card in
  // the 24 Dec mobile QA (7 tiles for 6 products). Keep the rail distinct from
  // the hero; an authored hero picks its own product, so only the fallback
  // hero product is skipped.
  const fallbackHeroId = !hasAuthoredHero && heroProduct ? heroProduct.id : null;
  const dropProducts = storefrontDropItems(physical, fallbackHeroId);
  const cartHref = source === "live" ? "/cart" : "/admin/store/preview/cart";

  return (
    <div
      ref={containerRef}
      className="ilwir-store-light relative pb-24 bg-transparent text-foreground"
      dir={dir}
      style={{
        // Only apply the transform WHILE pulling. A persistent transform (even
        // translateY(0)) makes this div a containing block for position:fixed,
        // which sank the floating cart down into the page (next to the sponsor
        // dock) instead of floating above the bottom nav. No transform when idle
        // → the fixed FAB anchors to the viewport as intended.
        transform: pullPx ? `translateY(${pullPx * 0.5}px)` : undefined,
        transition: pullPx === 0 ? "transform 200ms" : undefined,
      }}
    >
      <HexBackdrop />

      {(pullPx > 0 || isFetching) && (
        <div
          data-testid="store-pull-indicator"
          aria-hidden="true"
          className="absolute left-0 right-0 top-0 z-20 flex h-10 items-center justify-center text-[10px] uppercase tracking-[0.18em] text-mist"
        >
          {isFetching
            ? t("store.refreshing")
            : pullPx >= PULL_THRESHOLD
              ? t("store.releaseToRefresh")
              : t("store.pullToRefresh")}
        </div>
      )}

      {/* Top bar */}
      <section className="relative z-10 px-5 pt-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.32em] text-gold/80">
              {t("store.eyebrow")}
            </p>
            <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-pearl">
              {t("store.title")}
            </h1>
            <p className="mt-1 text-sm text-mist">{t("store.tagline")}</p>
          </div>
          <StoreHeaderShortcuts
            userSignedIn={Boolean(user)}
            cartCount={cartCount}
            cartOpen={cartOpen}
            onOpenCart={() => {
              setCartMounted(true);
              setCartOpen(true);
            }}
            preview={isPreviewOrSandbox}
            enableMerchantLookup
            showFlyTarget={!showFloatingCart}
          />
        </div>

        <ActiveOrderNudge />

        <div className="mt-3 flex min-h-[48px] items-center gap-2 rounded-full border border-border bg-card/70 px-4 py-1 backdrop-blur-md">
          <Search className="h-4 w-4 shrink-0 text-mist" />
          <input
            value={rawQuery}
            onChange={(e) => setRawQuery(e.target.value)}
            placeholder={t("store.search")}
            aria-label={t("store.search")}
            type="search"
            className="min-h-[44px] w-full bg-transparent text-sm text-pearl placeholder:text-mist focus:outline-none"
          />
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p role="status" className="text-xs text-mist">
            {isLoading ? "Loading products…" : isError
              ? "Catalog temporarily unavailable"
              : `${filtering ? filtered.length : physical.length} product${(filtering ? filtered.length : physical.length) === 1 ? "" : "s"}${filtering ? " match your selection" : " in the catalog"}`}
          </p>
          <label className="flex min-h-11 items-center gap-2 text-xs font-medium text-mist">
            Sort by
            <select
              value={sortOrder}
              onChange={(event) => setSortOrder(event.target.value as StorefrontSort)}
              className="min-h-11 max-w-[220px] rounded-lg border border-border bg-card px-3 text-xs text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
            >
              <option value="featured">Featured</option>
              <option value="price_asc">Listed price: low to high</option>
              <option value="price_desc">Listed price: high to low</option>
              <option value="title_asc">Product name: A to Z</option>
            </select>
          </label>
        </div>

        <div className="mt-4 flex items-center gap-3 overflow-x-auto pb-2 snap-x scroll-smooth">
          {STOREFRONT_FILTER_GROUPS.map(({ id: group, labelKey: groupLabel }) => {
            const entries = storeFilters.filter((filter) => filter.group === group);
            if (!entries.length) return null;
            return (
              <div key={group} role="group" aria-label={t(groupLabel)}
                className="flex shrink-0 items-center gap-2">
                {group !== "all" && (
                  <span className="shrink-0 text-[10px] font-bold text-mist/80" aria-hidden="true">
                    {t(groupLabel)}
                  </span>
                )}
                {entries.map(({ id, labelKey, count }) => {
                  const active = activeCat === id;
                  return (
                    <button key={id} type="button" onClick={() => setActiveCat(id)}
                      aria-pressed={active} aria-label={`${t(labelKey)} (${count})`}
                      className={
                        active
                          ? "inline-flex min-h-[44px] shrink-0 items-center rounded-full bg-gradient-gold px-4 py-2 text-[11px] font-bold text-onyx glow-gold-sm snap-start"
                          : "inline-flex min-h-[44px] shrink-0 items-center rounded-full border border-border bg-card/60 px-4 py-2 text-[11px] font-semibold text-mist backdrop-blur-md transition hover:text-pearl snap-start"
                      }>
                      <span className="whitespace-normal text-center">{t(labelKey)}</span>
                      <span aria-hidden="true" className="ms-1.5 tabular-nums opacity-75">{count}</span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </section>

      {cartMounted && (
        <Suspense fallback={null}>
          <LazyCartDrawer open={cartOpen} onOpenChange={setCartOpen} source={source} mode={mode} />
        </Suspense>
      )}

      {!isLoading && !isError && contentError && (
        <section
          role="alert"
          aria-busy={isFetching}
          data-testid="store-homepage-error"
          className="mx-5 mt-6 rounded-2xl border border-border bg-card p-4 text-sm text-mist"
        >
          <h2 className="font-semibold text-pearl">
            Some store content is temporarily unavailable
          </h2>
          <p className="mt-1 text-xs">
            You can still browse the catalog. Try again to load the featured content.
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="mt-3 min-h-11 rounded-full bg-gradient-gold px-4 py-2 text-xs font-bold text-onyx disabled:opacity-60"
          >
            {isFetching ? "Retrying featured content" : "Retry featured content"}
          </button>
        </section>
      )}

      {/* Search/filter results start at the top rather than below a full hero. */}
      {!filtering && !isLoading && !isError && !contentError && !hasAuthoredHero && (
        <Reveal reduced={reduced}>
          <HeroBanner section={null} fallback={heroProduct} source={source} reduced={reduced} />
        </Reveal>
      )}
      {!filtering &&
        themeSections.map((section) => (
          <Reveal key={section.id} reduced={reduced}>
            {section.kind === "hero" || section.kind === "hero_banner" ? (
              !canRenderReleasedHero(section) ? null : (
                <HeroBanner
                  section={section}
                  fallback={releasedHeroProduct(section)}
                  source={source}
                  reduced={reduced}
                  linkedProduct={sectionProducts.find(
                    (product) => section.cta_href === "/product/" + product.slug,
                  )}
                />
              )
            ) : section.kind === "countdown" ? (
              <CountdownSection s={section} />
            ) : section.body ? (
              <section className="mx-5 mt-6 min-w-0 rounded-2xl border border-gold/20 bg-card p-5">
                {section.headline && (
                  <h2 className="font-display text-xl font-bold text-pearl break-words">
                    {section.headline}
                  </h2>
                )}
                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-mist">
                  {section.body}
                </p>
              </section>
            ) : null}
          </Reveal>
        ))}

      {/* THE DROP — featured products rail (or Results header when filtering) */}
      <SectionHeader
        eyebrow={filtering ? t(storeFilters.find((filter) => filter.id === activeCat)?.labelKey ?? "store.category.all") : t("store.dropEyebrow")}
        title={filtering ? t("store.results", { count: filtered.length }) : t("store.dropTitle")}
        hint={filtering ? undefined : t("store.dropHint")}
      />

      {isLoading ? (
        <StorefrontSkeleton />
      ) : isError ? (
        <div
          role="alert"
          data-testid="store-error"
          className="mx-5 mt-3 rounded-2xl border border-border bg-card p-4 text-sm text-mist"
        >
          <p className="font-semibold text-pearl">{t("store.loadError")}</p>
          <p className="mt-1 text-xs">{(error as Error)?.message ?? t("store.loadErrorBody")}</p>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="mt-3 min-h-11 rounded-full bg-gradient-gold px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx disabled:opacity-60"
          >
            {isFetching ? t("common.retrying") : t("common.retry")}
          </button>
        </div>
      ) : physical.length === 0 ? (
        <div
          data-testid="store-empty"
          className="mx-5 mt-3 rounded-2xl border border-border bg-card p-4 text-sm text-mist"
        >
          <p className="font-semibold text-pearl">{t("store.emptyTitle")}</p>
          <p className="mt-1 text-xs">{t("store.emptyBody")}</p>
        </div>
      ) : filtering ? (
        filtered.length === 0 ? (
          <div className="mx-5 mt-3 rounded-2xl border border-border bg-card p-6 text-center text-sm text-mist">
            <p className="font-semibold text-pearl">{t("store.filter.noResults")}</p>
            <p className="mt-1 text-xs">{t("store.filter.adjust")}</p>
            <button
              type="button"
              onClick={() => {
                setActiveCat("all");
                setRawQuery("");
                setDebouncedQuery("");
                setSortOrder("featured");
              }}
              className="mt-4 min-h-[44px] rounded-full bg-gradient-gold px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx shadow-[var(--glow-emerald-sm)]"
            >
              {t("store.filter.clear")}
            </button>
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-3 gap-3 px-5">
            {filtered.map((p, i) => (
              <Reveal key={p.id} reduced={reduced} delay={i * 0.03}>
                <StorefrontProductCard p={p} source={source} mode={mode} searchResult={!!debouncedQuery.trim()} />
              </Reveal>
            ))}
          </div>
        )
      ) : dropProducts.length === 0 ? null : (
        <div className="mt-3 grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 px-5">
          {dropProducts.map((p, i) => (
            <Reveal key={p.id} reduced={reduced} delay={i * 0.04}>
              <StorefrontProductCard p={p} source={source} mode={mode} searchResult={!!debouncedQuery.trim()} />
            </Reveal>
          ))}
        </div>
      )}

      {/* XP POWER-UPS — moved to the Rewards area; the store keeps one pointer */}
      {!filtering && powerUps.length > 0 && (
        <Reveal reduced={reduced}>
          <Link
            to="/rewards"
            className="mx-5 mt-8 flex items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-gradient-to-r from-amber-500/10 via-card to-card px-4 py-3.5"
          >
            <span className="inline-flex items-center gap-2 text-sm font-semibold text-amber-100">
              <Zap className="h-4 w-4 text-amber-300" /> XP Power-Ups are in Rewards
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-[0.18em] text-gold">
              Open <ArrowRight className="h-3.5 w-3.5" />
            </span>
          </Link>
        </Reveal>
      )}

      {!filtering && !isError && !isLoading && physical.length > 0 && purchasableCount <= 1 && (
        <LazyWhenVisible minHeight={120}>
          <Suspense fallback={null}>
            <LazyStoreTeaser />
          </Suspense>
        </LazyWhenVisible>
      )}

      {/* COLLECTIONS GRID */}
      {!filtering && collections.length > 0 && (
        <>
          <SectionHeader eyebrow={t("store.curated")} title={t("store.collections")} />
          <div className="mt-3 grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 px-5">
            {collections.slice(0, 6).map((c, i) => (
              <Reveal key={c.id} reduced={reduced} delay={i * 0.04}>
                <CollectionTile c={c} />
              </Reveal>
            ))}
          </div>
        </>
      )}

      {/* PILLAR TRUST STRIP */}
      <Reveal reduced={reduced}>
        <PillarStrip />
      </Reveal>

      {/* STORY BLOCK */}
      <Reveal reduced={reduced}>
        <StoryBlock />
      </Reveal>

      {/* Only advertise early access when admin deliberately enables it. */}
      {earlyAccessPromoEnabled && (
        <Reveal reduced={reduced}>
          <MembersStrip cartHref={cartHref} />
        </Reveal>
      )}

      {/* REWARD-UNLOCK LADDER — real products flagged with unlock_level */}
      {/* REMAINING GRID — full catalog after the drop */}
      {!filtering && physical.length > 6 && (
        <>
          <SectionHeader eyebrow={t("store.atelier")} title={t("store.allPieces")} />
          <div className="mt-3 grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 px-5 lg:grid-cols-3">
            {physical.slice(6).map((p, i) => (
              <Reveal key={p.id} reduced={reduced} delay={i * 0.03}>
                <StorefrontProductCard p={p} source={source} mode={mode} searchResult={!!debouncedQuery.trim()} />
              </Reveal>
            ))}
          </div>
        </>
      )}

      {/* Rewards / motivation card sits BELOW the products, never above them. */}
      <LazyWhenVisible minHeight={120}>
        <Suspense fallback={null}>
          <LazyPersonalMotivation surface="store" className="mx-5 mt-8" />
        </Suspense>
      </LazyWhenVisible>

      <div className="mt-8">
        <LazyWhenVisible minHeight={140}>
          <Suspense fallback={null}>
            <LazySponsorDock />
          </Suspense>
        </LazyWhenVisible>
      </div>

      {/* Floating cart — appears on scroll so the bag is always reachable while
          browsing. Also a fly-to-cart landing target when the header is off-screen. */}
      {showFloatingCart && (
        <Link
          to={cartHref}
          data-cart-fly-target=""
          aria-label={cartCount > 0 ? t("store.cartCount", { count: cartCount }) : "Open cart"}
          className="fixed right-4 z-40 grid h-14 w-14 place-items-center rounded-full border border-gold/40 bg-gradient-gold text-onyx shadow-[0_10px_30px_rgba(212,175,55,0.4)] transition hover:scale-105 active:scale-95 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in"
          style={{ bottom: "calc(var(--bottom-nav-h, 4rem) + 1rem)" }}
        >
          <ShoppingBag className="h-6 w-6" />
          {cartCount > 0 && (
            <span
              className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-onyx px-1 font-mono text-[10px] font-bold tabular-nums text-gold ring-2 ring-gold/60"
              aria-hidden="true"
            >
              {cartCount}
            </span>
          )}
        </Link>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Sub-components                                                              */
/* -------------------------------------------------------------------------- */

function HexBackdrop() {
  // GPU-friendly: transform/opacity only; no animation; respects reduced-motion by default.
  return (
    <div
      aria-hidden="true"
      data-store-hex=""
      className="pointer-events-none absolute inset-0 z-0 opacity-[0.06]"
      style={{
        backgroundImage:
          "radial-gradient(circle at 25% 10%, oklch(0.78 0.12 82 / 0.55) 0, transparent 45%), radial-gradient(circle at 80% 60%, oklch(0.58 0.18 152 / 0.35) 0, transparent 45%), repeating-linear-gradient(60deg, oklch(1 0 0 / 0.05) 0 1px, transparent 1px 22px), repeating-linear-gradient(-60deg, oklch(1 0 0 / 0.05) 0 1px, transparent 1px 22px)",
      }}
    />
  );
}

function Reveal({
  children,
  delay = 0,
  reduced,
}: {
  children: React.ReactNode;
  delay?: number;
  reduced: boolean;
}) {
  // Keep the host node and initial styles identical on the server and the
  // first client render. The browser can know reduced motion before hydration.
  // Zero-duration animation reveals that content immediately without a stagger
  // or waiting for a viewport observer, while preserving every child node.
  return (
    <motion.div
      data-ilwir-store-reveal=""
      initial={{ opacity: 0, y: 14 }}
      animate={reduced ? { opacity: 1, y: 0 } : undefined}
      whileInView={reduced ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={
        reduced ? { duration: 0, delay: 0 } : { duration: 0.5, delay, ease: [0.22, 1, 0.36, 1] }
      }
    >
      {children}
    </motion.div>
  );
}

function SectionHeader({
  eyebrow,
  title,
  hint,
}: {
  eyebrow: string;
  title: string;
  hint?: string;
}) {
  return (
    <div className="mt-8 flex items-end justify-between px-5">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold/80">{eyebrow}</p>
        <h2 className="mt-1 font-display text-xl font-bold text-pearl">{title}</h2>
      </div>
      {hint && <p className="pb-1 text-[10px] uppercase tracking-[0.22em] text-mist">{hint}</p>}
    </div>
  );
}

/** Storage render failures must not strand a correctly uploaded master. */
function restoreOriginalArtwork(img: HTMLImageElement, original: string) {
  if (!original || img.getAttribute("src") === original && !img.srcset) return;
  img.removeAttribute("srcset");
  img.src = original;
}

function HeroBanner({
  section,
  fallback,
  source,
  linkedProduct,
}: {
  section: StorefrontSection | null;
  fallback: StorefrontProduct | undefined;
  source: StorefrontSource;
  reduced: boolean;
  linkedProduct?: StorefrontProduct;
}) {
  const { t } = useI18n();
  const image =
    section?.image_url || section?.mobile_image_url || (fallback ? pickImage(fallback) : "");
  const heroIsDigital = fallback?.product_kind === "digital_download";
  const headline = section?.headline || fallback?.title || t("store.hero.newDrop");
  const sub =
    section?.sub ?? (fallback ? "Explore the product details and available options." : "");
  const ctaLabel = section?.cta_label || t("store.hero.shopDrop");
  // An authored destination takes precedence; an unavailable product link must
  // never silently become a link to a different featured product.
  const ctaSlug = section?.cta_href ? linkedProduct?.slug : fallback?.slug;
  const authoredHref =
    section?.cta_href && !section.cta_href.startsWith("/product/") ? section.cta_href : null;

  if (!image && !fallback && !section?.headline) return null;

  return (
    <section className="relative mx-5 mt-6 overflow-hidden rounded-[28px] border border-gold/25 bg-onyx shadow-gold-soft sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
      <div className="relative min-w-0 w-full overflow-hidden bg-onyx">
        {image ? (
          <picture className="block w-full">
            {section?.mobile_image_url && (
              <source media="(max-width: 639px)" srcSet={section.mobile_image_url} />
            )}
            <SmartImage
              src={image}
              alt={headline}
              width={1080}
              height={heroIsDigital ? 1350 : 1080}
              resizeMode="contain"
              quality={86}
              sizes="(min-width: 640px) 50vw, 100vw"
              loading="eager"
              fetchPriority="high"
              surface="store-hero"
              className="block h-auto max-h-[560px] w-full object-contain"
              style={{ backgroundColor: "transparent" }}
              onError={(e) => restoreOriginalArtwork(e.currentTarget, image)}
            />
          </picture>
        ) : (
          <div className="aspect-square w-full bg-gradient-to-br from-onyx to-card" />
        )}
      </div>
      <div
        className={`relative min-w-0 p-5 sm:p-6 break-words ${section?.alignment === "center" ? "text-center" : section?.alignment === "right" ? "text-right" : "text-left"}`}
      >
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-gradient-gold px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-onyx glow-gold-sm">
            <DiamondIcon className="h-3 w-3" /> {t("store.hero.featuredDrop")}
          </span>
          <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-glow">
            {fallback?.preorder ? t("store.hero.preorder") : "ILWIR SPORTS"}
          </span>
        </div>

        <h2 className="font-display text-3xl font-bold leading-tight text-pearl drop-shadow-[0_2px_12px_rgba(0,0,0,0.6)] sm:text-4xl">
          {headline}
        </h2>
        <p
          className={`mt-2 max-w-md text-sm text-mist ${section?.alignment === "center" ? "mx-auto" : section?.alignment === "right" ? "ml-auto" : ""}`}
        >
          {sub}
        </p>
        <div
          className={`mt-4 flex flex-wrap items-center gap-3 ${section?.alignment === "center" ? "justify-center" : section?.alignment === "right" ? "justify-end" : ""}`}
        >
          {ctaSlug ? (
            <ProductLink
              source={source}
              slug={ctaSlug}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-gradient-gold px-5 py-2.5 text-[12px] font-bold uppercase tracking-[0.2em] text-onyx glow-gold-md"
            >
              {ctaLabel} <ArrowRight className="h-3.5 w-3.5" />
            </ProductLink>
          ) : authoredHref && section?.cta_label ? (
            <a
              href={authoredHref}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-gradient-gold px-5 py-2.5 text-xs font-bold text-onyx"
            >
              {ctaLabel} <ArrowRight className="h-3.5 w-3.5" />
            </a>
          ) : null}
          {fallback && (
            <div className="rounded-xl border border-border bg-card/60 px-4 py-2">
              <MemberPrice
                priceCents={fallback.price_cents}
                currency={fallback.currency ?? "MYR"}
                compact
                freeLabel={fallback.billing_model === "free" ? t("store.price.free") : undefined}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function PillarStrip() {
  const { t } = useI18n();
  return (
    <section className="mx-5 mt-10 overflow-hidden rounded-2xl border border-gold/20 bg-gradient-to-b from-card/90 to-onyx/90 p-3 shadow-[0_18px_45px_-32px_rgba(212,175,55,0.75)] backdrop-blur-md">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {PILLARS.map((p) => {
          const Icon = p.icon;
          return (
            <div
              key={p.key}
              className={`flex min-w-0 flex-col items-center justify-center gap-2 rounded-xl border border-white/5 bg-black/20 px-2 py-3 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${p.key === "RESPECT" ? "col-span-2 sm:col-span-1" : ""}`}
            >
              <span
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${p.bg} ${p.tint} ring-1 ${p.ring} shadow-[0_8px_20px_-10px_currentColor]`}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              <p
                className={`max-w-full break-words font-display text-[9px] font-bold uppercase tracking-[0.12em] ${p.tint} sm:text-[10px]`}
              >
                {t(`store.pdp.pillar.${p.key.toLowerCase()}`)}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/**
 * CountdownSection — CH2: renders a real, admin-authored countdown drop.
 * Reads payload.ends_at (or ends_at) from the section; renders nothing when
 * the timestamp is missing or already elapsed. No fake urgency.
 */
function normalizeIsoTz(iso: string): string {
  // Bare timestamps (no Z / offset) are treated as UTC so the countdown ticks
  // the same everywhere regardless of the viewer's local timezone.
  return /[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`;
}
function CountdownSection({ s }: { s: StorefrontSection }) {
  const { t } = useI18n();
  const endsAt = s.ends_at ?? null;
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (!endsAt) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(t);
  }, [endsAt]);
  const end = endsAt ? Date.parse(normalizeIsoTz(endsAt)) : NaN;
  const diff = now !== null && Number.isFinite(end) ? end - now : 0;
  // Memoize segments + aria label on `diff` so re-renders (and screen-reader
  // announcements) only fire once per whole-second bucket — never more than
  // one aria-live update per second.
  const totalSec = Math.max(0, Math.floor(diff / 1000));
  const parts = {
    days: Math.floor(totalSec / 86400),
    hours: Math.floor((totalSec % 86400) / 3600),
    mins: Math.floor((totalSec % 3600) / 60),
    secs: totalSec % 60,
  };
  if (!endsAt || diff <= 0) return null;
  const { days, hours, mins, secs } = parts;
  const ariaLabel = t("store.hero.countdownAria", { days, hours, minutes: mins });
  const headline = s.headline || t("store.hero.limitedDropClosesSoon");
  // T081: no numbered-pieces fallback — that claim needs per-drop metadata.
  const sub = s.sub ?? null;
  return (
    <section className="mx-5 mt-6 overflow-hidden rounded-2xl border border-amber-400/30 bg-gradient-to-r from-onyx via-card to-onyx p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.28em] text-amber-300">
            <Clock className="h-3 w-3" /> {t("store.hero.closesIn")}
          </p>
          <p className="mt-1 font-display text-base font-bold text-pearl">{headline}</p>
          {sub && <p className="mt-0.5 text-xs text-mist">{sub}</p>}
        </div>
        <div
          className="flex items-center gap-2 font-mono"
          role="timer"
          aria-live="polite"
          aria-atomic="true"
          aria-label={ariaLabel}
        >
          {[
            { l: "d", v: days },
            { l: "h", v: hours },
            { l: "m", v: mins },
            { l: "s", v: secs },
          ].map((seg) => (
            <div
              key={seg.l}
              aria-hidden="true"
              className="min-w-[48px] rounded-xl border border-amber-400/30 bg-onyx/70 px-2.5 py-2 text-center"
            >
              <div className="text-lg font-black text-amber-200 tabular-nums">
                {String(seg.v).padStart(2, "0")}
              </div>
              <div className="text-[9px] uppercase tracking-[0.22em] text-mist">{seg.l}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function StoryBlock() {
  const { t } = useI18n();
  return (
    <section className="relative mx-5 mt-10 overflow-hidden rounded-[28px] border border-border bg-gradient-to-br from-card to-onyx p-8 text-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.08]"
        style={{
          backgroundImage:
            "repeating-linear-gradient(45deg, oklch(0.78 0.12 82 / 0.6) 0 1px, transparent 1px 18px), repeating-linear-gradient(-45deg, oklch(0.78 0.12 82 / 0.6) 0 1px, transparent 1px 18px)",
        }}
      />
      <p className="relative text-[10px] font-bold uppercase tracking-[0.32em] text-gold/80">
        {t("store.ourCode")}
      </p>
      <h3 className="relative mt-3 font-display text-2xl font-bold leading-tight text-pearl sm:text-3xl">
        {t("store.builtOnIman")}
        <br />
        {t("store.drivenByPurpose")}
      </h3>
      <p className="relative mx-auto mt-3 max-w-md text-sm text-mist">{t("store.story")}</p>
    </section>
  );
}

function MembersStrip({ cartHref }: { cartHref: "/cart" | "/admin/store/preview/cart" }) {
  const { t } = useI18n();
  return (
    <section className="mx-5 mt-10 overflow-hidden rounded-2xl border border-emerald-core/30 bg-gradient-to-r from-emerald-deep/30 via-card to-card p-5">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
            {t("store.memberEyebrow")}
          </p>
          <p className="mt-1 font-display text-base font-bold text-pearl">
            {t("store.memberTitle")}
          </p>
          <p className="mt-1 text-xs text-mist">{t("store.memberBody")}</p>
        </div>
        <Link
          to={cartHref}
          className="hidden shrink-0 rounded-full border border-border bg-card/60 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-pearl backdrop-blur-md sm:inline-flex sm:min-h-[44px] sm:items-center"
        >
          {t("store.locker")}
        </Link>
      </div>
    </section>
  );
}

function CollectionTile({ c }: { c: StorefrontCollection }) {
  const { t } = useI18n();
  return (
    <div className="group relative block aspect-[4/5] overflow-hidden rounded-2xl border border-border bg-card transition hover:border-gold/40">
      {c.image_url ? (
        <SmartImage
          src={c.image_url}
          alt={c.title ?? t("store.collection")}
          width={320}
          sizes="(max-width: 640px) 50vw, 320px"
          surface="store-grid"
          className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.05]"
        />
      ) : (
        <div className="h-full w-full bg-gradient-to-br from-graphite to-card" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-onyx via-onyx/30 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 p-3">
        <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-gold/90">
          {t("store.collection")}
        </p>
        <p className="mt-0.5 font-display text-sm font-bold text-pearl">
          {c.title ?? t("store.untitled")}
        </p>
      </div>
    </div>
  );
}

function StorefrontSkeleton() {
  const { t } = useI18n();
  return (
    <div
      data-testid="store-loading"
      role="status"
      aria-busy="true"
      aria-label={t("store.loadingProducts")}
      className="mt-3 px-5 motion-reduce:animate-none"
    >
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="aspect-[4/5] animate-pulse rounded-2xl border border-border bg-card/60 motion-reduce:animate-none"
          />
        ))}
      </div>
    </div>
  );
}

function ProductLink({
  source,
  slug,
  className,
  onNavigate,
  children,
}: {
  source: StorefrontSource;
  slug: string;
  className?: string;
  onNavigate?: () => void;
  children: React.ReactNode;
}) {
  if (source === "preview") {
    return (
      <Link
        to="/admin/store/preview/product/$slug"
        params={{ slug }}
        className={className}
        onClick={onNavigate}
      >
        {children}
      </Link>
    );
  }
  return (
    <Link to="/product/$slug" params={{ slug }} className={className} onClick={onNavigate}>
      {children}
    </Link>
  );
}

export function StorefrontProductCard({
  searchResult = false,
  p,
  source,
  mode,
}: {
  searchResult?: boolean;
  p: StorefrontProduct;
  source: StorefrontSource;
  mode: StorefrontMode;
}) {
  const { t } = useI18n();
  const sortedImages = (p.product_images ?? []).slice().sort((a, b) => a.position - b.position);
  const firstImg = sortedImages[0]?.url ?? "";
  // The grid card uses the uncropped full image first; legacy square thumbnails are a fallback.
  // Previous approach: prefer the 512x512 WebP thumbnail
  // (importer pipeline) when present — smaller bytes, same crop — and fall back to
  // the full hero image. Only the card's own thumbnail switches; the hero
  // (`firstImg`) still drives the cart-fly animation and the video poster below.
  const media = resolveProductMedia(p);
  const cardThumb = (searchResult ? media.searchOverride : null) ?? (firstImg || p.thumb_url);
  const img = firstImg;
  const meta = p.metadata ?? {};
  // FR-A01 — a small, honest kind label. `StorefrontProduct` narrows
  // `product_kind` to the two legacy kinds, so the widened catalogue value is
  // read off the row directly. Never a badge and never a price.
  const cardKind = (p as { product_kind?: string | null }).product_kind ?? null;
  const kindKey = cardKind === "digital_download" ? "store.pdp.kind.digitalDownload" : cardKind === "external_link" ? "store.pdp.kind.externalLink" : cardKind === "power_up" ? "store.pdp.kind.powerUp" : cardKind === "physical" ? "store.pdp.kind.physical" : null;
  const kindLabel = kindKey ? t(kindKey) : kindDisplayLabel(cardKind);
  const nonParcelDirect = cardKind === "digital_download" || cardKind === "external_link";
  const needsProductPage = nonParcelDirect || p.customer_input_schema != null;
  const cardActionLabel = cardKind === "external_link" ? t("store.card.viewOffer") : cardKind === "digital_download" ? (p.billing_model === "free" && p.price_cents === 0 ? t("store.card.getItFree") : t("store.card.viewDetails")) : p.customer_input_schema != null ? t("store.card.customize") : t("store.card.addToBag");
  const isLimited = Boolean(meta?.limited) || (p.status ?? "").toLowerCase() === "limited";
  const enabledBadges = useBadgeSettings();
  const debug = useBadgeDebug();
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const { addVariant, isPending } = useAddToCartFlow({ source, mode, user, navigate, qc });
  const variants = p.product_variants ?? [];
  // SELLABLE units, not on-hand `stock`. `stock` counts units already reserved
  // by other shoppers' pending orders, so filtering on it advertised a fully
  // reserved variant as buyable and the reservation guard then refused the add.
  const purchasableVariants = variants.filter((variant) =>
    isVariantPurchasable(variant, { preorder: p.preorder }),
  );
  // A card must never advertise a lower number than the pack the product page
  // opens on. The 5-in-1 set is MYR 39 for one set in the grid but the page
  // opens on the "Most popular" 2-set pack at MYR 69, which reads as bait. When
  // the page's opening pack costs more than the cheapest purchasable package,
  // the card price becomes that floor and is labelled "From". Products whose
  // page opens on their cheapest package (ILWIR Obsidian Energy at MYR 35) are
  // untouched.
  const cardQuantityBreaks = resolveQuantityBreaks(p.metadata, variants, p.price_cents ?? 0);
  const cardBadgeVariantId = cardQuantityBreaks?.find((tier) => tier.badge)?.variantId;
  const cardOpeningVariant =
    (cardBadgeVariantId ? variants.find((variant) => variant.id === cardBadgeVariantId) : undefined) ??
    variants[0];
  const cardOpeningCents = cardOpeningVariant?.price_cents ?? p.price_cents ?? 0;
  const cardCheapestPackageCents = purchasableVariants.reduce<number | null>(
    (min, variant) =>
      typeof variant.price_cents === "number"
        ? min === null
          ? variant.price_cents
          : Math.min(min, variant.price_cents)
        : min,
    null,
  );
  const cardFromCents =
    cardCheapestPackageCents !== null && cardOpeningCents > cardCheapestPackageCents
      ? cardCheapestPackageCents
      : null;
  // Prefer honest server-computed badges; fall back to legacy "Limited"
  // metadata only when badges are absent (backwards compat). Filter by
  // admin-enabled types so toggling off hides the badge immediately.
  const visible = filterEnabledBadges(p.badges, enabledBadges);
  const legacyLimited = isLimited && enabledBadges.limited !== false;
  const primary: ProductBadge | null = topBadge(visible) ?? (legacyLimited ? "limited" : null);
  const compareAt = p.compare_at_price_cents ?? null;
  const hasSale = p.price_cents > 0 && typeof compareAt === "number" && compareAt > p.price_cents;
  const videoCover =
    !(searchResult && media.searchOverride) && p.primary_media === "video" && typeof p.video_url === "string" && p.video_url.length > 0
      ? { src: p.video_url, poster: p.video_poster_url ?? img ?? null }
      : null;
  const selectVariant = async (variant: (typeof variants)[number], fromRect?: DOMRect | null) => {
    if (p.customer_input_schema != null) {
      navigate({
        to: (source === "preview" ? "/admin/store/preview/product/$slug" : "/product/$slug") as any,
        params: { slug: p.slug },
      } as never);
      return;
    }
    await addVariant({
      variantId: variant.id,
      slug: p.slug,
      fromRect,
      imageUrl: img || null,
      placement: "grid",
      productId: p.id,
      // The grid quick-add used to pass no price/title, so a guest saved bag
      // line showed RM 0.00 and a blank name until checkout re-read the
      // variant. Send the same snapshot the PDP sends.
      itemName: p.title,
      price: (variant.price_cents ?? p.price_cents ?? 0) / 100,
      currency: p.currency ?? "MYR",
    });
  };

  return (
    <div className="group relative flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-depth-1 transition-colors duration-150 hover:border-gold/40 focus-within:border-gold/60 motion-reduce:transition-none">
      <ProductLink
        source={source}
        slug={p.slug}
        className="flex min-w-0 flex-1 flex-col"
        onNavigate={() =>
          trackSelectItem({
            item_id: p.id,
            item_name: p.title,
            price: (p.price_cents ?? 0) / 100,
            currency: p.currency ?? "MYR",
          })
        }
      >
        <div data-testid="store-card-artwork" className="relative aspect-[4/5] w-full overflow-hidden bg-onyx">
        {videoCover ? (
          <StorefrontVideoCover
            src={videoCover.src}
            poster={videoCover.poster}
            fallbackImg={img || null}
            alt={p.title}
          />
        ) : cardThumb ? (
          <>
            <SmartImage
              src={cardThumb}
              alt={p.title}
              width={640}
              height={800}
              resizeMode="contain"
              quality={86}
              sizes="(max-width: 640px) 50vw, 320px"
              surface="store-grid"
              className="h-full w-full object-contain"
              style={{ backgroundColor: "transparent" }}
              onError={(e) => restoreOriginalArtwork(e.currentTarget, cardThumb)}
            />
          </>
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-graphite to-card" />
        )}
        {media.hover && !videoCover && <img src={media.hover} alt="" aria-hidden="true" loading="lazy" className="pointer-events-none absolute inset-0 h-full w-full object-contain opacity-0 group-hover:opacity-100 transition-opacity motion-reduce:transition-none" />}
        {primary && (
          <span
            data-testid="store-card-badge"
            className={`absolute left-2 top-2 max-w-[calc(100%-3.75rem)] truncate whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase leading-4 tracking-[0.08em] ${BADGE_CLASS[primary]}`}
          >
            {primary === "low_stock" && typeof p.total_stock === "number" && p.total_stock > 0 && p.total_stock < LOW_STOCK_THRESHOLD
              ? t("store.badge.onlyLeft", { count: p.total_stock })
              : t(`store.badge.${primary === "best_seller" ? (p.price_cents === 0 ? "mostClaimed" : "popularShort") : primary === "low_stock" ? "lowStock" : primary}`)}
          </span>
        )}
        {debug && (
          <span
            className="absolute bottom-2 left-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[9px] text-emerald-300 ring-1 ring-emerald-500/40"
            title="Badge rule that won (debug)"
          >
            won:{primary ?? "none"} • all:{(p.badges ?? []).join(",") || "—"}
          </span>
        )}
        </div>

        <div className="flex min-h-[142px] flex-1 flex-col gap-2 px-3 pt-3 pb-2">
        <div className="min-w-0">
          <p className="line-clamp-4 min-h-[5rem] break-words font-display text-[13px] leading-5 font-semibold text-pearl" title={p.title}>{p.title}</p>
          {kindLabel && (
            <p
              data-testid="store-card-kind"
              data-kind={cardKind}
              className="mt-1 break-words text-[11px] font-medium leading-4 text-mist"
            >
              {kindLabel}
            </p>
          )}
          <div className="flex flex-wrap items-baseline gap-1">
            {cardFromCents !== null && (
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-mist">
                {t("store.card.from")}
              </span>
            )}
            <MemberPrice
              priceCents={cardFromCents ?? p.price_cents}
              currency={p.currency}
              compact
              freeLabel={p.billing_model === "free" ? t("store.price.free") : undefined}
            />
          </div>
          {hasSale && (
            <p className="mt-0.5 text-[10px] text-mist line-through">
              {(p.currency ?? "MYR").toUpperCase()} {(compareAt! / 100).toFixed(2)}
            </p>
          )}
          {!nonParcelDirect && purchasableVariants.length === 0 && (
            <p className="mt-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-mist">
              {t("store.quickAdd.soldOut")}
            </p>
          )}
        </div>
        </div>
      </ProductLink>
      <div className="absolute end-2 top-2 z-10">
        <WishlistButton productId={p.id} variant="overlay" />
      </div>
      <div className="flex min-h-[56px] items-center justify-end gap-2 border-t border-border/60 px-3 py-2">
      {!nonParcelDirect && purchasableVariants.length === 0 ? (
        <div>
          <WishlistButton productId={p.id} variant="inline" notify />
        </div>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          disabled={isPending}
          aria-label={needsProductPage ? cardActionLabel + ": " + p.title : t("store.quickAdd.add")}
          aria-busy={isPending}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (needsProductPage) {
              navigate({ to: (source === "preview" ? "/admin/store/preview/product/$slug" : "/product/$slug") as any, params: { slug: p.slug } } as never);
              return;
            }
            const rect = event.currentTarget.getBoundingClientRect();
            // Quick-add always drops the default (first available) variant
            // straight into the cart — no chooser on the grid. Shoppers who
            // want a specific kit/size tap the card through to the product page.
            if (purchasableVariants.length > 0) {
              void selectVariant(purchasableVariants[0], rect);
            }
          }}
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-gold px-2 text-xs font-semibold text-onyx transition-colors focus-visible:ring-2 focus-visible:ring-amber-300 disabled:cursor-not-allowed disabled:opacity-45"
        >
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            p.customer_input_schema != null
              ? <PencilLine className="h-4 w-4" />
              : <Plus className="h-4 w-4 stroke-[2.5]" />
          )}
          <span>{cardActionLabel}</span>
        </button>
      )}
      </div>
    </div>
  );
}

/**
 * Storefront card video cover — lazy autoplay, muted, loop, playsInline.
 * Respects prefers-reduced-motion (shows poster, no autoplay). Blurred
 * poster backdrop kills black bars behind the object-contain video so
 * the card blends seamlessly into the obsidian grid.
 */
function StorefrontVideoCover({
  src,
  poster,
  alt,
  fallbackImg,
}: {
  src: string;
  poster: string | null;
  alt: string;
  fallbackImg?: string | null;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [reduced, setReduced] = useState(false);
  // If the video fails to load (e.g. asset not deployed yet, bad URL), never
  // show a black box — fall back to the product image so the card stays alive.
  const [failed, setFailed] = useState(false);
  const stillImg = fallbackImg || poster;
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced) return;
    // Fallback: no IntersectionObserver → play unconditionally (muted+loop
    // makes this safe) so covers never sit static on older webviews.
    if (typeof IntersectionObserver === "undefined") {
      el.play().catch(() => undefined);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting && e.intersectionRatio >= 0.25) {
            el.play().catch(() => undefined);
          } else {
            el.pause();
          }
        }
      },
      { threshold: [0, 0.25, 0.5] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduced, src]);
  // NOTE: every hook above runs unconditionally. Branch only below this line —
  // an early return placed above a hook changes the hook count between renders
  // and throws React #300 ("rendered fewer hooks than expected").
  if (failed && stillImg) {
    return <img src={stillImg} alt={alt} className="h-full w-full object-contain" />;
  }
  if (reduced || !src) {
    return poster ? (
      <img src={poster} alt={alt} className="h-full w-full object-contain" />
    ) : (
      <div className="h-full w-full bg-gradient-to-br from-graphite to-card" />
    );
  }
  return (
    <div className="relative h-full w-full overflow-hidden">
      {poster && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 scale-110"
          style={{
            backgroundImage: `url(${poster})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            filter: "blur(24px) saturate(1.1)",
            opacity: 0.55,
          }}
        />
      )}
      <video
        ref={ref}
        src={src}
        poster={poster ?? undefined}
        muted
        loop
        playsInline
        preload="metadata"
        aria-label={alt}
        onError={() => setFailed(true)}
        className="relative h-full w-full object-contain"
      />
    </div>
  );
}
