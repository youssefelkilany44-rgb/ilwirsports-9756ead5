// Single source of truth for the storefront — rendered live (public) and preview (admin).
// Never fork. ST-2: spin viewer + obsidian/gold/emerald luxury layout.
import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ShoppingBag, Check, Shield, Truck, Undo2, Wind, Feather, Droplets, Trophy, Snowflake, ChevronDown, Ruler, X, Sparkle, BadgeCheck, Star, CreditCard, Lock, HeartHandshake, Clock, Flame, ListChecks, PackageCheck } from "lucide-react";
import { addPreviewCartItem } from "@/lib/store-preview.functions";
import { addToCart } from "@/lib/cart.functions";
import { useAuth } from "@/lib/auth";
import { getProductExtras, updateMySizePref } from "@/lib/store-extras.functions";
import { getBundleForProduct, addBundleToCart } from "@/lib/store-bundles.functions";
import { getVolumeTiersForProduct } from "@/lib/store-offers.functions";
import { getFoundingPlayerCampaignStatus } from "@/lib/store.functions";
import { submitProductReview } from "@/lib/store-reviews.functions";
import { useStorefrontProduct } from "./useStorefrontData";
import { track } from "@/lib/analytics";
import { ProductSpinViewer } from "./ProductSpinViewer";
import { ProductVideo } from "./ProductVideo";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { DevPdpDebugPanel, useDevNow, reportPdpPerf } from "./DevPdpTools";
import { WishlistButton } from "./WishlistButton";
import { MemberPrice } from "@/components/membership/MemberPrice";
import { EarlyAccessGate } from "@/components/membership/EarlyAccessGate";
import type { StorefrontSource, StorefrontMode, StorefrontReview } from "./types";
import { BADGE_CLASS, BADGE_LABEL, topBadge, type ProductBadge } from "@/lib/store-badges";
import { filterEnabledBadges, useBadgeDebug, useBadgeSettings } from "@/lib/store-badge-settings";
import { cleanImportedProductTitle, parseProductCopy } from "@/lib/store-product-copy";
import { useI18n } from "@/lib/i18n";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

const LOW_STOCK_THRESHOLD = 10;

export interface ProductDetailProps {
  slug: string;
  source: StorefrontSource;
  mode: StorefrontMode;
}

const DEFAULT_BENEFITS = [
  { icon: Feather, label: "Lightweight" },
  { icon: Wind, label: "Breathable" },
  { icon: Droplets, label: "Quick Dry" },
  { icon: Trophy, label: "Elite Comfort" },
  { icon: Snowflake, label: "Anti Sweat" },
] as const;

const BENEFIT_ICONS: Record<string, typeof Feather> = {
  lightweight: Feather,
  light: Feather,
  breathable: Wind,
  breath: Wind,
  air: Wind,
  "quick dry": Droplets,
  dry: Droplets,
  moisture: Droplets,
  comfort: Trophy,
  elite: Trophy,
  premium: Trophy,
  cool: Snowflake,
  "anti sweat": Snowflake,
  cooling: Snowflake,
  protect: Shield,
  guarantee: Shield,
  // Commerce/trust labels — meaningful marks, never a decorative sparkle.
  size: Ruler,
  sizing: Ruler,
  fit: Ruler,
  package: ListChecks,
  packages: ListChecks,
  option: ListChecks,
  options: ListChecks,
  secure: Lock,
  checkout: CreditCard,
  payment: CreditCard,
  track: PackageCheck,
  trackable: PackageCheck,
  delivery: Truck,
  shipping: Truck,
  ship: Truck,
  return: Undo2,
};

function iconFor(label: string) {
  const k = label.toLowerCase().trim();
  if (BENEFIT_ICONS[k]) return BENEFIT_ICONS[k];
  for (const key of Object.keys(BENEFIT_ICONS)) {
    if (k.includes(key)) return BENEFIT_ICONS[key];
  }
  // Never fall back to a decorative sparkle — a neutral "confirmed benefit"
  // check reads as intentional, not AI filler.
  return BadgeCheck;
}

const DEFAULT_FAQS: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: "How does the ILWIR kit fit?",
    a: "Cut for athletes — true to size with a tailored athletic fit. Size up if you prefer a relaxed drape.",
  },
  {
    q: "What's the fabric made of?",
    a: "Performance polyester engineered for moisture-wicking, four-way stretch, and rapid dry-down between sets.",
  },
  {
    q: "Care instructions?",
    a: "Cold machine wash inside-out, low tumble dry. Skip fabric softener to preserve the technical finish.",
  },
];

// The canonical 5 ILWIR pillars — Brotherhood/Excellence are OFF-BRAND and must not appear.
const DEFAULT_PILLARS: ReadonlyArray<{
  key: "iman" | "leadership" | "workrate" | "ikhlas" | "respect";
  label: string;
  description: string;
}> = [
  { key: "iman", label: "Iman", description: "Worn with intention. Sport is worship in motion." },
  {
    key: "leadership",
    label: "Leadership",
    description: "Engineered for the player others follow.",
  },
  { key: "workrate", label: "Workrate", description: "Built for the effort that never quits." },
  { key: "ikhlas", label: "Ikhlas", description: "Sincerity in every rep — no ego, just work." },
  {
    key: "respect",
    label: "Respect",
    description: "Respect the game, the team, the venue, the opponent.",
  },
];

// Per-package conversion microcopy. Each line is anchored to a real, named
// behavioural principle (kept honest — no invented scarcity; the only scarcity
// used elsewhere is the genuine 30-spot Founding cap). Rendered next to the buy
// bar for whichever package the shopper has selected.
const PACKAGE_PSYCH: Record<string, { effect: string; line: string }> = {
  "signal-jersey": {
    // Foot-in-the-door — the low-commitment first "yes" that starts belonging.
    effect: "foot-in-the-door",
    line: "Start here — the first step most players take to represent.",
  },
  "match-kit": {
    // Compromise (centre-stage) effect — the balanced middle most people choose.
    effect: "compromise-effect",
    line: "The balanced pick — jersey + shorts, match-ready out of the bag.",
  },
  "complete-player-system": {
    // Goal-gradient + completeness (Zeigarnik) — nothing left unfinished.
    effect: "completeness",
    line: "Everything in one — nothing left to buy, nothing left behind.",
  },
};
const DEFAULT_PSYCH = { effect: "belonging", line: "Wear the code. Carry the crest." };

// Store images ship as heavy PNGs (~2.5MB each) AND pre-made WebPs (~300KB) that
// sit right beside them, but the DB URLs point at the PNG — so the storefront
// was shipping ~9.5MB of images. Serve the WebP via <picture> with the PNG as a
// fallback: modern browsers get the 8x-smaller file, and any image without a
// WebP sibling degrades gracefully (the <source> 404s → browser uses the PNG).
function webpSiblingOf(url?: string | null): string | null {
  if (!url) return null;
  return /\.png(\?|#|$)/i.test(url) ? url.replace(/\.png(\?|#|$)/i, ".webp$1") : null;
}

// Price-tiered card treatment. Richness rises with the kit so the eye is drawn
// UP the ladder (anchoring): plain entry -> emerald "most picked" -> gold luxury
// "best value". Tags are honest merchandising, not fabricated social proof.
type TierStyle = {
  base: string;
  activeRing: string;
  activeGlow: string;
  tag: string | null;
  tagCls: string;
  sheen: boolean;
};
const TIER_STYLE: Record<string, TierStyle> = {
  "signal-jersey": {
    base: "bg-card",
    activeRing: "border-amber-400",
    activeGlow: "shadow-[0_10px_30px_-18px_rgba(212,175,55,.9)]",
    tag: null,
    tagCls: "",
    sheen: false,
  },
  "match-kit": {
    base: "bg-gradient-to-b from-emerald-400/[0.06] to-transparent",
    activeRing: "border-emerald-400",
    activeGlow: "shadow-[0_14px_36px_-16px_rgba(16,185,129,.85)]",
    tag: "Most picked",
    tagCls: "border-emerald-400/40 bg-emerald-400/15 text-emerald-200",
    sheen: true,
  },
  "complete-player-system": {
    base: "bg-gradient-to-b from-amber-400/[0.10] via-amber-400/[0.03] to-transparent",
    activeRing: "border-amber-300",
    activeGlow: "shadow-[0_18px_44px_-14px_rgba(212,175,55,1)]",
    tag: "Best value",
    tagCls: "border-amber-400/50 bg-amber-400/20 text-amber-100",
    sheen: true,
  },
  _default: {
    base: "bg-card",
    activeRing: "border-amber-400",
    activeGlow: "shadow-[0_10px_30px_-18px_rgba(212,175,55,.9)]",
    tag: null,
    tagCls: "",
    sheen: false,
  },
};

export function ProductDetail({ slug, source, mode }: ProductDetailProps) {
  const { t } = useI18n();
  const { data, isLoading, isError, error } = useStorefrontProduct(source, slug);
  const product = data?.product;
  const reviews = useMemo(() => data?.reviews ?? [], [data?.reviews]);
  const related = (data as any)?.related ?? [];
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const addPreview = useServerFn(addPreviewCartItem);
  const addLive = useServerFn(addToCart);
  const extrasFn = useServerFn(getProductExtras);
  const saveSize = useServerFn(updateMySizePref);
  const bundleFn = useServerFn(getBundleForProduct);
  const addBundle = useServerFn(addBundleToCart);
  const campaignStatusFn = useServerFn(getFoundingPlayerCampaignStatus);
  const { reduced } = useMotionPreference();
  const badgeEnabled = useBadgeSettings();
  const badgeDebug = useBadgeDebug();

  const [variantId, setVariantId] = useState<string | null>(null);
  const [activeImage, setActiveImage] = useState<string | null>(null);
  // 'video' → show video in hero frame; else fall through to spin/image logic.
  const [mediaFocus, setMediaFocus] = useState<"video" | null>(null);
  const [added, setAdded] = useState(false);
  // Guests never touch the size picker, so `selected` silently fell back to
  // variants[0] — a shopper could check out with the wrong size. Track whether
  // a size still needs choosing and flash the picker instead of proceeding.
  const [needSize, setNeedSize] = useState(false);
  const sizeSectionRef = useRef<HTMLDivElement | null>(null);
  // Flying "item → cart" 3D animation. flyFromRef captures the tapped CTA rect
  // at click time; onSuccess launches a hero clone that arcs into the cart.
  const flyFromRef = useRef<DOMRect | null>(null);
  // Desktop had no sticky buy bar (it was mobile-only), so scrolling past the
  // buy box left no add-to-cart on screen. Watch the inline desktop CTA and
  // reveal the sticky bar on desktop once it scrolls out of view.
  const inlineCtaRef = useRef<HTMLDivElement | null>(null);
  const [inlineCtaOut, setInlineCtaOut] = useState(false);
  useEffect(() => {
    const el = inlineCtaRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setInlineCtaOut(!e.isIntersecting), {
      rootMargin: "-8px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const [fly, setFly] = useState<{
    x0: number;
    y0: number;
    dx: number;
    dy: number;
    img: string;
  } | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [autoApplied, setAutoApplied] = useState(false);
  const [upsell, setUpsell] = useState<{
    id: string;
    title: string;
    slug: string;
    image_url: string | null;
    price_cents: number;
    currency: string;
  } | null>(null);

  // Sideload XP, reward, size pre-fill, verified reviewer ids.
  const reviewerIds = useMemo(
    () => Array.from(new Set((reviews ?? []).map((r) => r.user_id).filter(Boolean))).slice(0, 50),
    [reviews],
  );
  const extras = useQuery({
    queryKey: ["product-extras", source, product?.id, reviewerIds.join(",")],
    // getProductExtras requires auth (XP/reward/saved-size/verified-reviewer are
    // all member-only). Guests have no session, so calling it just 401s on every
    // PDP load — gate on user so the funnel stays clean for guests.
    enabled: !!product?.id && source === "live" && !!user,
    staleTime: 60_000,
    queryFn: () => extrasFn({ data: { product_id: product!.id, reviewer_ids: reviewerIds } }),
  });

  // Bundles that include this product (Complete-the-Kit slot).
  const bundle = useQuery({
    queryKey: ["product-bundle", product?.id],
    enabled: !!product?.id,
    staleTime: 60_000,
    queryFn: () => bundleFn({ data: { product_id: product!.id } }),
  });

  const foundingCampaign = useQuery({
    queryKey: ["founding-player-campaign", product?.slug],
    enabled: source === "live" && product?.slug === "ilwir-home-kit",
    staleTime: 60_000,
    queryFn: () => campaignStatusFn(),
  });

  const add = useMutation({
    mutationFn: async (vid: string) => {
      if (mode === "sandbox") {
        return addPreview({ data: { variant_id: vid, quantity: 1 } });
      }
      return addLive({ data: { variant_id: vid, quantity: 1 } });
    },
    onSuccess: (_res, vid) => {
      qc.invalidateQueries({ queryKey: [mode === "sandbox" ? "preview-cart" : "cart"] });
      setAdded(true);
      setTimeout(() => setAdded(false), 1600);
      // Fly the product into the cart — a tactile "it's in the bag" receipt.
      if (
        typeof window !== "undefined" &&
        !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      ) {
        const from = flyFromRef.current;
        const img = (product as any)?.product_images?.[0]?.url as string | undefined;
        if (from && img) {
          const tgt = (
            document.querySelector("[data-cart-fly-target]") ??
            document.querySelector('[data-tab-accent="store"]')
          )?.getBoundingClientRect();
          const x0 = from.left + from.width / 2;
          const y0 = from.top + from.height / 2;
          const x1 = tgt ? tgt.left + tgt.width / 2 : window.innerWidth - 44;
          const y1 = tgt ? tgt.top + tgt.height / 2 : window.innerHeight - 44;
          setFly({ x0, y0, dx: x1 - x0, dy: y1 - y0, img });
        }
      }
      // Commerce funnel — directional cart_add.
      track("cart_add", {
        source,
        mode: mode === "sandbox" ? "preview" : "live",
        product_id: product?.id ?? null,
        variant_id: vid,
      });
      // === CHANGE 2: one post-add upsell per browsing session ===
      try {
        if (typeof window === "undefined") return;
        if (sessionStorage.getItem("ilwir_upsell_seen") === "1") return;
        const up = (product as any)?.upsell_product_id;
        if (!up) return;
        sessionStorage.setItem("ilwir_upsell_seen", "1");
        // Fetch minimal upsell details via the public getProductSeo endpoint.
        void import("@/lib/store-public.functions").then(async ({ getProductSeo }) => {
          try {
            // upsell_product_id references products.id — but getProductSeo takes slug.
            // Fall back to a light DB read via bundle service instead.
            const { data: seo } = await (await import("@/integrations/supabase/client")).supabase
              .from("products")
              .select("id, slug, title, price_cents, currency, product_images(url, position)")
              .eq("id", up)
              .eq("is_active", true)
              .maybeSingle();
            if (seo) {
              const img =
                ((seo as any).product_images ?? [])
                  .slice()
                  .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0))[0]?.url ?? null;
              setUpsell({
                id: seo.id,
                slug: seo.slug,
                title: seo.title,
                image_url: img,
                price_cents: seo.price_cents,
                currency: (seo.currency ?? "MYR").toUpperCase(),
              });
            }
          } catch {
            /* silent */
          }
        });
      } catch {
        /* silent */
      }
    },
  });
  const addBundleMut = useMutation({
    mutationFn: (bundleId: string) => addBundle({ data: { bundle_id: bundleId } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cart"] });
    },
  });

  // Auto pre-select the saved jersey size once extras + product are ready.
  useEffect(() => {
    const size = extras.data?.jersey_size;
    const vs = data?.product?.product_variants ?? [];
    if (!size || variantId || autoApplied || vs.length === 0) return;
    const match = vs.find(
      (v) =>
        (v.size ?? "").toUpperCase() === size.toUpperCase() &&
        (product?.preorder === true || (v.stock ?? 0) > 0),
    );
    if (match) {
      setVariantId(match.id);
      setAutoApplied(true);
    }
  }, [extras.data?.jersey_size, data?.product, product?.preorder, variantId, autoApplied]);

  // CH2: whenever the shopper picks a different variant, revalidate the
  // storefront product query so the "Only N left" badge and add-to-cart
  // button always reflect the freshest stock for that specific variant
  // (stock can shift between opening the PDP and switching sizes).
  // Once a size/variant is explicitly chosen, clear the "pick a size" hint.
  useEffect(() => {
    if (variantId) setNeedSize(false);
  }, [variantId]);

  const firstVariantSwitch = useRef(true);
  useEffect(() => {
    if (!product?.id || !variantId) return;
    if (firstVariantSwitch.current) {
      firstVariantSwitch.current = false;
      return;
    }
    qc.invalidateQueries({ queryKey: ["storefront", source, "product", slug] });
  }, [variantId, product?.id, qc, source, slug]);

  // CH3: remember the last stock value we ever observed for each variant id.
  // If a background refetch briefly returns stale/undefined data, the "Only N
  // left" badge keeps showing the last known number instead of flickering to
  // empty. When we truly have no reading yet, callers can render a skeleton.
  const lastKnownStockRef = useRef<Map<string, number>>(new Map());

  // Apply admin-authored SEO overrides for title/description only.
  // The Product/Offer JSON-LD is emitted server-side by the route head()
  // (single source of truth) — we intentionally do NOT inject a second one
  // here to avoid duplicate schema markup.
  useEffect(() => {
    if (typeof document === "undefined") return;
    const p = data?.product;
    if (!p) return;
    const meta: any = p.metadata ?? {};
    const seoTitle = typeof meta.seo_title === "string" ? meta.seo_title.trim() : "";
    const seoDesc = typeof meta.seo_description === "string" ? meta.seo_description.trim() : "";
    if (!seoTitle && !seoDesc) return;
    const prevTitle = document.title;
    let descEl: HTMLMetaElement | null = null;
    let prevDesc: string | null = null;
    let descCreated = false;
    if (seoTitle) document.title = seoTitle;
    if (seoDesc) {
      descEl = document.querySelector('meta[name="description"]');
      if (!descEl) {
        descEl = document.createElement("meta");
        descEl.setAttribute("name", "description");
        document.head.appendChild(descEl);
        descCreated = true;
      } else {
        prevDesc = descEl.getAttribute("content");
      }
      descEl.setAttribute("content", seoDesc);
    }
    return () => {
      if (seoTitle) document.title = prevTitle;
      if (descEl) {
        if (descCreated) descEl.remove();
        else if (prevDesc !== null) descEl.setAttribute("content", prevDesc);
      }
    };
  }, [data?.product]);

  // Guardrail: whenever the product's media set changes (video removed,
  // images reordered/deleted), coerce the active selection back into the
  // valid set so the thumbnail highlight and hero frame stay in sync.
  const productVideoUrl = (data?.product as any)?.video_url as string | null | undefined;
  const productPrimaryMedia = ((data?.product as any)?.primary_media ?? "image") as
    | "image"
    | "video";
  const productImageUrls = useMemo(
    () =>
      ((data?.product?.product_images ?? []) as Array<{ url: string; position: number }>)
        .slice()
        .sort((a, b) => a.position - b.position)
        .map((i) => i.url),
    [data?.product],
  );
  const hasProductVideo = typeof productVideoUrl === "string" && productVideoUrl.length > 0;
  useEffect(() => {
    if (mediaFocus === "video" && !hasProductVideo) {
      setMediaFocus(null);
    } else if (mediaFocus === null && hasProductVideo && productPrimaryMedia === "video") {
      // Video is the admin-declared cover — hero it by default.
      setMediaFocus("video");
    }
    if (activeImage && !productImageUrls.includes(activeImage)) {
      setActiveImage(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasProductVideo, activeImage, productImageUrls, productPrimaryMedia]);

  // Commerce funnel — directional product_view (once per product per mount).
  useEffect(() => {
    if (!product?.id) return;
    track("product_view", {
      source,
      mode: mode === "sandbox" ? "preview" : "live",
      product_id: product.id,
      slug: product.slug,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id]);

  if (isLoading) {
    return (
      <div className="min-h-[60vh] bg-onyx px-6 py-16 text-center text-mist">{t("store.product.loading")}</div>
    );
  }
  if (isError || !product) {
    return (
      <div className="min-h-[60vh] bg-onyx px-6 py-16 text-center text-rose-300">
        {(error as Error)?.message ?? "Not found"}
      </div>
    );
  }

  const images = (product.product_images ?? []).slice().sort((a, b) => a.position - b.position);
  const variants = product.product_variants ?? [];
  const selected = variants.find((v) => v.id === variantId) ?? variants[0];
  // Only proceed to cart/checkout once a size is explicitly chosen (when the
  // product actually has multiple sizes). Otherwise flash the size picker and
  // scroll it into view instead of silently buying variants[0].
  const ensureSizeChosen = () => {
    if (!variantId && variants.length > 1) {
      setNeedSize(true);
      sizeSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return false;
    }
    return true;
  };
  const psych =
    PACKAGE_PSYCH[selected?.product_packages?.code ?? ""] ?? DEFAULT_PSYCH;
  const packages = Array.from(
    new Map(
      variants
        .filter((v) => v.product_packages?.code)
        .map((v) => [v.product_packages!.code, v.product_packages!]),
    ).values(),
  ).sort((a, b) => a.sort - b.sort);
  const isPreorder = product.preorder === true;
  const isPurchasable = !!selected && (isPreorder || (selected.stock ?? 0) > 0);
  const price = selected?.price_cents ?? product.price_cents;
  const priceReady = Number.isFinite(price) && price > 0;
  const displayTitle = cleanImportedProductTitle(product.title) || product.title;
  const productCopy = parseProductCopy(product.description);
  const heroUrl = activeImage ?? images[0]?.url;
  const cartHref = source === "live" ? "/cart" : "/admin/store/preview/cart";
  const hasSpin = Array.isArray(product.spin_frames) && product.spin_frames.length > 1;
  // Cache-buster: pin video/poster URLs to the product's updated_at so a
  // fresh upload always defeats CDN/browser cache on rapid gallery switches.
  const mediaVer = encodeURIComponent(
    String((product as any).updated_at ?? (product as any).id ?? ""),
  );
  const withVer = (u?: string | null) =>
    u ? `${u}${u.includes("?") ? "&" : "?"}v=${mediaVer}` : (u ?? null);
  const videoUrl = withVer((product as any).video_url as string | null | undefined);
  const videoPoster = withVer((product as any).video_poster_url as string | null | undefined);
  const hasVideo = typeof videoUrl === "string" && videoUrl.length > 0;
  const showVideoHero = hasVideo && mediaFocus === "video";

  // === Admin-authored metadata (benefits / limited / seo) — fail silently ===
  const meta: any = product.metadata ?? {};
  const authoredBenefits: string[] = Array.isArray(meta.benefits)
    ? meta.benefits.filter((b: any) => typeof b === "string" && b.trim().length > 0)
    : [];
  const effectiveBenefits =
    meta.benefits === undefined
      ? DEFAULT_BENEFITS.map((b) => ({ icon: b.icon, label: b.label }))
      : authoredBenefits.map((label) => ({ icon: iconFor(label), label }));
  // (Legacy `isLimited` removed — the storefront now uses honest, server-
  // computed badges from `product.badges` (see @/lib/store-badges).)
  const reveal = reduced
    ? { initial: false, animate: { opacity: 1, y: 0 } }
    : {
        initial: { opacity: 0, y: 16 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, margin: "-60px" },
        transition: { duration: 0.5, ease: "easeOut" as const },
      };

  return (
    <div className="relative min-h-screen bg-onyx pb-[calc(var(--action-bar-offset)+5.5rem)] text-pearl md:pb-32">
      {/* gold ambient — static, no animation */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(212,175,55,0.18),transparent_70%)]"
      />

      {/* === Hero: viewer + gallery + buy box === */}
      <section className="relative grid gap-10 px-4 pb-12 pt-8 md:grid-cols-[1.1fr_1fr] md:px-10 md:pt-12">
        <div>
          {showVideoHero ? (
            <ProductVideo
              src={videoUrl!}
              poster={videoPoster ?? images[0]?.url ?? null}
              title={product.title}
              aspectRatio={(product as any).video_aspect ?? null}
            />
          ) : hasSpin ? (
            <ProductSpinViewer frames={product.spin_frames!} alt={product.title} />
          ) : (
            <div className="aspect-square w-full overflow-hidden rounded-3xl bg-gradient-to-br from-graphite to-card ring-1 ring-border">
              {heroUrl ? (
                <picture className="block h-full w-full">
                {webpSiblingOf(heroUrl) && (
                  <source srcSet={webpSiblingOf(heroUrl)!} type="image/webp" />
                )}
                <img
                  src={heroUrl}
                  alt={product.title}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  className="h-full w-full object-cover"
                  onLoad={(e) => {
                    if (import.meta.env.DEV && typeof performance !== "undefined") {
                      const img = e.currentTarget as HTMLImageElement;
                      const nav = performance.getEntriesByType("navigation")[0] as
                        | PerformanceNavigationTiming
                        | undefined;
                      const since = nav
                        ? Math.round(performance.now() - nav.startTime)
                        : Math.round(performance.now());
                      reportPdpPerf({ kind: "hero", ms: since, naturalWidth: img.naturalWidth });
                      const t0 = performance.now();
                      img
                        .decode?.()
                        .then(() => {
                          reportPdpPerf({
                            kind: "decode",
                            ms: Math.round(performance.now() - t0),
                            url: img.currentSrc,
                          });
                        })
                        .catch(() => {
                          /* ignore */
                        });
                    }
                  }}
                />
                </picture>
              ) : (
                <div className="grid h-full place-items-center">
                  <DiamondIcon className="h-10 w-10 text-mist" />
                </div>
              )}
            </div>
          )}
          {(hasVideo || images.length > 1) && (
            <div className="mt-3 flex gap-2 overflow-x-auto">
              {hasVideo && (
                <button
                  key="video-thumb"
                  onClick={() => setMediaFocus("video")}
                  aria-label={t("store.product.playVideo")}
                  className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg ring-1 transition ${
                    showVideoHero ? "ring-amber-400" : "ring-border hover:ring-amber-400/40"
                  }`}
                >
                  {videoPoster ? (
                    <img
                      src={videoPoster}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full bg-gradient-to-br from-graphite to-card" />
                  )}
                  <span className="absolute inset-0 grid place-items-center bg-black/40">
                    <span className="rounded-full bg-black/60 p-1.5 ring-1 ring-white/20">
                      <svg viewBox="0 0 24 24" className="h-3 w-3 fill-pearl">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    </span>
                  </span>
                </button>
              )}
              {images.map((img, i) => (
                <button
                  key={`${img.url}-${i}`}
                  onClick={() => {
                    setMediaFocus(null);
                    setActiveImage(img.url);
                  }}
                  className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg ring-1 transition ${
                    !showVideoHero && (activeImage ?? images[0]?.url) === img.url
                      ? "ring-amber-400"
                      : "ring-border hover:ring-amber-400/40"
                  }`}
                >
                  <picture className="block h-full w-full">
                  {webpSiblingOf(img.url) && (
                    <source srcSet={webpSiblingOf(img.url)!} type="image/webp" />
                  )}
                  <img
                    src={img.url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                    onLoad={(e) => {
                      if (import.meta.env.DEV && typeof performance !== "undefined") {
                        const el = e.currentTarget as HTMLImageElement;
                        const nav = performance.getEntriesByType("navigation")[0] as
                          | PerformanceNavigationTiming
                          | undefined;
                        const since = nav
                          ? Math.round(performance.now() - nav.startTime)
                          : Math.round(performance.now());
                        reportPdpPerf({ kind: "lazy", ms: since, url: el.currentSrc });
                      }
                    }}
                  />
                  </picture>
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-block rounded-full bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.28em] text-amber-300 ring-1 ring-amber-400/40">
              ILWIR Edition
            </span>
            {/* CH1: honest, server-computed badges. Filter by admin-enabled types. */}
            {(() => {
              const raw = ((product as any).badges ?? []) as ProductBadge[];
              const visible = filterEnabledBadges(raw, badgeEnabled);
              const won = topBadge(visible);
              return (
                <>
                  {visible.map((b) => (
                    <span
                      key={b}
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.28em] ${BADGE_CLASS[b]}${
                        badgeDebug && b === won ? " ring-2 ring-emerald-400" : ""
                      }`}
                      title={badgeDebug ? `rule: ${b}${b === won ? " (winner)" : ""}` : undefined}
                    >
                      {BADGE_LABEL[b]}
                    </span>
                  ))}
                  {badgeDebug && (
                    <span className="rounded bg-black/80 px-2 py-0.5 font-mono text-[10px] text-emerald-300 ring-1 ring-emerald-500/40">
                      won:{won ?? "none"} • all:{raw.join(",") || "—"}
                    </span>
                  )}
                </>
              );
            })()}
          </div>
          <h1
            className={`mt-3 font-display font-black leading-tight text-pearl ${mode === "sandbox" ? "text-2xl md:text-4xl" : "text-3xl md:text-5xl"}`}
          >
            {displayTitle}
          </h1>

          {/* === CH3: reviews summary near the title === */}
          <RatingSummary reviews={reviews} productSlug={product.slug} source={source} />

          <div className="mt-3 flex flex-wrap items-baseline gap-3">
            {priceReady ? (
              <MemberPrice priceCents={price} currency={product.currency} />
            ) : (
              <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-amber-200">
                Price pending
              </span>
            )}
            {typeof (product as any).compare_at_price_cents === "number" &&
              priceReady &&
              (product as any).compare_at_price_cents > price && (
                <span className="text-sm text-mist line-through">
                  {(product.currency ?? "MYR").toUpperCase()}{" "}
                  {((product as any).compare_at_price_cents / 100).toFixed(2)}
                </span>
              )}
          </div>

          {/* === CH2: real early-access countdown === */}
          <EarlyAccessCountdown untilIso={(product as any).early_access_until ?? null} />

          {product.slug === "ilwir-home-kit" && (
            <div className="mt-5 rounded-lg border border-amber-400/30 bg-amber-400/5 p-4">
              <div className="flex items-start gap-3">
                <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-pearl">{t("store.product.foundingSpots")}</p>
                  {foundingCampaign.data?.available && (
                    <div className="mt-2" aria-live="polite">
                      <div className="flex items-center justify-between gap-3 text-[11px] font-semibold uppercase tracking-[0.14em]">
                        <span className="text-amber-200">
                          {foundingCampaign.data.remaining} spots remaining
                        </span>
                        <span className="text-mist">
                          {foundingCampaign.data.filled}/{foundingCampaign.data.limit} filled
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-amber-300 transition-[width] duration-500"
                          style={{
                            width: `${Math.round((foundingCampaign.data.filled / foundingCampaign.data.limit) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                  <p className="mt-1 text-xs leading-relaxed text-mist">
                    Paid Match Kit or Complete Player System buyers receive community access,
                    friendly-match updates, and eligibility for available playing opportunities.
                    Closes 31 August 2026 or when 30 eligible paid spots fill. Selection is not
                    guaranteed.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* CH2: volume tier ladder — server-computed at checkout */}
          <VolumeTierLadder productId={product.id} currency={product.currency ?? "MYR"} />

          {variants.length > 0 && (
            <div className="mt-7">
              {packages.length > 1 && (
                <div className="mb-5">
                  <p className="text-[11px] uppercase tracking-[0.25em] text-mist">
                    Choose your kit
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    {packages.map((pkg) => {
                      const packageVariants = variants.filter(
                        (v) => v.product_packages?.code === pkg.code,
                      );
                      const example = packageVariants[0];
                      const active = selected?.product_packages?.code === pkg.code;
                      const badge =
                        pkg.code === "signal-jersey"
                          ? "Jersey only"
                          : pkg.code === "match-kit"
                            ? "Jersey + shorts"
                            : pkg.code === "complete-player-system"
                              ? "Full player setup"
                              : null;
                      // Price-tiered luxury: the treatment gets richer as the kit
                      // gets more complete, so the eye is pulled UP the ladder.
                      // Honest merchandising tags only (no invented counts).
                      const tier = TIER_STYLE[pkg.code] ?? TIER_STYLE._default;
                      return (
                        <button
                          key={pkg.code}
                          type="button"
                          onClick={() => {
                            const sameSize = packageVariants.find((v) => v.size === selected?.size);
                            setVariantId((sameSize ?? example)?.id ?? null);
                          }}
                          data-tier={pkg.code}
                          className={`group relative min-w-0 overflow-hidden rounded-xl border p-3 text-left transition-all duration-300 ${
                            tier.base
                          } ${
                            active
                              ? `ilwir-tier-live ${tier.activeRing} ${tier.activeGlow} -translate-y-0.5`
                              : "border-border bg-card hover:-translate-y-0.5 hover:border-amber-400/40"
                          }`}
                        >
                          {tier.sheen && (
                            <span
                              aria-hidden
                              className="pointer-events-none absolute -inset-x-8 -top-8 h-16 rotate-12 bg-gradient-to-r from-transparent via-white/10 to-transparent opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                            />
                          )}
                          <div className="flex items-center gap-1">
                            {badge && (
                              <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-amber-300">
                                {badge}
                              </span>
                            )}
                            {tier.tag && (
                              <span
                                className={`ml-auto rounded-full border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.14em] ${tier.tagCls}`}
                              >
                                {tier.tag}
                              </span>
                            )}
                          </div>
                          <span className="mt-1 block break-words text-sm font-bold text-pearl">
                            {pkg.title}
                          </span>
                          <span className="mt-1 block text-[11px] leading-relaxed text-mist">
                            {pkg.included_items.join(" · ")}
                          </span>
                          <span
                            className={`mt-1 block text-sm font-semibold ${
                              active ? "text-pearl" : "text-mist"
                            }`}
                          >
                            {product.currency.toUpperCase()}{" "}
                            {((example?.price_cents ?? product.price_cents) / 100).toFixed(2)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div
                ref={sizeSectionRef}
                className={`flex items-center justify-between scroll-mt-24 rounded-lg transition ${
                  needSize
                    ? "-mx-2 animate-pulse bg-rose-500/10 px-2 py-1 ring-1 ring-rose-400/60"
                    : ""
                }`}
              >
                <p
                  className={`text-[11px] uppercase tracking-[0.25em] ${
                    needSize ? "font-semibold text-rose-300" : "text-mist"
                  }`}
                >
                   {needSize ? t("store.product.selectSizeRequired") : t("product.selectSize")}
                </p>
                <button
                  onClick={() => setShowGuide(true)}
                  className="inline-flex items-center gap-1 text-[11px] uppercase tracking-[0.2em] text-amber-300 hover:text-amber-200"
                >
                  <Ruler className="h-3 w-3" /> {t("product.sizeGuide")}
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {variants
                  .filter(
                    (v) =>
                      packages.length <= 1 ||
                      v.product_packages?.code === selected?.product_packages?.code,
                  )
                  .map((v) => {
                    const label = v.size || v.sku || "One";
                    const out = !isPreorder && (v.stock ?? 0) <= 0;
                    // Only highlight a size the shopper has actually chosen — the
                    // CTA's `selected` falls back to variants[0], but showing that
                    // as "picked" made the buy button look ready while the size
                    // guard still blocked it (a dead click). Key off variantId.
                    const isActive = variantId === v.id;
                    return (
                      <button
                        key={v.id}
                        disabled={out}
                        onClick={() => setVariantId(v.id)}
                        className={`rounded-full border px-4 py-1.5 text-xs font-medium transition ${
                          isActive
                            ? "border-amber-400 bg-amber-400/15 text-pearl"
                            : "border-border text-mist hover:border-amber-400/40"
                        } ${out ? "opacity-40" : ""}`}
                      >
                        {label} {out && `· ${t("product.out")}`}
                      </button>
                    );
                  })}
              </div>
              {autoApplied && extras.data?.jersey_size && (
                <p className="mt-2 text-[11px] text-amber-300/80">
                  Your size — saved from your profile ({extras.data.jersey_size}).
                </p>
              )}
              {extras.data && !extras.data.jersey_size && (
                <SizeCalculator
                  initialFit={extras.data.fit_pref ?? "regular"}
                  onSave={async (size, fit) => {
                    await saveSize({ data: { jersey_size: size as any, fit_pref: fit as any } });
                    await extras.refetch();
                    const match = variants.find(
                      (v) =>
                        (v.size ?? "").toUpperCase() === size &&
                        (v.product_packages?.code === selected?.product_packages?.code ||
                          packages.length <= 1) &&
                        (isPreorder || (v.stock ?? 0) > 0),
                    );
                    if (match) {
                      setVariantId(match.id);
                      setAutoApplied(true);
                    }
                  }}
                />
              )}

              {/* === CH2: real low-stock nudge (never fake) — keyed on
                  variant id so React swaps the node the instant the
                  shopper switches size, even if a background refetch is
                  still in flight. === */}
              {/* === CH2/CH3: real low-stock nudge. Keyed on variant id so
                  the node swaps the instant the shopper picks a new size.
                  If the freshest stock is still loading (data === undefined
                  for this variant), we fall back to the last known value
                  from lastKnownStockRef, and only show a skeleton when we
                  truly have no reading yet. === */}
              {!isPreorder &&
                selected &&
                (() => {
                  const liveStock = typeof selected.stock === "number" ? selected.stock : undefined;
                  if (liveStock !== undefined) {
                    lastKnownStockRef.current.set(selected.id, liveStock);
                  }
                  const known = lastKnownStockRef.current.get(selected.id);
                  const displayStock = liveStock ?? known;
                  const isRefetching = liveStock === undefined && known !== undefined;
                  const sizeLabel =
                    [selected.size, selected.color].filter(Boolean).join(" / ") || "this size";

                  if (displayStock === undefined) {
                    // First-ever read for this variant — show a static skeleton
                    // so the CTA area doesn't jump when stock finally lands.
                    return (
                      <p
                        key={`${selected.id}-skeleton`}
                        aria-hidden="true"
                        className="mt-3 inline-flex h-6 w-40 animate-pulse items-center rounded-full bg-amber-400/10"
                      />
                    );
                  }
                  if (displayStock <= 0 || displayStock >= LOW_STOCK_THRESHOLD) return null;
                  return (
                    <p
                      key={selected.id}
                      aria-live="polite"
                      className={`mt-3 inline-flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200 ${isRefetching ? "opacity-70" : ""}`}
                    >
                      <Flame className="h-3 w-3" /> Only {displayStock} left in {sizeLabel}
                    </p>
                  );
                })()}
            </div>
          )}

          {/* XP + reward strip — read-only */}
          {source === "live" &&
            extras.data &&
            (extras.data.xp_points > 0 || extras.data.reward) && (
              <div className="mt-5 space-y-2">
                {extras.data.xp_points > 0 && (
                  <div className="flex items-center gap-2 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-sm text-amber-100">
                    <Sparkle className="h-4 w-4 text-amber-300" />
                    Earn <b className="font-display text-amber-200">
                      {extras.data.xp_points} XP
                    </b>{" "}
                    with this purchase
                  </div>
                )}
                {extras.data.reward && (
                  <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-100">
                    <BadgeCheck className="h-4 w-4 text-emerald-300" />
                    Level {extras.data.reward.level}: your {extras.data.reward.percent}% code{" "}
                    <code className="rounded bg-onyx/60 px-1.5 py-0.5 font-mono text-xs text-emerald-200">
                      {extras.data.reward.code}
                    </code>{" "}
                    works at checkout.
                  </div>
                )}
              </div>
            )}

          {/* CTA — desktop inline */}
          <div ref={inlineCtaRef} className="mt-8 hidden md:block">
            <EarlyAccessGate earlyAccessUntil={(product as any).early_access_until ?? null}>
              {!added && (
                <p className="mb-2 text-[12px] leading-snug text-amber-200/80">{psych.line}</p>
              )}
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <button
                  data-psych={psych.effect}
                  onClick={(e) => {
            if (!selected) return;
            if (!ensureSizeChosen()) return;
            // Guests use the built no-auth guest checkout (/checkout/guest)
            // instead of being bounced to a sign-in wall — cart requires auth,
            // but guest orders don't. Sandbox/preview + signed-in keep the cart.
            if (mode === "real" && !user) {
              navigate({
                to: "/checkout/guest" as any,
                search: { variant: selected.id, qty: 1, slug } as any,
              });
              return;
            }
            flyFromRef.current = (e.currentTarget as HTMLElement).getBoundingClientRect();
            add.mutate(selected.id);
          }}
                  disabled={!priceReady || !isPurchasable || add.isPending}
                  className={`shimmer-bar inline-flex min-w-0 flex-1 basis-full items-center justify-center gap-2 rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-onyx shadow-[0_0_32px_rgba(212,175,55,0.35)] transition hover:bg-amber-300 disabled:opacity-50 disabled:shimmer-bar-off sm:basis-auto ${
                    added ? "ilwir-buy-pop" : ""
                  }`}
                >
                  {added ? <Check className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
                  <span className="truncate">
                    {added
                      ? "Added"
                      : !priceReady
                        ? "Set price before checkout"
                        : mode === "sandbox"
                          ? "Add to sandbox cart"
                          : isPreorder
                            ? "Buy now"
                            : "Add to cart"}
                  </span>
                </button>
                <button
                  onClick={() => navigate({ to: cartHref as any })}
                  className="shrink-0 rounded-full border border-border px-5 py-3 text-sm text-pearl hover:bg-amber-400/10"
                >
                  View cart
                </button>
                <div className="shrink-0">
                  <WishlistButton
                    productId={(product as any).id}
                    variant="inline"
                    stopBubble={false}
                  />
                </div>
              </div>

              {mode !== "sandbox" && isPurchasable && (
                <button
                  onClick={() => {
                    if (!selected) return;
                    if (!ensureSizeChosen()) return;
                    navigate({
                      to: "/checkout/guest",
                      search: { variant: selected.id, qty: 1, slug: product.slug } as any,
                    });
                  }}
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/5 px-6 py-2.5 text-xs font-medium text-amber-200 hover:bg-amber-400/10"
                >
                  Buy now — no password, we set up your account
                </button>
              )}
            </EarlyAccessGate>

            {/* === CH1: trust cluster near the buy CTA (desktop) === */}
            <TrustCluster />
          </div>

          {add.error && <p className="mt-2 text-xs text-rose-400">{(add.error as any).message}</p>}

          {/* === CH3: photo review preview near the buy box === */}
          <TopPhotoReview reviews={reviews} />
        </div>
      </section>

      {/* === Benefits strip === */}
      {effectiveBenefits.length > 0 && (
        <motion.section
          {...reveal}
          className="relative mx-4 mt-2 grid grid-cols-1 gap-3 rounded-3xl border border-border bg-card/50 p-4 sm:grid-cols-2 md:mx-10 md:grid-cols-5 md:p-5"
        >
          {effectiveBenefits.map(({ icon: Icon, label }) => (
            <div
              key={label}
              className="flex min-w-0 items-center gap-3 text-sm text-pearl/85 md:flex-col md:text-center"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-400/10 text-amber-300 ring-1 ring-amber-400/30">
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0 break-words font-medium tracking-wide">{label}</span>
            </div>
          ))}
        </motion.section>
      )}

      {/* === Description (moved after benefits per CH4 hierarchy) === */}
      {product.description && (
        <motion.section
          {...reveal}
          className="relative mx-4 mt-8 overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-card/75 to-onyx p-5 shadow-[0_24px_60px_-45px_rgba(212,175,55,0.65)] md:mx-10 md:p-8"
        >
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-amber-400/25 bg-amber-400/10 text-amber-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
              <PackageCheck className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-amber-300/80">
                Product intelligence
              </p>
              <h2 className="mt-1 font-display text-xl font-bold text-pearl md:text-2xl">
                Details that matter
              </h2>
            </div>
          </div>

          {productCopy.summary && (
            <p className="mt-5 max-w-2xl whitespace-pre-line text-sm leading-6 text-pearl/75">
              {productCopy.summary}
            </p>
          )}

          {productCopy.specs.length > 0 && (
            <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-white/10 pt-5 md:grid-cols-3">
              {productCopy.specs.map((spec) => (
                <div key={`${spec.label}-${spec.value}`} className="min-w-0">
                  <dt className="text-[9px] font-bold uppercase tracking-[0.2em] text-mist">
                    {spec.label}
                  </dt>
                  <dd className="mt-1 break-words text-sm font-medium text-pearl">{spec.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {productCopy.features.length > 0 && (
            <div className="mt-6 border-t border-white/10 pt-5">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-emerald-300">
                <ListChecks className="h-4 w-4" /> Built for movement
              </div>
              <ul className="mt-4 grid gap-3 md:grid-cols-2">
                {productCopy.features.map((feature) => (
                  <li
                    key={feature}
                    className="flex min-w-0 items-start gap-3 text-sm leading-6 text-pearl/80"
                  >
                    <Check className="mt-1 h-4 w-4 shrink-0 text-emerald-300" />
                    <span className="break-words">{feature}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </motion.section>
      )}

      {/* === Complete the Kit === */}
      {bundle.data && bundle.data.products.length > 1 && (
        <motion.section
          {...reveal}
          className="relative mx-4 mt-10 rounded-3xl border border-amber-400/30 bg-gradient-to-br from-graphite/80 to-card p-6 md:mx-10 md:p-8"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-pearl md:text-2xl">
              Complete the Kit
            </h2>
            <span className="inline-block rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.25em] text-emerald-200 ring-1 ring-emerald-400/30">
              −{bundle.data.discount_pct}% bundle
            </span>
          </div>
          <p className="mt-2 max-w-prose text-sm text-pearl/65">
            {bundle.data.name} — save {bundle.data.discount_pct}% when the whole kit ships together.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {bundle.data.products.map((p) => (
              <div
                key={p.id}
                className="overflow-hidden rounded-2xl border border-border bg-card/50"
              >
                <div className="aspect-square w-full overflow-hidden bg-graphite">
                  {p.image_url ? (
                    <img
                      src={p.image_url}
                      alt={p.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="grid h-full place-items-center">
                      <DiamondIcon className="h-6 w-6 text-mist" />
                    </div>
                  )}
                </div>
                <div className="p-3">
                  <p className="line-clamp-1 text-sm font-semibold text-pearl">{p.title}</p>
                  <p className="mt-0.5 text-xs text-amber-300">
                    {(p.currency ?? "MYR").toUpperCase()} {(p.price_cents / 100).toFixed(2)}
                  </p>
                </div>
              </div>
            ))}
          </div>
          {source === "live" && (
            <button
              onClick={() => addBundleMut.mutate(bundle.data!.id)}
              disabled={addBundleMut.isPending}
              className="mt-5 inline-flex items-center gap-2 rounded-full bg-emerald-400 px-5 py-2.5 text-sm font-semibold text-onyx shadow-[0_0_24px_rgba(52,211,153,0.35)] transition hover:bg-emerald-300 disabled:opacity-50"
            >
              <ShoppingBag className="h-4 w-4" />
              {addBundleMut.isPending ? "Adding kit…" : "Add whole kit to cart"}
            </button>
          )}
          {addBundleMut.data && (
            <p className="mt-2 text-xs text-emerald-300">
              Added {addBundleMut.data.added} item{addBundleMut.data.added === 1 ? "" : "s"} —
              discount applies at checkout.
            </p>
          )}
        </motion.section>
      )}

      {/* === Story / pillars === */}
      <motion.section {...reveal} className="relative mx-4 mt-10 md:mx-10">
        <h2 className="font-display text-2xl font-bold text-pearl md:text-3xl">
          Built on the ILWIR pillars
        </h2>
        {/* Mobile: horizontal snap carousel with readable widths; desktop: 5-col grid */}
        <div className="mt-5 -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-5 md:overflow-visible md:px-0 md:pb-0">
          {DEFAULT_PILLARS.map((p) => {
            const custom = (product as any)?.pillars?.[p.key] as string | undefined;
            const description = (custom && custom.trim()) || p.description;
            return (
              <div
                key={p.key}
                className="min-w-0 shrink-0 basis-[80%] snap-start rounded-2xl border border-border bg-card/60 p-5 sm:basis-[60%] md:basis-auto md:shrink"
              >
                <p className="break-words font-display text-xs font-bold uppercase tracking-[0.16em] text-amber-300 md:text-sm md:tracking-[0.2em]">
                  {p.label}
                </p>
                <p className="mt-2 break-words text-sm leading-relaxed text-pearl/75">
                  {description}
                </p>
              </div>
            );
          })}
        </div>
      </motion.section>

      {/* === Reviews (read-only list) === */}
      <motion.section {...reveal} className="relative mx-4 mt-10 md:mx-10">
        <div className="flex items-baseline justify-between">
          <h2 className="font-display text-2xl font-bold text-pearl md:text-3xl">
            {t("product.reviews")}
          </h2>
          <span className="text-xs text-mist">
            {t("product.reviewTotal", { count: reviews.length })}
          </span>
        </div>
        {reviews.length === 0 ? (
          <p className="mt-3 text-sm text-pearl/55">{t("product.noReviews")}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {reviews.slice(0, 6).map((r) => {
              const verified =
                source === "live" && extras.data?.verified_reviewer_ids?.includes(r.user_id);
              return (
                <li key={r.id} className="rounded-2xl border border-border bg-card/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                    <span className="flex min-w-0 flex-wrap items-center gap-2 font-display text-sm font-semibold text-pearl">
                      <span className="truncate">{r.profiles?.display_name ?? "ILWIR player"}</span>
                      {verified && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.15em] text-emerald-200 ring-1 ring-emerald-400/30">
                          <BadgeCheck className="h-3 w-3" /> Verified
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-xs text-amber-300">{"★".repeat(r.rating)}</span>
                  </div>

                  {r.body && <p className="mt-2 text-sm text-pearl/75">{r.body}</p>}
                  {r.photo_url && (
                    <img
                      src={r.photo_url}
                      alt=""
                      loading="lazy"
                      className="mt-3 max-h-64 w-auto rounded-xl object-cover ring-1 ring-border"
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {source === "live" && user && (
          <ReviewComposer
            productId={(product as any).id}
            onSubmitted={() =>
              qc.invalidateQueries({ queryKey: ["storefront", source, "product", slug] })
            }
          />
        )}
      </motion.section>

      {/* === FAQ === */}
      <motion.section {...reveal} className="relative mx-4 mt-10 md:mx-10">
        <h2 className="font-display text-2xl font-bold text-pearl md:text-3xl">
          {t("product.faq")}
        </h2>
        <div className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card/40">
          {(() => {
            const productFaq = Array.isArray((product as any)?.faq)
              ? ((product as any).faq as Array<{ q: string; a: string }>)
              : [];
            const faqs = productFaq.length > 0 ? productFaq : DEFAULT_FAQS;
            return faqs.map((f, i) => {
              const open = openFaq === i;
              return (
                <button
                  key={`${f.q}-${i}`}
                  onClick={() => setOpenFaq(open ? null : i)}
                  className="block w-full px-5 py-4 text-left"
                  aria-expanded={open}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 break-words text-sm font-medium text-pearl">
                      {f.q}
                    </span>
                    <ChevronDown
                      className={`mt-0.5 h-4 w-4 shrink-0 text-amber-300 transition-transform ${open ? "rotate-180" : ""}`}
                    />
                  </div>
                  {open && <p className="mt-2 text-sm leading-relaxed text-pearl/70">{f.a}</p>}
                </button>
              );
            });
          })()}
        </div>
      </motion.section>

      {/* === Purchase clarity === */}
      <motion.section
        {...reveal}
        className="relative mx-4 mt-10 grid gap-3 md:mx-10 md:grid-cols-3"
      >
        {[
          {
            icon: ListChecks,
            t: "Choose one package",
            d: "Your selected size applies across the kit.",
          },
          {
            icon: PackageCheck,
            t: "Review before payment",
            d: "Package, size and order total are shown at checkout.",
          },
          {
            icon: Shield,
            t: "Order record",
            d: "Track status from your account or guest order link.",
          },
        ].map(({ icon: Icon, t, d }) => (
          <div
            key={t}
            className="flex items-start gap-3 rounded-2xl border border-border bg-card/50 p-4"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-400/10 text-amber-300 ring-1 ring-amber-400/30">
              <Icon className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-pearl">{t}</p>
              <p className="mt-0.5 text-xs text-pearl/65">{d}</p>
            </div>
          </div>
        ))}
      </motion.section>

      {/* === Related products === */}
      {related.length > 0 && (
        <motion.section {...reveal} className="relative mx-4 mt-10 md:mx-10">
          <h2 className="font-display text-2xl font-bold text-pearl md:text-3xl">
            You may also like
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {related.map((r: any) => {
              const img = (r.product_images ?? [])
                .slice()
                .sort((a: any, b: any) => a.position - b.position)[0]?.url;
              return (
                <a
                  key={r.id}
                  href={`/product/${r.slug}`}
                  className="group overflow-hidden rounded-2xl border border-border bg-card/50 transition hover:border-amber-400/40"
                >
                  <div className="aspect-square w-full overflow-hidden bg-graphite">
                    {img ? (
                      <img
                        src={img}
                        alt={r.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="grid h-full place-items-center">
                        <DiamondIcon className="h-6 w-6 text-mist" />
                      </div>
                    )}
                  </div>
                  <div className="p-3">
                    <p className="line-clamp-1 text-sm font-semibold text-pearl">{r.title}</p>
                    <p className="mt-0.5 text-xs text-amber-300">
                      {(r.currency ?? "MYR").toUpperCase()} {(r.price_cents / 100).toFixed(2)}
                    </p>
                  </div>
                </a>
              );
            })}
          </div>
        </motion.section>
      )}

      {/* === Sticky mobile CTA + CH1 mini trust rail ===
          Sits ABOVE the persistent bottom nav via --action-bar-offset (design
          system: z-40 nav, z-30 action bars). Previously pinned to bottom-0,
          which let the z-50 tab bar paint over the buy button and steal taps
          in the overlap band (a tap on "Pre-order" landed on the Clubs tab). */}
      <div
        className={`fixed inset-x-0 z-30 mx-auto max-w-screen-sm rounded-t-2xl border border-border bg-onyx/95 px-4 pt-2 pb-3 shadow-[0_-10px_30px_-12px_rgba(0,0,0,0.6)] backdrop-blur-md ${
          inlineCtaOut ? "" : "md:hidden"
        }`}
        style={{ bottom: "var(--action-bar-offset)" }}
      >
        {priceReady && <MobileTrustRail />}
        {!added && (
          <p className="mt-1 px-1 text-center text-[11px] leading-snug text-amber-200/80">
            {psych.line}
          </p>
        )}
        <button
          data-psych={psych.effect}
          onClick={(e) => {
            if (!selected) return;
            if (!ensureSizeChosen()) return;
            // Guests use the built no-auth guest checkout (/checkout/guest)
            // instead of being bounced to a sign-in wall — cart requires auth,
            // but guest orders don't. Sandbox/preview + signed-in keep the cart.
            if (mode === "real" && !user) {
              navigate({
                to: "/checkout/guest" as any,
                search: { variant: selected.id, qty: 1, slug } as any,
              });
              return;
            }
            flyFromRef.current = (e.currentTarget as HTMLElement).getBoundingClientRect();
            add.mutate(selected.id);
          }}
          disabled={!priceReady || !isPurchasable || add.isPending}
          className={`shimmer-bar mt-1.5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-onyx shadow-[0_0_32px_rgba(212,175,55,0.35)] transition hover:bg-amber-300 disabled:opacity-50 ${
            added ? "ilwir-buy-pop" : ""
          }`}
        >
          {added ? <Check className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
          {!priceReady
            ? "Set price before checkout"
            : added
              ? "Added"
              : `${mode === "sandbox" ? "Add to sandbox" : isPreorder ? "Buy now" : "Add to cart"} · ${product.currency?.toUpperCase()} ${(
                  price / 100
                ).toFixed(2)}`}
        </button>
      </div>

      {/* === Flying "item → cart" 3D animation === */}
      {fly && (
        <motion.img
          src={fly.img}
          alt=""
          aria-hidden
          initial={{ x: fly.x0, y: fly.y0, scale: 1, opacity: 0.95, rotateY: 0 }}
          animate={{
            x: [fly.x0, fly.x0 + fly.dx * 0.5, fly.x0 + fly.dx],
            y: [fly.y0, fly.y0 + fly.dy * 0.5 - 90, fly.y0 + fly.dy],
            scale: [1, 0.66, 0.16],
            opacity: [0.95, 0.92, 0],
            rotateY: [0, 40, 8],
            rotate: [0, 6, -8],
          }}
          transition={{ duration: 0.82, ease: [0.22, 1, 0.36, 1] }}
          onAnimationComplete={() => setFly(null)}
          style={{
            position: "fixed",
            left: 0,
            top: 0,
            width: 84,
            height: 84,
            marginLeft: -42,
            marginTop: -42,
            borderRadius: 16,
            objectFit: "cover",
            zIndex: 200,
            pointerEvents: "none",
            transformPerspective: 700,
            border: "1px solid rgba(212,175,55,0.55)",
            boxShadow: "0 20px 50px -12px rgba(212,175,55,0.6)",
          }}
        />
      )}

      {/* === Post-add upsell (one per browsing session) === */}
      {upsell && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 md:items-center"
          onClick={() => setUpsell(null)}
        >
          <div
            className="w-full max-w-sm rounded-t-3xl border border-amber-400/30 bg-onyx p-6 shadow-[0_-16px_60px_rgba(212,175,55,0.25)] md:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-[10px] uppercase tracking-[0.28em] text-emerald-300">
                  One-time offer
                </p>
                <h3 className="mt-1 font-display text-lg font-bold text-pearl">
                  Complete your kit
                </h3>
              </div>
              <button onClick={() => setUpsell(null)} className="text-mist">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex items-center gap-3">
              {upsell.image_url ? (
                <img
                  src={upsell.image_url}
                  alt={upsell.title}
                  className="h-16 w-16 rounded-xl object-cover ring-1 ring-border"
                />
              ) : (
                <div className="grid h-16 w-16 place-items-center rounded-xl bg-graphite ring-1 ring-border">
                  <DiamondIcon className="h-5 w-5 text-mist" />
                </div>
              )}
              <div className="min-w-0">
                <p className="line-clamp-1 text-sm font-semibold text-pearl">{upsell.title}</p>
                <p className="mt-0.5 text-xs text-amber-300">
                  {upsell.currency} {(upsell.price_cents / 100).toFixed(2)}
                </p>
              </div>
            </div>
            <div className="mt-5 flex gap-2">
              <button
                onClick={() => {
                  const slug = upsell.slug;
                  setUpsell(null);
                  navigate({ to: "/product/$slug" as any, params: { slug } as any });
                }}
                className="flex-1 rounded-full bg-amber-400 px-4 py-2.5 text-sm font-semibold text-onyx hover:bg-amber-300"
              >
                View it
              </button>
              <button
                onClick={() => setUpsell(null)}
                className="rounded-full border border-border px-4 py-2.5 text-sm text-pearl hover:bg-amber-400/10"
              >
                No thanks
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === Size-guide drawer === */}
      {showGuide && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/70 md:items-center"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-lg rounded-t-3xl border border-border bg-onyx p-6 md:rounded-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
             <h3 className="font-display text-lg font-bold text-pearl">{t("store.product.sizeGuideCm")}</h3>
              <button onClick={() => setShowGuide(false)} className="text-mist">
                <X className="h-4 w-4" />
              </button>
            </div>
            <table className="mt-4 w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-widest text-mist">
                   <th className="py-2">{t("store.product.size")}</th>
                   <th>{t("store.product.chest")}</th>
                   <th>{t("store.product.waist")}</th>
                   <th>{t("store.product.height")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-pearl/85">
                {[
                  ["XS", "84–88", "68–72", "160–166"],
                  ["S", "89–94", "73–78", "166–172"],
                  ["M", "95–100", "79–84", "172–178"],
                  ["L", "101–107", "85–91", "178–184"],
                  ["XL", "108–115", "92–99", "184–190"],
                  ["XXL", "116–124", "100–108", "190–196"],
                ].map((row) => (
                  <tr key={row[0]}>
                    {row.map((c, i) => (
                      <td key={i} className="py-2">
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
             <p className="mt-3 text-[11px] text-mist">{t("store.product.measurementNote")}</p>
          </div>
        </div>
      )}

      <DevPdpDebugPanel />
    </div>
  );
}

function recommendSize(heightCm: number, weightKg: number): "XS" | "S" | "M" | "L" | "XL" | "XXL" {
  // Crude BMI-style heuristic — good enough to seed; user can override.
  if (heightCm < 165 && weightKg < 60) return "XS";
  if (heightCm < 172 && weightKg < 70) return "S";
  if (heightCm < 178 && weightKg < 80) return "M";
  if (heightCm < 185 && weightKg < 92) return "L";
  if (heightCm < 192 && weightKg < 105) return "XL";
  return "XXL";
}

type FitPref = "slim" | "regular" | "loose";
const SIZE_ORDER: Array<"XS" | "S" | "M" | "L" | "XL" | "XXL"> = ["XS", "S", "M", "L", "XL", "XXL"];
function applyFit(size: (typeof SIZE_ORDER)[number], fit: FitPref) {
  const i = SIZE_ORDER.indexOf(size);
  if (fit === "slim") return SIZE_ORDER[Math.max(0, i - 1)];
  if (fit === "loose") return SIZE_ORDER[Math.min(SIZE_ORDER.length - 1, i + 1)];
  return size;
}

function SizeCalculator({
  onSave,
  initialFit = "regular",
}: {
  onSave: (size: string, fit: FitPref) => Promise<void> | void;
  initialFit?: FitPref;
}) {
  const { t } = useI18n();
  const [h, setH] = useState("");
  const [w, setW] = useState("");
  const [fit, setFit] = useState<FitPref>(initialFit);
  const [saving, setSaving] = useState(false);
  const base = Number(h) > 0 && Number(w) > 0 ? recommendSize(Number(h), Number(w)) : null;
  const suggestion = base ? applyFit(base, fit) : null;
  return (
    <div className="mt-4 rounded-2xl border border-border bg-card/40 p-4">
      <p className="text-[11px] uppercase tracking-[0.2em] text-amber-300">
         {t("store.product.sizeCalculator")}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          inputMode="numeric"
           placeholder={t("store.product.heightCm")}
          value={h}
          onChange={(e) => setH(e.target.value)}
          className="w-28 rounded-full border border-border bg-onyx/60 px-3 py-1.5 text-sm text-pearl outline-none focus:border-amber-400/50"
        />
        <input
          inputMode="numeric"
           placeholder={t("store.product.weightKg")}
          value={w}
          onChange={(e) => setW(e.target.value)}
          className="w-28 rounded-full border border-border bg-onyx/60 px-3 py-1.5 text-sm text-pearl outline-none focus:border-amber-400/50"
        />
        <div className="flex overflow-hidden rounded-full border border-border">
          {(["slim", "regular", "loose"] as FitPref[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFit(f)}
              className={`px-3 py-1.5 text-xs capitalize transition ${
                fit === f ? "bg-amber-400/20 text-amber-200" : "text-mist hover:text-pearl"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
        {suggestion && (
          <span className="text-xs text-pearl/75">
             {t("store.product.suggested")} <b className="text-amber-200">{suggestion}</b>
            {fit === "slim" && base && suggestion !== base && (
               <span className="ml-1 text-mist">{t("store.product.slimOneDown")}</span>
            )}
          </span>
        )}
        <button
          disabled={!suggestion || saving}
          onClick={async () => {
            if (!suggestion) return;
            setSaving(true);
            try {
              await onSave(suggestion, fit);
            } finally {
              setSaving(false);
            }
          }}
          className="ml-auto rounded-full bg-amber-400 px-4 py-1.5 text-xs font-semibold text-onyx hover:bg-amber-300 disabled:opacity-50"
        >
           {saving ? t("store.product.saving") : t("store.product.saveProfile")}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------- */
/* CH1/CH2/CH3 helper components — conversion & trust cluster                */
/* ------------------------------------------------------------------------- */

function fmtMYR(cents: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-MY", {
      style: "currency",
      currency: (currency || "MYR").toUpperCase(),
      maximumFractionDigits: 0,
    }).format(cents / 100);
  } catch {
    return `${(currency || "MYR").toUpperCase()} ${(cents / 100).toFixed(0)}`;
  }
}

/**
 * RatingSummary — CH3: prominent rating chip near the title.
 * Uses REAL review data only. If none exist, renders an honest "be the first" prompt.
 */
function RatingSummary({
  reviews,
  productSlug,
  source,
}: {
  reviews: StorefrontReview[];
  productSlug?: string;
  source?: StorefrontSource;
}) {
  const { t } = useI18n();
  const count = reviews?.length ?? 0;
  const canLink = !!productSlug && source !== "preview";
  if (count === 0) {
    return (
      <p className="mt-2 inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.18em] text-mist">
         <Star className="h-3 w-3 text-amber-300" /> {t("store.product.beFirst")}
      </p>
    );
  }
  const sum = reviews.reduce((acc, r) => acc + (r.rating || 0), 0);
  const avg = sum / count;
  const inner = (
    <>
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <Star
            key={n}
            className={`h-3 w-3 ${n <= Math.round(avg) ? "fill-amber-300 text-amber-300" : "text-mist/40"}`}
          />
        ))}
        <span className="ml-1 font-mono text-[11px] font-semibold text-amber-200">
          {avg.toFixed(1)}
        </span>
      </span>
      <span className="text-[11px]">
         {t("store.product.verifiedReviews", { count })}
        {canLink && (
           <span className="ml-1 text-amber-300 underline-offset-2 hover:underline">· {t("store.product.readAll")}</span>
        )}
      </span>
    </>
  );
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-mist">
      {canLink ? (
        <Link
          to={"/product/$slug/reviews" as any}
          params={{ slug: productSlug! } as any}
          className="flex flex-wrap items-center gap-2"
        >
          {inner}
        </Link>
      ) : (
        inner
      )}
    </div>
  );
}

/**
 * ReviewComposer — verified-buyer review submission. The server fn rejects
 * anyone without a fulfilled order of this product, so the wall only ever fills
 * with real buyers (no fabricated social proof). Shown to signed-in users; a
 * non-buyer sees a clear "verified buyers only" message on submit.
 */
function ReviewComposer({
  productId,
  onSubmitted,
}: {
  productId: string;
  onSubmitted: () => void;
}) {
  const { t } = useI18n();
  const submitFn = useServerFn(submitProductReview);
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [done, setDone] = useState(false);
  const submit = useMutation({
    mutationFn: () =>
      submitFn({ data: { product_id: productId, rating, body: body.trim() || null } }),
    onSuccess: () => {
      setDone(true);
      onSubmitted();
    },
  });

  if (done) {
    return (
      <div className="mt-6 flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">
         <Check className="h-4 w-4" /> {t("store.product.reviewLive")}
      </div>
    );
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="mt-6 inline-flex items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/5 px-5 py-2.5 text-sm font-semibold text-amber-200 transition hover:bg-amber-400/10"
      >
         <Star className="h-4 w-4" /> {t("store.product.rateKit")}
      </button>
    );
  }

  return (
    <div className="mt-6 rounded-2xl border border-border bg-card/60 p-4">
       <p className="font-display text-sm font-semibold text-pearl">{t("store.product.rateKit")}</p>
      <p className="mt-0.5 text-[11px] text-mist">
         {t("store.product.verifiedBuyers")}
      </p>
      <div className="mt-3 flex gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
             aria-label={t("store.product.starAria", { count: n })}
            onClick={() => setRating(n)}
            className="transition"
          >
            <Star
              className={`h-6 w-6 ${
                n <= rating ? "fill-amber-400 text-amber-400" : "text-mist/40"
              }`}
            />
          </button>
        ))}
      </div>
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={1000}
        rows={3}
         placeholder={t("store.product.reviewPlaceholder")}
        className="mt-3 w-full resize-none rounded-xl border border-border bg-onyx/60 px-3 py-2 text-sm text-pearl placeholder:text-mist/50 focus:border-amber-400/40 focus:outline-none"
      />
      {submit.error && (
        <p className="mt-2 text-xs text-rose-400">{(submit.error as Error).message}</p>
      )}
      <div className="mt-3 flex items-center gap-2">
        <button
          onClick={() => submit.mutate()}
          disabled={rating === 0 || submit.isPending}
          className="inline-flex items-center gap-2 rounded-full bg-amber-400 px-5 py-2 text-sm font-semibold text-onyx transition hover:bg-amber-300 disabled:opacity-50"
        >
           {submit.isPending ? t("store.product.posting") : t("store.product.postReview")}
        </button>
        <button
          onClick={() => setOpen(false)}
          className="rounded-full border border-border px-4 py-2 text-sm text-mist hover:text-pearl"
        >
           {t("store.product.cancel")}
        </button>
      </div>
    </div>
  );
}

/**
 * TopPhotoReview — CH3: surface up to one recent photo review near the buy box.
 * Silently no-op when there are no photo reviews (never fabricate).
 */
function TopPhotoReview({ reviews }: { reviews: StorefrontReview[] }) {
  const withPhoto = (reviews ?? []).filter((r) => !!r.photo_url).slice(0, 1);
  if (withPhoto.length === 0) return null;
  const r = withPhoto[0];
  return (
    <div className="mt-6 flex gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-400/5 p-3">
      <img
        src={r.photo_url!}
        alt=""
        loading="lazy"
        className="h-16 w-16 shrink-0 rounded-xl object-cover ring-1 ring-emerald-400/30"
      />
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-xs text-amber-300">{"★".repeat(r.rating)}</span>
          <span className="truncate font-display text-xs font-semibold text-pearl">
            {r.profiles?.display_name ?? "ILWIR player"}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-400/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-emerald-200">
            <BadgeCheck className="h-2.5 w-2.5" /> Verified
          </span>
        </div>
        {r.body && <p className="mt-1 line-clamp-2 text-xs text-pearl/75">{r.body}</p>}
      </div>
    </div>
  );
}

/**
 * TrustCluster — CH1: reassurance stack that appears immediately below the
 * primary buy CTA. It only states behavior supported by the checkout flow.
 */
function TrustCluster() {
  const { t } = useI18n();
  return (
    <div className="mt-4 rounded-2xl border border-border bg-card/60 p-3">
      <div className="flex items-center gap-2 text-xs font-semibold text-pearl">
        <ListChecks className="h-3.5 w-3.5 text-emerald-300" />
         {t("store.product.packageConfirmed")}
      </div>
      <ul className="mt-2 grid gap-1.5 text-[11px] text-pearl/75 sm:grid-cols-2">
        <li className="flex items-center gap-2">
          <PackageCheck className="h-3 w-3 text-amber-300" />
           {t("store.product.orderTotalCalculated")}
        </li>
        <li className="flex items-center gap-2">
          <Shield className="h-3 w-3 text-amber-300" />
           {t("store.product.noAccountNeeded")}
        </li>
        <li className="flex items-center gap-2">
          <Lock className="h-3 w-3 text-emerald-300" />
           {t("store.product.secureCheckout")}
        </li>
        <li className="flex items-center gap-2">
          <ShoppingBag className="h-3 w-3 text-emerald-300" />
           {t("store.product.orderStatusAvailable")}
        </li>
      </ul>
    </div>
  );
}

/** Compact one-line trust rail above the sticky mobile CTA. */
function MobileTrustRail() {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-between gap-2 text-[10px] uppercase tracking-[0.14em] text-mist">
      <span className="inline-flex items-center gap-1 text-emerald-300">
         <ListChecks className="h-3 w-3" /> {t("store.product.package")}
      </span>
      <span className="inline-flex items-center gap-1">
         <Lock className="h-3 w-3 text-emerald-300" /> {t("store.product.secure")}
      </span>
      <span className="inline-flex items-center gap-1">
         <PackageCheck className="h-3 w-3 text-amber-300" /> {t("store.product.trackable")}
      </span>
    </div>
  );
}

/**
 * EarlyAccessCountdown — CH2: renders "Members shop now · public in Xd Yh Zm"
 * when a product has a REAL early_access_until timestamp in the future. No
 * fake urgency: renders nothing when the field is empty or already elapsed.
 */
function normalizeIso(iso: string): string {
  // Ensure timezone-aware parsing: bare timestamps are treated as UTC so the
  // countdown ticks the same for every viewer regardless of local zone.
  return /[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`;
}
function EarlyAccessCountdown({ untilIso }: { untilIso: string | null }) {
  const { t } = useI18n();
  // useDevNow ticks at 1Hz and honors the dev time-warp control in dev.
  const now = useDevNow(!!untilIso);
  const end = untilIso ? Date.parse(normalizeIso(untilIso)) : NaN;
  const diffMs = Number.isFinite(end) ? end - now : 0;
  const label = useMemo(() => {
    if (diffMs <= 0) return "";
    const totalSec = Math.floor(diffMs / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (n: number) => String(n).padStart(2, "0");
    return days > 0
      ? `${days}d ${pad(hours)}h ${pad(mins)}m`
      : `${pad(hours)}h ${pad(mins)}m ${pad(secs)}s`;
    // Memoized on label granularity — screen readers only re-announce when
    // the visible string actually changes (rate-limited to ≤ 1/sec by the
    // 1Hz tick, and effectively less when only seconds tick within a
    // "days" bucket).
  }, [diffMs]);
  if (!untilIso || !label) return null;
  return (
    <p
      className="mt-3 inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-200"
      role="timer"
      aria-live="polite"
      aria-atomic="true"
       aria-label={t("store.product.membersAccessAria", { time: label })}
    >
       <DiamondIcon className="h-3 w-3" aria-hidden="true" /> {t("store.product.membersAccess", { time: label })}{" "}
      <span>{label}</span>
    </p>
  );
}

// ============================================================
// CH2 — Volume tier ladder (PDP)
// ============================================================
function VolumeTierLadder({ productId, currency }: { productId: string; currency: string }) {
  const fetchTiers = useServerFn(getVolumeTiersForProduct);
  const { data } = useQuery({
    queryKey: ["volume-tiers", productId],
    queryFn: () => fetchTiers({ data: { product_id: productId } }),
    staleTime: 60_000,
  });
  const tiers = (data?.tiers ?? [])
    .filter((t: any) => t.active)
    .sort((a: any, b: any) => a.min_qty - b.min_qty);
  if (!tiers.length) return null;
  void currency; // reserved for future per-tier savings preview
  return (
    <div className="mt-4 rounded-2xl border border-emerald-400/25 bg-emerald-400/5 p-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-300">
        Squad savings — automatic at checkout
      </p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {tiers.map((t: any) => (
          <li
            key={t.id}
            className="rounded-full border border-emerald-400/30 bg-black/30 px-3 py-1 text-[11px] text-emerald-100"
          >
            Buy {t.min_qty}
            {t.product_id ? "" : "+ items"} · save {t.discount_pct}%
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[10px] text-mist">
        Discount is computed and applied server-side — no code needed.
      </p>
    </div>
  );
}
