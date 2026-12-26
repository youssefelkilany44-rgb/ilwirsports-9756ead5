import type { ResolvedCheckoutRails } from "@/lib/payment-rails.server";
import { resolveProductMedia } from "@/lib/store/product-media-resolver";
// Single source of truth for the storefront — rendered live (public) and preview (admin).
// Never fork. ST-2: spin viewer + obsidian/gold/emerald luxury layout.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { motion } from "framer-motion";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { factualProductBenefits, readableProductParagraphs, authoredProductPillars, authoredProductBenefits, purchaseJourney } from "@/lib/store/merchandising-presentation";
import { Footprints, Backpack, Ribbon, Moon, Flag, ShoppingBag, Check, Shield, Truck, Undo2, Wind, Feather, Droplets, Trophy, Snowflake, ChevronDown, Ruler, X, Sparkle, BadgeCheck, Star, CreditCard, Lock, HeartHandshake, Clock, Flame, ListChecks, PackageCheck, Share2, Minus, Plus, ArrowLeft, ArrowRight, ExternalLink } from "lucide-react";
import { goBackOr } from "@/lib/safe-back";
import { registerProductWebMcpTools } from "@/lib/webmcp/store-product-tools";
import { readPdpSections } from "@/lib/store/pdp-sections";
import { PdpCustomSections } from "@/components/store/PdpCustomSections";
import { useAuth } from "@/lib/auth";
import { useFeatureFlag } from "@/lib/feature-flags";
import { useRealtimePaymentMethods } from "@/lib/use-realtime-payment-methods";
import { getResolvedCheckoutRails } from "@/lib/payment-methods.functions";
import { getStoreWhatsappNumber } from "@/lib/store-settings.functions";
import { openWhatsAppChat } from "@/lib/external-open";
import { getProductExtras } from "@/lib/store-extras.functions";
import { getBundleForProduct, addBundleToCart } from "@/lib/store-bundles.functions";
import { getVolumeTiersForProduct } from "@/lib/store-offers.functions";
import { getFoundingPlayerCampaignStatus } from "@/lib/store.functions";
import {
  getReviewPhotoUploadUrl,
  submitProductReview,
  toggleReviewHelpful,
} from "@/lib/store-reviews.functions";
import { getProductReviewCopy } from "@/lib/store/review-copy";
import { useProductReviewsRealtime } from "@/hooks/use-product-reviews-realtime";
import { useStorefrontProduct, type StorefrontProductData } from "./useStorefrontData";
import { track } from "@/lib/analytics";
import { trackViewItem } from "@/lib/commerce-events";
import { catalogVariantItemId } from "@/lib/store-catalog-event-id";
import { trackShareEvent } from "@/lib/share-analytics";
import { ProductGallery } from "./ProductGallery";
import { ProductSpinViewer } from "./ProductSpinViewer";
import { ProductVideo } from "./ProductVideo";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { DevPdpDebugPanel, useDevNow } from "./DevPdpTools";
import { WishlistButton } from "./WishlistButton";
import { ProductShareSheet } from "./ProductShareSheet";
import { resolvePdpPricePresentation } from "@/lib/pdp-price-presentation";
import { useCommerceQuote } from "@/hooks/useCommerceQuote";
import { SupportChat } from "@/components/support/SupportChat";
import { useUserId } from "@/hooks/use-user-id";
import { dominantBenefit, dominantBenefitLabelKey } from "@/lib/commerce-benefit-label";
import { formatPriceCents } from "@/lib/store-pricing";
import { EarlyAccessGate } from "@/components/membership/EarlyAccessGate";
import type { StorefrontSource, StorefrontMode, StorefrontReview, StorefrontProduct } from "./types";
import { BADGE_CLASS, LOW_STOCK_THRESHOLD, badgeLabel, topBadge, type ProductBadge } from "@/lib/store-badges";
import { availableUnits, isProductSoldOut, isVariantPurchasable } from "@/lib/store-availability";
import { filterEnabledBadges, useBadgeDebug, useBadgeSettings } from "@/lib/store-badge-settings";
import { cleanImportedProductTitle, parseProductCopy } from "@/lib/store-product-copy";
import { useI18n } from "@/lib/i18n";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useAddToCartFlow } from "./useAddToCartFlow";
import { addToCartErrorMessage } from "./shopper-error-message";
import { SizeGuideDialog, SizeGuideTrigger } from "./SizeGuideDialog";
import { ProductPersonalization } from "./ProductPersonalization";
import { KIT_INCLUDED_ITEM_KEY } from "./kit-summary";
import { useDialogA11y } from "@/lib/dialog-a11y";
import { publishPdpBuyBarHeight, releasePdpBuyBarHeight } from "./pdp-buy-bar-height";
import { QuantityBreaks } from "./QuantityBreaks";
import { resolveQuantityBreaks } from "@/lib/store/quantity-breaks";
import { canonicalizeProductInputs, quoteCustomizationMatches } from "@/lib/product-personalization";
import { productSelectionAttention } from "@/lib/store-pdp-selection";
import { markPersonalizationLoginReturn, personalizationDraftKey } from "@/lib/personalization-draft-session";
import { parseQuoteRefusal } from "@/lib/commerce-quote";
import { BuyTrustStrip } from "./BuyTrustStrip";
import { SUPPORTED_SHIPPING_COUNTRIES } from "@/lib/store-shipping";
import { PublicFreeRewardOffer } from "./PublicFreeRewardOffer";
import { TrustRow } from "./TrustRow";
import { PillarGuaranteeCard } from "./PillarGuaranteeCard";

const EMPTY_INPUT_VALUES: Record<string, string> = {};

function firstDescriptionSentence(description?: string | null): string {
  const cleaned = String(description ?? "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const sentence = cleaned.match(/^.*?[.!?](?:\s|$)/)?.[0]?.trim() ?? cleaned;
  return sentence.length > 140 ? `${sentence.slice(0, 137).trimEnd()}…` : sentence;
}

export interface ProductDetailProps {
  slug: string;
  source: StorefrontSource;
  mode: StorefrontMode;
  /** Server-rendered first paint handed over by the route loader. */
  initialProduct?: StorefrontProductData | null;
  /** Rails the server resolved for this product on this request (first paint). */
  initialRails?: ResolvedCheckoutRails | null;
}

/** T031 — one labelled input in the free-claim panel (module scope: stable identity). */
function FreeClaimField({
  id,
  label,
  value,
  onChange,
  type = "text",
  autoComplete,
  autoFocusField = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
  autoFocusField?: boolean;
}) {
  return (
    <label
      htmlFor={id}
      className="block text-[11px] font-semibold uppercase tracking-[0.16em] text-mist"
    >
      {label}
      <input
        id={id}
        data-testid={id}
        data-autofocus={autoFocusField ? "" : undefined}
        type={type}
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1 w-full rounded-lg bg-card px-3 py-2 text-sm normal-case tracking-normal text-pearl ring-1 ring-border focus:outline-none focus:ring-amber-400/40"
      />
    </label>
  );
}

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

const DEFAULT_FAQS: ReadonlyArray<{ qKey: string; aKey: string }> = [
  {
    qKey: "store.pdp.faq.fit.question",
    aKey: "store.pdp.faq.fit.answer",
  },
  {
    qKey: "store.pdp.faq.fabric.question",
    aKey: "store.pdp.faq.fabric.answer",
  },
  {
    qKey: "store.pdp.faq.care.question",
    aKey: "store.pdp.faq.care.answer",
  },
];

// PHD5-005 — a download has no fit, fabric or wash care. Digital lines get
// access/format questions instead of the physical jersey FAQ.
const DIGITAL_FAQS: ReadonlyArray<{ qKey: string; aKey: string }> = [
  {
    qKey: "store.pdp.faq.digitalAccess.question",
    aKey: "store.pdp.faq.digitalAccess.answer",
  },
  {
    qKey: "store.pdp.faq.digitalFormat.question",
    aKey: "store.pdp.faq.digitalFormat.answer",
  },
];

/** Icon for a contents-list item, by keyword; falls back to a check mark. */
function contentsIconFor(label: string) {
  const l = label.toLowerCase();
  if (/sleeve/.test(l)) return Wind;
  if (/guard|shield/.test(l)) return Shield;
  if (/sock/.test(l)) return Footprints;
  if (/tape|band|wrap/.test(l)) return Ribbon;
  if (/bag|backpack|pouch/.test(l)) return Backpack;
  return Check;
}

const PDP_PILLAR_ROW = [
  { key: "iman", Icon: Moon },
  { key: "leadership", Icon: Flag },
  { key: "workrate", Icon: Flame },
  { key: "ikhlas", Icon: Sparkle },
  { key: "respect", Icon: HeartHandshake },
] as const;

// The canonical 5 ILWIR pillars — Brotherhood/Excellence are OFF-BRAND and must not appear.
const DEFAULT_PILLARS: ReadonlyArray<{
  key: "iman" | "leadership" | "workrate" | "ikhlas" | "respect";
  labelKey: string;
  descriptionKey: string;
}> = [
  { key: "iman", labelKey: "store.pdp.pillar.iman", descriptionKey: "store.pdp.pillar.imanDescription" },
  {
    key: "leadership",
    labelKey: "store.pdp.pillar.leadership",
    descriptionKey: "store.pdp.pillar.leadershipDescription",
  },
  { key: "workrate", labelKey: "store.pdp.pillar.workrate", descriptionKey: "store.pdp.pillar.workrateDescription" },
  { key: "ikhlas", labelKey: "store.pdp.pillar.ikhlas", descriptionKey: "store.pdp.pillar.ikhlasDescription" },
  {
    key: "respect",
    labelKey: "store.pdp.pillar.respect",
    descriptionKey: "store.pdp.pillar.respectDescription",
  },
];

// Per-package conversion microcopy. Each line is anchored to a real, named
// behavioural principle (kept honest — no invented scarcity; the only scarcity
// used elsewhere is the genuine 30-spot Founding cap). Rendered next to the buy
// bar for whichever package the shopper has selected.
const PACKAGE_PSYCH: Record<string, { effect: string; lineKey: string }> = {
  "signal-jersey": {
    // Foot-in-the-door — the low-commitment first "yes" that starts belonging.
    // T081: the old signalJersey line claimed "most players" without data, so
    // the package falls back to the brand line (no popularity claim).
    effect: "foot-in-the-door",
    lineKey: "store.pdp.psych.default",
  },
  "match-kit": {
    // Compromise (centre-stage) effect — the balanced middle most people choose.
    effect: "compromise-effect",
    lineKey: "store.pdp.psych.matchKit",
  },
  "complete-player-system": {
    // Goal-gradient + completeness (Zeigarnik) — nothing left unfinished.
    effect: "completeness",
    lineKey: "store.pdp.psych.completeSystem",
  },
};
const DEFAULT_PSYCH = { effect: "belonging", lineKey: "store.pdp.psych.default" };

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
  tagKey: string | null;
  tagCls: string;
  sheen: boolean;
};
const TIER_STYLE: Record<string, TierStyle> = {
  "signal-jersey": {
    base: "bg-card",
    activeRing: "border-amber-400",
    activeGlow: "shadow-[0_10px_30px_-18px_rgba(212,175,55,.9)]",
    tagKey: null,
    tagCls: "",
    sheen: false,
  },
  "match-kit": {
    base: "bg-gradient-to-b from-emerald-400/[0.06] to-transparent",
    activeRing: "border-emerald-400",
    activeGlow: "shadow-[0_14px_36px_-16px_rgba(16,185,129,.85)]",
    // Was `store.pdp.tier.mostPicked` ("Most picked") — a popularity claim with
    // NO data behind it: the tag is applied unconditionally by package code and
    // nothing in the app reads orders/sales to support it. On a store with zero
    // sales that is fabricated social proof, which this project forbids
    // (AGENTS.md: never invent reviews, results or analytics). Removed rather
    // than replaced, because inventing replacement marketing copy in seven
    // languages is its own content risk. The tier keeps its own gradient/ring.
    tagKey: null,
    tagCls: "border-emerald-400/40 bg-emerald-400/15 text-emerald-200",
    sheen: true,
  },
  "complete-player-system": {
    base: "bg-gradient-to-b from-amber-400/[0.10] via-amber-400/[0.03] to-transparent",
    activeRing: "border-amber-300",
    activeGlow: "shadow-[0_18px_44px_-14px_rgba(212,175,55,1)]",
    tagKey: "store.pdp.tier.bestValue",
    tagCls: "border-amber-400/50 bg-amber-400/20 text-amber-100",
    sheen: true,
  },
  _default: {
    base: "bg-card",
    activeRing: "border-amber-400",
    activeGlow: "shadow-[0_10px_30px_-18px_rgba(212,175,55,.9)]",
    tagKey: null,
    tagCls: "",
    sheen: false,
  },
};

// DEF-06 single source of truth: canonical apparel size progression.
// Both the quoted variant (server price authority) and the selected variant
// (UI) must fall back to the SAME first variant, so this order lives once at
// module scope and every derivation sorts through it.
const APPAREL_ORDER: Record<string, number> = {
  XXS: 0, XS: 1, S: 2, M: 3, L: 4, XL: 5,
  "2XL": 6, XXL: 6, "3XL": 7, XXXL: 7,
  "4XL": 8, "5XL": 9, "6XL": 10,
};

// The kit gallery is package artwork in package order. Switching package moves the
// hero (and the "Product reference" thumbnail in Make-it-yours) to that package's
// slide. A dedicated variant media slot, when present, still wins.
export const PACKAGE_SLIDE_INDEX: Record<string, number> = {
  "signal-jersey": 0,
  "match-kit": 1,
  "complete-player-system": 2,
  "system-accessories": 3,
};

export function ProductPaymentChips({
  product,
  resolved,
  isChecking,
  isPaused,
  isError,
  onRetry,
}: {
  product: StorefrontProduct;
  resolved: { rails: Array<"hitpay" | "whatsapp" | "duitnow">; selected_rails?: Array<"hitpay" | "whatsapp" | "duitnow">; free: boolean } | undefined;
  isChecking: boolean;
  isPaused: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  // SSR must not bake a loading placeholder into the served HTML: a crawler
  // reading "Checking current payment options…" takes it as a broken page. The
  // live region only means anything once the browser is running, so it renders
  // after mount and the server output carries nothing here.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isPowerUp = product.product_kind === "power_up";

  // Free claims are not paid checkout and must remain reachable during a hold.
  if (resolved?.free) {
    return <p role="status" data-testid="pdp-payment-chips" className="mt-3 text-xs font-semibold text-emerald-300">{t("store.pdp.payment.freeClaim")}</p>;
  }
  if (isError) {
    return (
      <div role="alert" data-testid="pdp-payment-state" data-state="error" className="mt-3 flex flex-wrap items-center gap-2 text-xs text-amber-200">
        <span>{t("store.pdp.payment.error")}</span>
        <button type="button" onClick={onRetry} className="min-h-11 rounded-lg border border-amber-400/40 px-3 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300">{t("store.pdp.payment.retry")}</button>
      </div>
    );
  }

  // A merchant's saved Sandbox/Live choices are separate from the verified
  // ability to accept money. Always show the selected choices when the
  // server has confirmed them; never label them "Accepted" or initiate a
  // checkout based on the informational selected_rails projection.
  // No stale payment method is advertised during the initial or background check.
  if (isChecking || !resolved) {
    if (!mounted) return null;
    // Reserve the row's height while the check runs. This used to render a
    // screen-reader-only string and nothing else, so the row was a hole in the
    // page and filling it pushed everything below it down (measured on the
    // served page 2026-12-21). The placeholders are empty outlines: they assert
    // nothing, carry no rail name, and are not announced, indexed or read, so a
    // stale rail is still never advertised while the authority is checked.
    return (
      <div role="status" data-testid="pdp-payment-state" data-state="checking" className="mt-3 space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5" aria-hidden="true">
          <span className="inline-flex h-[18px] w-[76px] items-center rounded-full border border-border/50" />
          <span className="inline-flex h-[18px] w-[68px] items-center rounded-full border border-border/50" />
          <span className="inline-flex h-[18px] w-[84px] items-center rounded-full border border-border/50" />
        </div>
        <span className="sr-only">{t("store.pdp.payment.checking")}</span>
      </div>
    );
  }

  if (isPowerUp && resolved.rails.includes("hitpay")) {
    return (
      <div className="mt-3 flex items-center gap-1.5 text-[11px] font-medium text-amber-300" data-testid="pdp-payment-chips">
        <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1">
          {t("store.pdp.payment.secureHitpay")}
        </span>
      </div>
    );
  }

  // The resolver intersects global, domain, and per-product restrictions.
  const checkoutReady = !isPaused && resolved.rails.length > 0;
  const displayed = checkoutReady ? resolved.rails : (resolved.selected_rails ?? resolved.rails);
  const selections = (
    [
      ["hitpay", "HitPay (Card/FPX)", "border-border bg-transparent text-pearl/80"],
      ["duitnow", "DuitNow QR", "border-border bg-transparent text-pearl/80"],
      ["whatsapp", "WhatsApp Order", "border-border bg-transparent text-pearl/80"],
    ] as const
  ).filter(([rail]) => displayed.includes(rail));

  if (selections.length === 0) {
    return <p role="status" data-testid="pdp-payment-state" data-state="unavailable" className="mt-3 text-xs text-mist">{t("store.pdp.payment.noneSelected")}</p>;
  }

  return (
    <div role="status" className="mt-3 space-y-1.5 text-[10px] font-semibold uppercase tracking-wider text-mist"
      data-testid="pdp-payment-chips" data-state={checkoutReady ? "ready" : "selected"}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[9px] text-pearl/60 uppercase tracking-widest mr-1">
          {checkoutReady ? t("store.pdp.payment.accepted") : t("store.pdp.payment.methods")}
        </span>
        {selections.map(([rail, label, tone]) => (
          <span key={rail} className={`inline-flex items-center rounded-full border px-2 py-0.5 ${tone}`}>
            {label}
          </span>
        ))}
      </div>
      {!checkoutReady && <p className="normal-case font-normal tracking-normal text-[11px] text-mist">
        Selected for this product. Checkout verifies availability before any payment.
      </p>}
    </div>
  );
}

export function ProductDetail({ slug, source, mode, initialProduct, initialRails }: ProductDetailProps) {
  const { user, authConfirmed, actorRevision } = useAuth();
  return <ProductDetailForActor key={`${authConfirmed ? user?.id ?? "guest" : "pending"}:${actorRevision}`}
    slug={slug} source={source} mode={mode} initialProduct={initialProduct} initialRails={initialRails} />;
}

function ProductDetailForActor({ slug, source, mode, initialProduct, initialRails }: ProductDetailProps) {
  const { t, locale, dir } = useI18n();
  const { data, isLoading, isError, error, refetch, isFetching } = useStorefrontProduct(source, slug, initialProduct);
  const earlyAccessPromoEnabled = useFeatureFlag("store_early_access_promo").enabled;
  const product = data?.product;
  // Browser agents see reversible product-page actions only after live data has rendered.
  useEffect(() => {
    if (mode === "sandbox" || !product?.id || typeof document === "undefined") return;
    return registerProductWebMcpTools(document);
  }, [mode, product?.id, slug]);
  const reviews = useMemo(() => data?.reviews ?? [], [data?.reviews]);
  const related = (data as any)?.related ?? [];
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user, authConfirmed } = useAuth();
  // One rail subscription for the whole PDP: the chips and the custom-size CTA
  // read the same state, and the product listener keeps an open page current.
  const rails = useRealtimePaymentMethods({ domain: "store", productId: product?.id });
  const resolveRails = useServerFn(getResolvedCheckoutRails);
  const productRailsQuery = useQuery({
    queryKey: ["product-checkout-rails", "store", product?.id],
    queryFn: () => resolveRails({ data: { domain: "store", items: [{ product_id: product!.id, quantity: 1 }] } }),
    enabled: Boolean(product?.id),
    retry: false,
    throwOnError: false,
    meta: { errorToastHandledLocally: true },
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: false,
  });
  // The document's rails are the value for this page load. They are shown from
  // the first paint and kept until the client's own read has SUCCEEDED once -
  // including while that first read is in flight and if it fails, because a
  // failed read is not a reason to retract a value the server confirmed for this
  // very request. Retracting it there is the show-then-withdraw this row is
  // being fixed to stop doing.
  //
  // Once the client has its own successful read, the rule is exactly today's:
  // blank while a later refetch runs, blank on error, fail closed.
  //
  // Disagreement rule (the one real race in this change): the client calls the
  // same resolver with the same inputs, so agreement is the normal case and
  // nothing on screen moves. If the two DO disagree, the newer read wins and the
  // row repaints, because a rail the authority has withdrawn must not stay on
  // screen. That is the only case in which the rendered rails may change under a
  // buyer, and it is the fail-closed rule, not a second computation.
  const ssrRails = useRef<ResolvedCheckoutRails | null>(initialRails ?? null);
  const clientRailsResolved = productRailsQuery.dataUpdatedAt > 0;
  const productRails = clientRailsResolved
    ? (productRailsQuery.isFetching || productRailsQuery.isError ? undefined : productRailsQuery.data)
    : (ssrRails.current ?? undefined);
  const getStoreContact = useServerFn(getStoreWhatsappNumber);
  const storeContact = useQuery({
    queryKey: ["store-whatsapp-number"],
    queryFn: () => getStoreContact(),
    enabled: Boolean(productRails?.rails.includes("whatsapp")),
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: false,
  });
  // Contact details come from the public store contact endpoint, not the
  // payment-method projection, which may return masked details.
  const waNumber = storeContact.data?.whatsapp_number?.trim() ?? "";
  const waDigits = /^\+?[0-9]{8,16}$/.test(waNumber) ? waNumber.replace(/^\+/, "") : null;
  const canWhatsApp = Boolean(waDigits && waDigits.length >= 8 && productRails?.rails.includes("whatsapp"));
  const inputConfig = product?.customer_input_schema ?? null;
  // FR-A01/FR-A06 — kind and price policy are product configuration, never slug
  // checks. `StorefrontProduct` narrows `product_kind` to the two legacy kinds,
  // so the widened catalogue value is read off the row directly.
  const kind = (product as { product_kind?: string | null } | undefined)?.product_kind ?? null;
  const isDigitalDownload = kind === "digital_download";
  const isExternalLink = kind === "external_link";
  const externalUrl =
    (product as { external_url?: string | null } | undefined)?.external_url ?? null;
  const isFreeLine =
    (product as { billing_model?: string | null } | undefined)?.billing_model === "free";
  // FR-D03 — a free PHYSICAL line requires a shipping address; a free digital
  // (or external) line does not. "Physical" is the default when the kind is
  // absent (legacy rows), matching the catalogue's default capability set.
  const freeNeedsShipping =
    isFreeLine && kind !== "digital_download" && kind !== "external_link" && kind !== "power_up";
  // The jersey preset is identified by its published input config (its mode
  // field), not by slug — so a future product with generic inputs never picks
  // up jersey styling or the jersey-only founding-campaign surface.
  const isObsidianPreset = !!inputConfig?.fields?.some(
    (field) => field.id === "personalization_mode",
  );
  const draftKey = authConfirmed && inputConfig?.enabled && product?.id
    ? personalizationDraftKey(user?.id ?? null, product.id, inputConfig.revision) : null;
  const [variantId, setVariantId] = useState<string | null>(null);
  // Kit package the shopper tapped before choosing a size. Package and size are
  // separate choices: tapping a package must NOT silently pick that package's first
  // size (XS). It only moves the quote/summary/artwork to the package.
  const [packageCode, setPackageCode] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [inputDraft, setInputDraft] = useState<{ key: string | null; values: Record<string, string> }>({ key: null, values: {} });
  const inputValues = draftKey && inputDraft.key === draftKey ? inputDraft.values : EMPTY_INPUT_VALUES;
  const [settledDraft, setSettledDraft] = useState<{ key: string | null; values: Record<string, string> }>({ key: null, values: {} });
  useEffect(() => {
    if (!draftKey) return;
    let values: Record<string, string> = {};
    let restoredVariant: string | null = null;
    let restoredQuantity = 1;
    try {
      const raw = window.sessionStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          const savedValues = parsed.version === 1 ? parsed.values : parsed;
          values = Object.fromEntries(Object.entries(savedValues ?? {}).filter(([key, value]) =>
            inputConfig?.fields.some((field) => field.id === key) && typeof value === "string" && value.length <= 80,
          )) as Record<string, string>;
          if (parsed.version === 1) {
            restoredVariant = product?.product_variants?.find((variant) => variant.id === parsed.variant_id)?.id ?? null;
            if (Number.isInteger(parsed.quantity) && parsed.quantity >= 1 && parsed.quantity <= 20) restoredQuantity = parsed.quantity;
          }
        }
      }
    } catch { /* Restricted storage leaves a fresh, still-valid form. */ }
    setInputDraft({ key: draftKey, values });
    // R166: Preserve explicit ?variant=<uuid> ad-landing query param over stale draft variant
    const urlVariant =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("variant") : null;
    const hasValidUrlVariant =
      Boolean(urlVariant) && Boolean(product?.product_variants?.some((v) => v.id === urlVariant));
    if (!hasValidUrlVariant) {
      setVariantId(restoredVariant);
    }
    setQty(restoredQuantity);
  }, [draftKey]);
  useEffect(() => {
    if (!draftKey || inputDraft.key !== draftKey) return;
    try { window.sessionStorage.setItem(draftKey, JSON.stringify({ version: 1, values: inputDraft.values,
      variant_id: variantId, quantity: qty })); }
    catch { /* The current in-memory form still works for a signed-in buyer. */ }
  }, [draftKey, inputDraft, variantId, qty]);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettledDraft({ key: draftKey, values: inputValues }), 450);
    return () => window.clearTimeout(timer);
  }, [draftKey, inputValues]);
  const validInputs = useMemo(() => {
    if (!inputConfig?.enabled) return null;
    try { return canonicalizeProductInputs(inputConfig, inputValues); }
    catch { return null; }
  }, [inputConfig, inputValues]);
  const settledInputs = useMemo(() => {
    if (!inputConfig?.enabled || settledDraft.key !== draftKey) return null;
    try { return canonicalizeProductInputs(inputConfig, settledDraft.values); }
    catch { return null; }
  }, [inputConfig, settledDraft, draftKey]);
  const extrasFn = useServerFn(getProductExtras);
  const bundleFn = useServerFn(getBundleForProduct);
  const addBundle = useServerFn(addBundleToCart);
  const campaignStatusFn = useServerFn(getFoundingPlayerCampaignStatus);
  const { reduced } = useMotionPreference();
  const badgeEnabled = useBadgeSettings();
  const badgeDebug = useBadgeDebug();

  const [activeImage, setActiveImage] = useState<string | null>(null);
  // 'video' → show video in hero frame; else fall through to spin/image logic.
  const [mediaFocus, setMediaFocus] = useState<"video" | null>(null);
  const [added, setAdded] = useState(false);
  const [kitEditing, setKitEditing] = useState(false);
  const [shareState, setShareState] = useState<"idle" | "copied" | "manual" | "error">("idle");
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  // Auto-reset the share confirmation. This hook MUST sit above the early
  // returns (loading / error / empty) below — when it lived after them, the
  // loading render ran fewer hooks than the loaded render, throwing "Rendered
  // more hooks than during the previous render" and crashing the PDP on
  // client-side navigation.
  useEffect(() => {
    if (shareState === "idle") return;
    const timeout = window.setTimeout(() => setShareState("idle"), 2200);
    return () => window.clearTimeout(timeout);
  }, [shareState]);
  // Guests never touch the size picker, so `selected` silently fell back to
  // variants[0] — a shopper could check out with the wrong size. Track whether
  // a size still needs choosing and flash the picker instead of proceeding.
  const [needSize, setNeedSize] = useState(false);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const sizeGuideTriggerRef = useRef<HTMLButtonElement | null>(null);
  const sizeSectionRef = useRef<HTMLDivElement | null>(null);
  // Desktop had no sticky buy bar (it was mobile-only), so scrolling past the
  // buy box left no add-to-cart on screen. Watch the inline desktop CTA and
  // reveal the sticky bar on desktop once it scrolls out of view.
  const inlineCtaRef = useRef<HTMLDivElement | null>(null);
  const [inlineCtaOut, setInlineCtaOut] = useState(false);
  const pdpRootRef = useRef<HTMLDivElement | null>(null);
  const [stickyBarNode, setStickyBarNode] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const root = pdpRootRef.current;
    if (!root || !stickyBarNode) return;
    // Publish on <html>, not the PDP root: the storefront footer
    // (CommerceSupportFooter in __root.tsx) renders OUTSIDE the PDP root but
    // pads itself with var(--pdp-buy-bar-height,0px), so a root-scoped
    // variable never reached it and the sticky buy bar covered the last row
    // of footer links at max scroll. The PDP root's own
    // pb-[calc(...var(--pdp-buy-bar-height,9rem)...)] inherits from <html>
    // just the same.
    const target = document.documentElement.style;
    const measure = () => publishPdpBuyBarHeight(stickyBarNode, target);
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(stickyBarNode);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      releasePdpBuyBarHeight(target);
    };
  }, [stickyBarNode, kitEditing, inlineCtaOut]);
  useEffect(() => {
    const el = inlineCtaRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setInlineCtaOut(!e.isIntersecting), {
      rootMargin: "-8px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [autoApplied, setAutoApplied] = useState(false);
  // T031 — the free-claim rail's own surface. A signed-out visitor (and any
  // free PHYSICAL line, which still needs an address) collects its details
  // here; the claim itself never touches the cart or HitPay.
  const [freeClaimOpen, setFreeClaimOpen] = useState(false);
  // WCAG 2.4.3 / ARIA modal dialog: focus moves in on open, Tab is trapped,
  // Escape closes, focus returns to the "Get it free" trigger.
  const freeClaimDialogRef = useRef<HTMLDivElement>(null);
  useDialogA11y(freeClaimOpen, freeClaimDialogRef, () => setFreeClaimOpen(false));
  const [freeClaimEmail, setFreeClaimEmail] = useState("");
  const [freeClaimError, setFreeClaimError] = useState<string | null>(null);
  const [freeClaimShipping, setFreeClaimShipping] = useState({
    name: "",
    phone: "",
    address: "",
    city: "",
    postcode: "",
    country: "MY",
  });

  // T-014-040/041/042 — support chat-first entry.
  // `supportOpen` mounts the inline chat; `supportContext` is what we hand it.
  // A guest is sent to /login with THIS PDP as the return route (plus the order
  // hint if one is in the URL), so the context survives the auth boundary —
  // the single most common way a support entry point becomes decorative.
  const supportUserId = useUserId();
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportContext, setSupportContext] = useState<{
    slug: string | null;
    orderId: string | null;
  }>({ slug: null, orderId: null });

  const openSupport = () => {
    // The order hint is whatever the shopper already had in their URL. It is a
    // HINT for the thread body, never proof of ownership — the server re-checks.
    const orderHint =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("order")
        : null;

    if (!authConfirmed || supportUserId === undefined) return; // auth still hydrating

    if (!supportUserId) {
      if (source === "live") {
        try { markPersonalizationLoginReturn(draftKey, window.sessionStorage); }
        catch { /* Support remains available when browser storage is denied. */ }
      }
      const returnTo = `/product/${slug}${orderHint ? `?order=${encodeURIComponent(orderHint)}` : ""}`;
      navigate({ to: "/login", search: { redirect: returnTo } as never });
      return;
    }
    setSupportContext({ slug, orderId: orderHint });
    setSupportOpen(true);
  };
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
    retry: false,
    // Never let a 401/edge failure escape as an unhandled Response error —
    // extras are purely additive, so degrade to "no extras".
    queryFn: () =>
      extrasFn({ data: { product_id: product!.id, reviewer_ids: reviewerIds } }).catch(
        () => ({}) as any,
      ),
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
    enabled: source === "live" && isObsidianPreset,
    staleTime: 60_000,
    queryFn: () => campaignStatusFn(),
  });

  const addFlow = useAddToCartFlow({ source, mode, user, navigate, qc });
  const addBundleMut = useMutation({
    mutationFn: (bundleId: string) => addBundle({ data: { bundle_id: bundleId } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cart"] });
    },
  });

  // ONE AUTHORITATIVE PRICE. Every price the shopper reads on this page — the
  // headline, the package cards, the inline CTA and the sticky Buy Now — must
  // be the number the server will actually charge. The commerce quote engine
  // (membership tier + expiry, volume tiers, bundles, promos, deterministic
  // best-of selection) is that authority, resolved here for the exact variant
  // and quantity in play. The browser never invents or forwards a price.
  //
  // DEF-06 single source of truth: `variants` is sorted ONCE here (above every
  // early return, via useMemo) into canonical apparel order. Both the quoted
  // variant fallback AND the `selected` fallback below derive from this same
  // array, so the initial quote can never disagree with the initial selection
  // (e.g. quoted XL vs selected S) before explicit user choice.
  const variants = useMemo(() => {
    const raw = data?.product?.product_variants ?? [];
    return raw.slice().sort((a, b) => {
      const ai = APPAREL_ORDER[(a.size ?? "").toUpperCase()] ?? 99;
      const bi = APPAREL_ORDER[(b.size ?? "").toUpperCase()] ?? 99;
      return ai - bi;
    });
  }, [data?.product?.product_variants]);
  // Quantity-break ladder (e.g. 1 / 2 / 3 piece): resolved against real variants
  // so the advertised tier price is exactly the price checkout charges. When it
  // resolves, the tier cards replace the plain variant pills below.
  // Product-level returns-line opt-out (owner has not confirmed a returns
  // policy for this product): metadata.returns_promise === false hides the
  // 14-day trust item on this PDP only.
  const hideReturnsPromise = (data?.product as { metadata?: { returns_promise?: unknown } } | undefined)
    ?.metadata?.returns_promise === false;
  const quantityBreaks = useMemo(
    () => resolveQuantityBreaks(data?.product?.metadata, variants, data?.product?.price_cents ?? 0),
    [data?.product?.metadata, data?.product?.price_cents, variants],
  );
  // Fallback (no explicit size yet): first variant of the tapped package; for a
  // quantity-break ladder the single-piece tier (qty 1) so the price on screen
  // is the entry price; else variants[0]. `selected` below derives from this
  // same value so the quote and the UI never disagree.
  // Default tier: the single-piece tier (qty 1), so the headline price and the
  // buy button match the price the advert shows. The badged multi-pack stays a
  // visible, one-tap option; it is simply no longer what a cold visitor lands
  // on. Flip this back to `quantityBreaks?.find((tier) => tier.badge)?.variantId`
  // to restore the badged-tier default.
  const defaultTierVariantId =
    (quantityBreaks?.find((tier) => tier.qty === 1) ?? quantityBreaks?.[0])?.variantId;
  const fallbackVariant =
    (packageCode ? variants.find((v) => v.product_packages?.code === packageCode) : undefined) ??
    (defaultTierVariantId ? variants.find((v) => v.id === defaultTierVariantId) : undefined) ??
    variants[0];
  // Quantity-break ladder: the default tier is the chosen variant until the
  // shopper taps a different tier. Without this the ATC gates on an explicit
  // pick and flashes a hidden size section (tier cards replace the size pills).
  useEffect(() => {
    if (!variantId && defaultTierVariantId) setVariantId(defaultTierVariantId);
  }, [variantId, defaultTierVariantId]);
  const quoteVariantId =
    variants.find((v) => v.id === variantId)?.id ??
    fallbackVariant?.id ??
    null;
  const quoteQty = Math.min(100, Math.max(1, qty));
  const effectiveQuote = useCommerceQuote(
    quoteVariantId ? { items: [{ variant_id: quoteVariantId, quantity: quoteQty,
      ...(inputConfig?.enabled && settledInputs ? { customization: {
        config_revision: inputConfig.revision, values: settledInputs,
      } } : {}),
    }] } : { items: [] },
    user?.id ?? null,
    !!quoteVariantId && (!inputConfig?.enabled || (authConfirmed && !!settledInputs)) &&
      !(inputConfig && !inputConfig.enabled),
    source,
  );



  // R163: Shopify-parity ?variant=<id> URL deep-link hydration (takes precedence over saved jersey size).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const vs = data?.product?.product_variants ?? [];
    if (variantId || vs.length === 0) return;
    const requestedVariant = new URLSearchParams(window.location.search).get("variant");
    if (!requestedVariant) return;
    const match = vs.find((v) => v.id === requestedVariant);
    if (match) {
      setVariantId(match.id);
      setAutoApplied(true);
    }
  }, [data?.product, variantId]);

  // Auto pre-select the saved jersey size once extras + product are ready
  // (R166b: never overwrite an explicit valid ?variant=<id> deep link).
  useEffect(() => {
    const size = extras.data?.jersey_size;
    const vs = data?.product?.product_variants ?? [];
    if (!size || variantId || autoApplied || vs.length === 0) return;
    // Multi-package kit: the package is chosen first, then the saved size is
    // applied by the package tap. Never pick a package for the shopper on load
    // (it made a signed-in session differ from an anonymous one).
    if (new Set(vs.map((v) => v.product_packages?.code).filter(Boolean)).size > 1) return;
    if (typeof window !== "undefined") {
      const requestedVariant = new URLSearchParams(window.location.search).get("variant");
      if (requestedVariant && vs.some((v) => v.id === requestedVariant)) return;
    }
    const match = vs.find(
      (v) =>
        (v.size ?? "").toUpperCase() === size.toUpperCase() &&
        isVariantPurchasable(v, { preorder: product?.preorder }),
    );
    if (match) {
      setVariantId(match.id);
      setAutoApplied(true);
    }
  }, [extras.data?.jersey_size, data?.product, product?.preorder, variantId, autoApplied]);

  // R163: Keep ?variant=<id> synced in the address bar for shareable Shopify-parity variant links.
  useEffect(() => {
    if (typeof window === "undefined" || source !== "live" || !variantId) return;
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get("variant") !== variantId) {
        // Never call window.history.replaceState here: the router patches it and
        // treats it as a navigation, which scroll-restores to the top on every
        // size/package tap. Go through the router with resetScroll:false instead.
        navigate({
          to: ".",
          search: ((prev: Record<string, unknown>) => ({ ...prev, variant: variantId })) as never,
          replace: true,
          resetScroll: false,
        });
      }
    } catch {
      /* noop */
    }
  }, [variantId, source, navigate]);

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
  const resolvedMedia = useMemo(() => resolveProductMedia(data?.product ?? {}, variantId ?? undefined), [data?.product, variantId]);
  const productImageUrls = useMemo(() => resolvedMedia.displayGallery.map(i => i.url), [resolvedMedia]);
  const explicitPackageCode =
    (variantId ? variants.find((v) => v.id === variantId)?.product_packages?.code : null) ?? packageCode;
  const packageSlideIndex = explicitPackageCode ? PACKAGE_SLIDE_INDEX[explicitPackageCode] : undefined;
  const packageSlideUrl =
    !resolvedMedia.variant && packageSlideIndex !== undefined
      ? (resolvedMedia.gallery[packageSlideIndex]?.url ?? null)
      : null;
  useEffect(() => {
    if (packageSlideUrl) { setActiveImage(packageSlideUrl); setMediaFocus(null); }
  }, [packageSlideUrl]);
  useEffect(() => {
    if (resolvedMedia.variant) { setActiveImage(resolvedMedia.variant); setMediaFocus(null); }
  }, [resolvedMedia.variant]);
  const hasProductVideo = typeof productVideoUrl === "string" && productVideoUrl.length > 0;
  useEffect(() => {
    if (mediaFocus === "video" && !hasProductVideo) {
      setMediaFocus(null);
    }
    // T-014-020: deliberately NO auto-focus of the video here. The previous
    // `else if (mediaFocus === null && hasProductVideo && primary_media === 'video')`
    // branch set mediaFocus='video' on mount, which is the "video locks the
    // hero" defect FD-2 names: the first painted frame became a video player and
    // the four stills sat behind it. `primary_media` is now expressed by the
    // video thumb's presence, and the still heroes by default.
    if (activeImage && !productImageUrls.includes(activeImage)) {
      setActiveImage(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasProductVideo, activeImage, productImageUrls]);

  // Internal funnel events include preview and digital products; advertising
  // ViewContent must use a real, live, feed-addressable variant instead.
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
  const commerceViewTrackedFor = useRef<string | null>(null);
  const catalogViewId = catalogVariantItemId(product?.id, quoteVariantId);
  useEffect(() => {
    if (!product?.id || !catalogViewId || source !== "live" || mode !== "real") return;
    // R166: If URL specifies ?variant=<id> matching one of this product's variants,
    // wait until variant selection has settled on it before firing ViewContent.
    if (typeof window !== "undefined") {
      const urlVariant = new URLSearchParams(window.location.search).get("variant");
      if (urlVariant && Array.isArray(variants) && variants.some((v: any) => v.id === urlVariant) && quoteVariantId !== urlVariant) {
        return;
      }
    }
    if (commerceViewTrackedFor.current === catalogViewId) return;
    commerceViewTrackedFor.current = catalogViewId;
    trackViewItem({
      item_id: catalogViewId,
      item_name: product.title,
      price: product.price_cents / 100,
      quantity: 1,
      currency: product.currency,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id, catalogViewId, quoteVariantId, source, mode]);

  if (isLoading) {
    return (
      <div
        data-testid="pdp-loading"
        role="status"
        aria-busy="true"
        aria-label={t("store.product.loading")}
        className="mx-auto max-w-6xl px-5 py-12 motion-reduce:animate-none"
      >
        <div className="grid gap-8 md:grid-cols-2">
          {/* Loading skeleton reserves the exact gallery hero geometry
              (aspect-square, rounded-3xl): the loaded gallery must not move
              layout. See pdp-media-geometry contract test. */}
          <div className="aspect-square animate-pulse rounded-3xl border border-border/40 bg-card/40 motion-reduce:animate-none" />
          <div className="space-y-4">
            <div className="h-6 w-1/3 animate-pulse rounded-lg bg-card/60 motion-reduce:animate-none" />
            <div className="h-10 w-3/4 animate-pulse rounded-lg bg-card/60 motion-reduce:animate-none" />
            <div className="h-24 w-full animate-pulse rounded-2xl bg-card/40 motion-reduce:animate-none" />
            <div className="h-12 w-full animate-pulse rounded-full bg-card/50 motion-reduce:animate-none" />
          </div>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div
        role="alert"
        data-testid="pdp-failed"
        className="mx-auto max-w-md px-5 py-20 text-center"
      >
        <div data-testid="pdp-error">
          <p className="font-display text-lg font-bold text-pearl">{t("store.loadError")}</p>
          <p className="mt-2 text-xs text-mist">{(error as Error)?.message ?? t("store.loadErrorBody")}</p>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="mt-5 inline-flex items-center gap-2 rounded-full bg-gradient-gold px-5 py-2.5 text-xs font-bold uppercase tracking-[0.18em] text-onyx shadow-md transition hover:opacity-95 disabled:opacity-60"
          >
            {isFetching ? t("common.retrying") : t("common.retry")}
          </button>
        </div>
      </div>
    );
  }

  if (!product) {
    const backHref = source === "live" ? "/store" : "/admin/store/preview";
    return (
      <div
        data-testid="pdp-empty"
        className="mx-auto max-w-md px-5 py-20 text-center"
      >
        <p className="font-display text-lg font-bold text-pearl">{t("store.pdp.notFound")}</p>
        <p className="mt-2 text-xs text-mist">{t("store.pdp.notFoundBody")}</p>
        <Link
          to={backHref as any}
          className="mt-5 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-5 py-2 text-[11px] font-semibold uppercase tracking-[0.22em] text-gold hover:bg-gold/20"
        >
          {t("store.backToStore")}
        </Link>
      </div>
    );
  }

  const images = resolvedMedia.displayGallery;
  // Single source of truth: `variants` is the sorted useMemo declared above the
  // early returns. `selected` shares its fallback (variants[0]) with
  // `quoteVariantId`, so quote and UI start on the same variant.
  const selected = variants.find((v) => v.id === variantId) ?? fallbackVariant;
  // Only proceed to cart/checkout once a size is explicitly chosen (when the
  // product actually has multiple sizes). Otherwise flash the size picker and
  // scroll it into view instead of silently buying variants[0].
  const ensureSizeChosen = () => {
    if (!variantId && variants.length > 1) {
      setNeedSize(true);
      sizeSectionRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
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
  // Availability reads SELLABLE units (`available` = stock - reserved), not
  // on-hand `stock`. Reserved units belong to other shoppers' pending orders,
  // so `stock > 0` advertised variants the reservation guard would refuse.
  const isPurchasable = isVariantPurchasable(selected, { preorder: isPreorder });
  const isFullyOutOfStock = isProductSoldOut(variants, { preorder: isPreorder });
  const price = selected?.price_cents ?? product.price_cents;
  // A free line has price 0 by definition; its CTA is "Get it free", so the
  // price>0 gate must not disable it. Everything else keeps the exact gate.
  const priceReady = isFreeLine || (Number.isFinite(price) && price > 0);
  // Server-resolved effective money for the selected variant × quantity.
  // `merchandise_total_cents` excludes shipping, so it is exactly what the goods
  // cost after every entitlement the server decided to apply.
  const purchasedQuoteLines = effectiveQuote.data?.lines?.filter((line) => !line.gift_offer_id) ?? [];
  const quoted =
    effectiveQuote.data &&
    effectiveQuote.data.currency?.toUpperCase() === (product.currency ?? "MYR").toUpperCase() &&
    // Guard against a stale quote for a different variant/quantity.
    purchasedQuoteLines.length === 1 &&
    purchasedQuoteLines[0]?.variant_id === quoteVariantId &&
    purchasedQuoteLines[0]?.quantity === quoteQty &&
    (!inputConfig?.enabled || (validInputs !== null &&
      quoteCustomizationMatches(purchasedQuoteLines[0]?.customization,
        inputConfig.revision, validInputs)))
      ? effectiveQuote.data
      : null;
  const configuredPurchaseReady =
    !(inputConfig && !inputConfig.enabled) &&
    (!inputConfig?.enabled || !!(authConfirmed && draftKey && inputDraft.key === draftKey && validInputs && quoted));
  // Incomplete kit keeps the CTA tappable so it can guide the shopper to the
  // missing field instead of sitting disabled with no reason.
  const kitIncomplete = !!inputConfig?.enabled && authConfirmed && !validInputs;
  const kitPersonalized = !!validInputs && Object.keys(validInputs).length > 0 &&
    validInputs.personalization_mode !== "standard";
  const kitQuoteError = inputConfig?.enabled && validInputs && !quoted && effectiveQuote.isError
    ? addToCartErrorMessage(effectiveQuote.error)
      .replace("Could not add this item to your bag. Please try again.", "We couldn't confirm the kit price.")
    : null;
  // A26: Size, printed details and server quote are separate prerequisites.
  // This only guides the UI; ensureSizeChosen + canonicalizeProductInputs +
  // matching server quote still gate every cart addition.
  const selectionAttention = productSelectionAttention({
    variantCount: variants.length, variantId,
    kitEnabled: !!inputConfig?.enabled,
    hasPrintingMode: !!inputConfig?.fields.some((field) => field.id === "personalization_mode"),
    values: inputValues, inputsValid: !!validInputs, quoteFailed: !!kitQuoteError,
  });
  const retryKitQuote = selectionAttention === "quote";
  // The sticky CTA is disabled while the server is still pricing the configured
  // kit, but it kept reading "Buy now · MYR 35.00" — the base price, not the one
  // it will charge (MYR 31.50 once the kit quote resolved on a real walk). Name
  // the wait and withhold the stale figure.
  const kitPriceChecking = !!inputConfig?.enabled && !!validInputs && !quoted && !kitQuoteError;
  const priceResolving = !priceReady || addFlow.isPending || kitPriceChecking;
  const missingSize = selectionAttention === "size";
  const canGuideToSize = missingSize &&
    variants.some((v) => isVariantPurchasable(v, { preorder: isPreorder }));
  const kitCtaLabel = selectionAttention === "size" ? t("store.product.selectSizeRequired")
    : selectionAttention === "printing" ? t("store.pdp.personalization.choosePrinting")
    : selectionAttention === "name" ? t("store.pdp.personalization.enterPrintedName")
    : selectionAttention === "number" ? t("store.pdp.personalization.enterShirtNumber")
    : retryKitQuote ? t("common.retry")
    : t("store.pdp.personalization.finishCustomization");
  // F-012 — account-bound lines (power-ups) refuse a guest quote. That is an
  // expected state: keep the list price on screen and turn the CTA into
  // "Sign in to buy" that returns to this PDP after login.
  const signInToBuy =
    source === "live" && authConfirmed && !user &&
    (kind === "power_up" ||
      (effectiveQuote.isError && parseQuoteRefusal(effectiveQuote.error) === "QUOTE_SIGN_IN_REQUIRED"));
  // Only the server quote may decide whether this account has the required tier.
  const quoteError: unknown = effectiveQuote.error;
  const quoteErrorMessage = quoteError instanceof Error ? quoteError.message :
    typeof quoteError === "string" ? quoteError : "";
  const membershipRequired = source === "live" && authConfirmed && effectiveQuote.isError &&
    quoteErrorMessage.includes("QUOTE_MEMBERSHIP_REQUIRED");
  const goToMemberships = () => navigate({ to: "/memberships" });
  const goSignInToBuy = () => {
    try { markPersonalizationLoginReturn(draftKey, window.sessionStorage); }
    catch { /* storage denied — the redirect still returns here */ }
    navigate({ to: "/login", search: { redirect: `/product/${slug}` } as never });
  };
  const payableGoodsCents = quoted ? quoted.merchandise_total_cents : price * quoteQty;
  const publicGoodsCents = quoted ? quoted.base_subtotal_cents : price * quoteQty;
  const goodsSavedCents = Math.max(0, publicGoodsCents - payableGoodsCents);
  const selectedPricePresentation = resolvePdpPricePresentation(price, quoted, quoteQty);
  const effectiveUnitCents = selectedPricePresentation.unitPriceCents;
  // Single naming authority shared with the cart/checkout summary.
  const appliedBenefit = dominantBenefit(quoted);
  const appliedBenefitLabelKey = dominantBenefitLabelKey(quoted);
  const displayTitle = cleanImportedProductTitle(product.title) || product.title;
  const i18nDescription = locale !== "en"
    ? (product as { metadata?: { description_i18n?: Record<string, unknown> } }).metadata?.description_i18n?.[locale]
    : null;
  const productCopy = parseProductCopy(
    typeof i18nDescription === "string" && i18nDescription.trim() ? i18nDescription : product.description,
  );
  const cartHref = source === "live" ? "/cart" : "/admin/store/preview/cart";
  const primaryImageUrl = packageSlideUrl ?? images[0]?.url ?? "";
  const canonicalUrl = `https://ilwirsports.app/product/${product.slug}`;
  const shareCaption = t("store.share.caption", {
    title: displayTitle,
    hook: firstDescriptionSentence(product.description),
    price: priceReady
      ? `${product.currency.toUpperCase()} ${(price / 100).toFixed(2)}`
      : t("store.share.pricePending"),
  });
  const manualShareText = `${shareCaption}\n${canonicalUrl}`;
  const handleShare = async () => {
    // Native app shell first: the Capacitor share plugin opens the real
    // SYSTEM share sheet (WhatsApp appears as a target only if installed —
    // never hardcode app assumptions). Cancel returns to the PDP silently;
    // no fake "Shared!" toast.
    try {
      const { Capacitor } = await import("@capacitor/core");
      if (Capacitor.isNativePlatform()) {
        const { Share } = await import("@capacitor/share");
        await Share.share({
          title: displayTitle,
          text: shareCaption,
          url: canonicalUrl,
          dialogTitle: displayTitle,
        });
        trackShareEvent("share_clicked", {
          channel: "product",
          ok: true,
          product_id: product.id,
          slug: product.slug,
        });
        return;
      }
    } catch (shareError) {
      if (shareError instanceof Error && /cancel/i.test(shareError.message ?? "")) return;
      if (shareError instanceof Error && shareError.name === "AbortError") return;
    }
    setShareSheetOpen(true);
  };
  const hasSpin = Array.isArray(product.spin_frames) && product.spin_frames.length > 1;
  const handleConfirmedAdd = () => {
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1600);
    // Preserve the existing one-per-session upsell after the shared add flow
    // has confirmed the cart mutation.
    try {
      if (typeof window === "undefined") return;
      if (sessionStorage.getItem("ilwir_upsell_seen") === "1") return;
      const up = (product as any)?.upsell_product_id;
      if (!up) return;
      sessionStorage.setItem("ilwir_upsell_seen", "1");
      void import("@/lib/store-public.functions").then(async () => {
        try {
          const browserClient = (await import("@/integrations/supabase/client")).supabase;
          // Public catalogue contract (migration 20260907040000): the browser
          // holds the anon key and has no access to the raw products table.
          const { data: seo } = await browserClient
            .from("store_public_products")
            .select("id, slug, title, price_cents, currency")
            .eq("id", up)
            .maybeSingle();
          // A view column is nullable by construction. An upsell card without an
          // id, slug, title or price is not an upsell card — skip it rather
          // than render a dead tile.
          // 021 FR-007 — a QA fixture is never offered as an upsell.
          const { isPublicCatalogueEligible } = await import("@/lib/store-public-catalogue-eligibility");
          if (seo && seo.id && seo.slug && seo.title && seo.price_cents != null && isPublicCatalogueEligible(seo)) {
            const { data: upsellImages } = await browserClient
              .from("store_public_product_images")
              .select("url, position")
              .eq("product_id", up);
            const image =
              (upsellImages ?? [])
                .slice()
                .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0))[0]?.url ?? null;
            setUpsell({
              id: seo.id,
              slug: seo.slug,
              title: seo.title,
              image_url: image,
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
  };
  // T031 — submit the free claim. A guest must give a valid email; a free
  // physical line must give an address. Failure renders the rail's SAFE copy
  // (never raw DB text) and re-opens the panel so the shopper can retry.
  const submitFreeClaim = async () => {
    if (!selected) return;
    const email = freeClaimEmail.trim();
    if (!user && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setFreeClaimOpen(true);
      setFreeClaimError(t("store.pdp.freeClaimEmailInvalid"));
      return;
    }
    if (freeNeedsShipping) {
      const s = freeClaimShipping;
      if (!s.name.trim() || !s.address.trim() || !s.city.trim() || !s.postcode.trim()) {
        setFreeClaimOpen(true);
        setFreeClaimError(t("store.pdp.freeClaimAddressRequired"));
        return;
      }
    }
    setFreeClaimError(null);
    const result = await addFlow.claimFree({
      productId: product.id,
      variantId: selected.id,
      slug,
      itemName: product.title,
      email: user ? null : email,
      shipping: freeNeedsShipping
        ? {
            name: freeClaimShipping.name.trim(),
            phone: freeClaimShipping.phone.trim(),
            address: freeClaimShipping.address.trim(),
            city: freeClaimShipping.city.trim(),
            postcode: freeClaimShipping.postcode.trim(),
            country: freeClaimShipping.country.trim() || "MY",
          }
        : null,
    });
    if (result?.status === "claimed") {
      setFreeClaimOpen(false);
    } else if (result?.status === "failed") {
      setFreeClaimOpen(true);
      setFreeClaimError(result.message);
    }
  };

  // `express` = "Buy it now": add the chosen quantity, then go to the BAG (cart)
  // — not straight to checkout. The buyer reviews there, can edit/remove or add a
  // promo, then taps checkout. (Shopify/Shopee both land Buy-Now in the bag for
  // the same reason.) Otherwise "Add to bag": add and stay, with the fly
  // animation + upsell. Preorder also routes to the bag for the same review step.
  const addSelected = (button: HTMLElement, opts?: { express?: boolean }) => {
    // A tap that lands while a previous add is still in flight must be refused,
    // not queued. Two impatient taps on a real PDP walk became quantity 2 and
    // MYR 70.00 (2026-12-15). The CTA is disabled during that wait, but the
    // quantity stepper and any future call site are not, so the refusal lives
    // in the handler itself.
    if (addFlow.isPending) return;
    if (!selected || !ensureSizeChosen()) return;
    if (retryKitQuote) {
      // A quote error is a retry action, NEVER an invitation to use a guessed
      // price or append a stale customization to the cart.
      void effectiveQuote.refetch();
      return;
    }
    if (inputConfig?.enabled && (!validInputs || !quoted)) {
      const kit = document.getElementById("kit-personalization");
      kit?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
      const q = (sel: string) => kit?.querySelector<HTMLElement>(sel) ?? null;
      const modeChosen = !!q('[role="group"] [aria-pressed="true"]');
      const emptyField = [q("#kit-printed-name"), q("#kit-player-number")]
        .find((el) => el instanceof HTMLInputElement && !el.value) ?? null;
      const target = q('[aria-invalid="true"]') ??
        (!modeChosen ? q('[role="group"] button') : null) ??
        emptyField ?? q('[data-testid="kit-price"] button');
      target?.focus({ preventScroll: true });
      return;
    }
    // Free claims also honour required personalization. Never skip the
    // published input contract merely because no payment is collected.
    // T031 — free lines bypass the paid cart and payment rail.
    if (isFreeLine) {
      if (!user || freeNeedsShipping) {
        setFreeClaimError(null);
        setFreeClaimOpen(true);
        return;
      }
      void submitFreeClaim();
      return;
    }
    const express = opts?.express || isPreorder;
    void addFlow
      .addVariant({
        variantId: selected.id,
        slug,
        fromRect: button.getBoundingClientRect(),
        imageUrl: primaryImageUrl || null,
        placement: "pdp",
        productId: product.id,
        itemName: product.title,
        price: (selected.price_cents ?? product.price_cents) / 100,
        currency: product.currency,
        quantity: qty,
        ...(inputConfig?.enabled && validInputs ? { customization: {
          config_revision: inputConfig.revision, values: validInputs,
        } } : {}),
      })
      .then((result) => {
        if (result?.status === "added") {
          if (express) {
            navigate({ to: cartHref as any });
          } else {
            handleConfirmedAdd();
          }
        }
      })
      .catch(() => undefined);
  };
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
  // T-014-020 (FD-2): a high-quality STILL is the discoverable hero, and video
  // must never LOCK it. Two rules:
  //   1. The hero is a still unless the user explicitly chooses the video.
  //   2. A video-ONLY product still heroes the video, so the frame is never an
  //      empty box (the task's explicit negative control).
  // The admin's `primary_media = 'video'` intent is honoured by the video thumb
  // being present and first in the rail, not by pre-empting the merchandise.
  const showVideoHero = hasVideo && (mediaFocus === "video" || images.length === 0);

  // === Admin-authored metadata (benefits / limited / seo) — fail silently ===
  const meta: any = product.metadata ?? {};
  // Digital download details. The asset itself is private (FR-C01); only the
  // human-facing format/size are ever shown, and only when the row carries them
  // (metadata today, the asset embed once the catalogue surfaces it).
  const digitalAsset =
    (product as { digital_asset?: { mime?: string | null; bytes?: number | null } | null })
      .digital_asset ?? null;
  const digitalFormat: string | null =
    (typeof meta.format === "string" && meta.format.trim()) ||
    (typeof meta.file_format === "string" && meta.file_format.trim()) ||
    (typeof digitalAsset?.mime === "string" && digitalAsset.mime) ||
    null;
  const digitalSize: string | null =
    (typeof meta.file_size === "string" && meta.file_size.trim()) ||
    (typeof meta.size === "string" && meta.size.trim()) ||
    (typeof digitalAsset?.bytes === "number" && digitalAsset.bytes > 0
      ? `${Math.max(1, Math.round(digitalAsset.bytes / 1024))} KB`
      : null);
  const i18nBenefits = locale !== "en"
    ? authoredProductBenefits({ benefits: meta.benefits_i18n?.[locale] })
    : [];
  const effectiveBenefits = (i18nBenefits.length
    ? i18nBenefits
    : factualProductBenefits({ ...product, product_kind: kind, metadata: meta }, t)
  ).map((label) => ({ icon: iconFor(label), label }));
  const productPillars = authoredProductPillars(
    (locale !== "en" && (product as any)?.metadata?.pillars_i18n?.[locale]) ||
      (product as { pillars?: unknown }).pillars,
  );
  const visiblePillars = DEFAULT_PILLARS.filter((p) => !!productPillars[p.key]);
  const journeySteps = purchaseJourney({ ...product, product_kind: kind, billing_model: isFreeLine ? "free" : product.billing_model }, product.requires_package === true);
  // (Legacy `isLimited` removed — the storefront now uses honest, server-
  // computed badges from `product.badges` (see @/lib/store-badges).)
  const reveal = { initial: false as const, animate: { opacity: 1, y: 0 } };

  return (
    <div
      ref={pdpRootRef}
      data-testid="pdp-success"
      data-webmcp-product-slug={slug}
      dir={dir}
      // Scroll-end reservation = where the bar docks (0px here: BottomNav is
      // suppressed on /product/*, so styles.css resolves --action-bar-offset
      // to 0) + the bar's MEASURED height (which already includes its own
      // safe-area padding) + a small breathing gap, so the last block scrolls
      // fully clear of the bar without a slab of empty space.
      className="ilwir-store-light relative min-h-screen bg-onyx pb-[calc(var(--action-bar-offset)+var(--pdp-buy-bar-height,9rem)+0.75rem)] text-pearl"
      // PDP is always nav-less; pin the docked values locally too so a
      // browser without :has() support still docks the bar flush.
      style={
        {
          "--action-bar-offset": "0px",
          "--action-bar-pad-bottom": "max(env(safe-area-inset-bottom, 0px), 0.75rem)",
        } as CSSProperties
      }
    >
      {/* gold ambient — static, no animation */}
      <div
        aria-hidden
        data-pdp-ambient=""
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(212,175,55,0.18),transparent_70%)]"
      />

      {/* Floating back — a PDP is often deep-linked (share / ad / push), so it
          must never dead-end. goBackOr steps back only when real in-app history
          exists, else routes to the store. */}
      <div className="absolute left-4 top-4 z-20 lg:left-8 lg:top-6">
        <button
          type="button"
          aria-label="Back"
          onClick={() =>
            goBackOr(() =>
              navigate({ to: source === "preview" ? "/admin/store/preview" : "/store" }),
            )
          }
          className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-pearl ring-1 ring-white/10 backdrop-blur transition hover:bg-black/60 hover:ring-gold/40"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
      </div>

      {/* === Hero: viewer + gallery + buy box === */}
      <section className="relative grid grid-cols-1 gap-10 px-4 pb-6 pt-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:px-10 lg:pb-8 lg:pt-12">
        <div className="min-w-0 lg:sticky lg:top-24">
          {/* Gallery shell stays mounted across media selection: choosing the
              video swaps the ACTIVE hero frame only (heroOverride) and must
              never unmount the still collection — otherwise the shopper loses
              every image thumbnail with no way back. hasSpin stays a separate
              media mode with its own viewer. */}
          {hasSpin ? (
            <ProductSpinViewer frames={product.spin_frames!} alt={product.title} />
          ) : (
            <ProductGallery
              images={images.map((img, i) => ({
                url: img.url,
                alt: img.alt?.trim() || t("store.product.imageAlt", { title: displayTitle ?? product.title }),
              }))}
              title={displayTitle ?? product.title}
              webpSiblingOf={webpSiblingOf}
              heroOverride={
                showVideoHero ? (
                  <ProductVideo
                    src={videoUrl!}
                    poster={videoPoster ?? images[0]?.url ?? null}
                    title={product.title}
                    aspectRatio={(product as any).video_aspect ?? null}
                  />
                ) : null
              }
              heroOverrideLabel={showVideoHero ? t("store.product.playVideo") : null}
              onExitOverride={showVideoHero ? () => setMediaFocus(null) : undefined}
              videoThumb={
                hasVideo
                  ? {
                      poster: withVer(resolvedMedia.videoThumbnail) ?? images[0]?.url ?? null,
                      active: showVideoHero,
                      playLabel: t("store.product.playVideo"),
                      onSelect: () => setMediaFocus("video"),
                    }
                  : null
              }
              activeExternalUrl={showVideoHero ? null : (activeImage ?? images[0]?.url ?? null)}
              onSelectImage={(url) => {
                setMediaFocus(null);
                setActiveImage(url);
              }}
            />
          )}
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-block rounded-full bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.28em] text-amber-300 ring-1 ring-amber-400/40">
              {t("store.pdp.edition")}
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
                      data-testid={b === "best_seller" ? "pdp-popular-this-month" : undefined}
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.28em] ${BADGE_CLASS[b]}${
                        badgeDebug && b === won ? " ring-2 ring-emerald-400" : ""
                      }`}
                      title={badgeDebug ? t("store.pdp.badgeRule", { rule: b }) : undefined}
                    >
                      {(() => {
                        const stock = (product as any).total_stock;
                        if (b === "low_stock" && typeof stock === "number" && stock > 0 && stock < LOW_STOCK_THRESHOLD) {
                          return t("store.badge.onlyLeft", { count: stock });
                        }
                        return t(`store.badge.${b === "best_seller" ? ((product as any).price_cents === 0 ? "mostClaimed" : "bestSeller") : b === "low_stock" ? "lowStock" : b}`);
                      })()}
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
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleShare()}
              data-testid="pdp-share-trigger"
              aria-label={t("store.share.button")}
              className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-card/60 px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-pearl transition-colors duration-150 hover:border-gold/50 hover:text-gold active:bg-gold/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 motion-reduce:transition-none"
            >
              <Share2 className="h-4 w-4 text-gold" aria-hidden="true" />
              <span>{t("store.share.button")}</span>
            </button>
            <ProductShareSheet
              open={shareSheetOpen}
              onClose={() => setShareSheetOpen(false)}
              title={displayTitle}
              slug={product.slug}
              priceLabel={
                priceReady
                  ? `${product.currency.toUpperCase()} ${(price / 100).toFixed(2)}`
                  : product.currency.toUpperCase()
              }
              imageUrl={product.thumb_url ?? null}
              isFree={product.billing_model === "free" || price === 0}
            />
            {shareState === "copied" && (
              <span className="text-xs text-emerald-300" role="status" aria-live="polite">
                {t("store.share.copied")}
              </span>
            )}
            {shareState === "manual" && (
              <input
                type="text"
                readOnly
                autoFocus
                value={manualShareText}
                aria-label={t("store.share.button")}
                onFocus={(event) => event.currentTarget.select()}
                className="min-w-0 flex-1 rounded-lg border border-amber-400/40 bg-onyx/60 px-2 py-1 text-xs text-pearl"
              />
            )}
            {shareState === "error" && (
              <span className="text-xs text-rose-300" role="status" aria-live="polite">
                {t("store.share.failed")}
              </span>
            )}
          </div>

          {/* === CH3: reviews summary near the title === */}
          <RatingSummary reviews={reviews} productSlug={product.slug} source={source} />

          <div className="mt-3 flex flex-wrap items-baseline gap-3">
            {priceReady ? (
              quoted && goodsSavedCents > 0 ? (
                <div data-testid="pdp-effective-price">
                  <span className="font-display text-[15px] font-bold uppercase tracking-[0.18em] text-gold">
                    {formatPriceCents(effectiveUnitCents, product.currency)}
                  </span>
                  <p className="mt-0.5 text-[11px] text-mist">
                    <span className="line-through">{formatPriceCents(price, product.currency)}</span>
                    {" · "}
                    {t("store.pdp.youSave", {
                      amount: formatPriceCents(Math.round(goodsSavedCents / quoteQty), product.currency),
                    })}
                  </p>
                </div>
              ) : (
                <div data-testid="pdp-price">
                  {/* Without a verified quote this is the regular price, not an
                      assumed membership/XP/promo discount. The server quote
                      becomes the display authority once personalization resolves. */}
                  <span className="font-display text-[13px] font-bold uppercase tracking-[0.18em] text-gold" data-price-source={selectedPricePresentation.source}>
                    {formatPriceCents(selectedPricePresentation.unitPriceCents, product.currency)}
                  </span>
                </div>
              )
            ) : (
              <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-amber-200">
                {t("store.pdp.pricePending")}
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

          {/* Only advertise early drops when the admin has enabled that marketing promise. */}
          {earlyAccessPromoEnabled && (
            <EarlyAccessCountdown untilIso={(product as any).early_access_until ?? null} />
          )}

          {isObsidianPreset && (
            <div className="mt-5 rounded-lg border border-amber-400/30 bg-amber-400/5 p-4">
              <div className="flex items-start gap-3">
                <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-pearl">{t("store.product.foundingSpots")}</p>
                  {foundingCampaign.data?.available && (
                    <div className="mt-2" aria-live="polite">
                      <div className="flex items-center justify-between gap-3 text-[11px] font-semibold uppercase tracking-[0.14em]">
                        <span className="text-amber-200">
                          {t("store.pdp.foundingSpotsRemaining", { count: foundingCampaign.data.remaining })}
                        </span>
                        <span className="text-mist">
                          {t("store.pdp.foundingSpotsFilled", {
                            filled: foundingCampaign.data.filled,
                            limit: foundingCampaign.data.limit,
                          })}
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
                    {t("store.pdp.foundingBody")}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* CH2: volume tier ladder — server-computed at checkout */}
          <VolumeTierLadder productId={product.id} currency={product.currency ?? "MYR"} />

          {!isDigitalDownload && !isExternalLink && variants.length > 0 && (
            <div className="mt-7">
              {packages.length > 1 && (
                <div className="mb-5">
                  <p className="text-[11px] uppercase tracking-[0.25em] text-mist">
                    {t("store.pdp.chooseKit")}
                  </p>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    {packages.map((pkg) => {
                      const packageVariants = variants.filter(
                        (v) => v.product_packages?.code === pkg.code,
                      );
                      const example = packageVariants[0];
                      const active = selected?.product_packages?.code === pkg.code && (!!variantId || packageCode === pkg.code);
                      // A kit not currently selected has no validated quote. Never
                      // advertise a guessed member or promotional price for it.
                      const kitPrice = active
                        ? selectedPricePresentation
                        : resolvePdpPricePresentation(example?.price_cents ?? product.price_cents, null, 1);
                      const badgeKey =
                        pkg.code === "signal-jersey"
                          ? "store.pdp.jerseyOnly"
                          : pkg.code === "match-kit"
                            ? "store.pdp.jerseyShorts"
                            : pkg.code === "complete-player-system"
                              ? "store.pdp.fullPlayerSetup"
                              : null;
                      // Price-tiered luxury: the treatment gets richer as the kit
                      // gets more complete, so the eye is pulled UP the ladder.
                      // Honest merchandising tags only (no invented counts).
                      const tier = TIER_STYLE[pkg.code] ?? TIER_STYLE._default;
                      return (
                        <button
                          key={pkg.code}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            // Keep an explicitly chosen size when this package has it;
                            // otherwise leave the size unchosen (CTA stays "Choose size").
                            const kept = variantId
                              ? packageVariants.find((v) => v.size === selected?.size)
                              : undefined;
                            const saved = !kept && !variantId && extras.data?.jersey_size
                              ? packageVariants.find(
                                  (v) =>
                                    (v.size ?? "").toUpperCase() === extras.data!.jersey_size!.toUpperCase() &&
                                    isVariantPurchasable(v, { preorder: isPreorder }),
                                )
                              : undefined;
                            setPackageCode(pkg.code);
                            setVariantId((kept ?? saved)?.id ?? null);
                            if (saved) setAutoApplied(true);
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
                            {badgeKey && (
                              <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-amber-300">
                                {t(badgeKey)}
                              </span>
                            )}
                            {tier.tagKey && (
                              <span
                                className={`ml-auto rounded-full border px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-[0.14em] ${tier.tagCls}`}
                              >
                                {t(tier.tagKey)}
                              </span>
                            )}
                          </div>
                          <span className="mt-1 block break-words text-sm font-bold text-pearl">
                            {pkg.title}
                          </span>
                          <span className="mt-1 block text-[11px] leading-relaxed text-mist">
                            {pkg.included_items.map((item) =>
                              KIT_INCLUDED_ITEM_KEY[item] ? t(KIT_INCLUDED_ITEM_KEY[item]) : item
                            ).join(" · ")}
                          </span>
                          {/* The card, headline and sticky CTA use the SAME verified
                              server quote. Without it, show only the real catalog
                              price, never the optimistic local membership teaser. */}
                          <span
                            data-testid={`pdp-kit-price-${pkg.code}`}
                            data-price-source={kitPrice.source}
                            className="mt-1 block text-sm font-semibold"
                          >
                            <span className="flex flex-wrap items-baseline gap-2">
                              <span className="font-display text-[12px] font-bold uppercase tracking-[0.1em] text-gold">
                                {formatPriceCents(kitPrice.unitPriceCents, product.currency)}
                              </span>
                              {kitPrice.savedUnitCents > 0 && (
                                <span className="text-[11px] text-mist line-through">
                                  {formatPriceCents(kitPrice.regularUnitCents, product.currency)}
                                </span>
                              )}
                            </span>
                            {kitPrice.savedUnitCents > 0 && (
                              <span className="block text-[10px] font-medium text-emerald-300">
                                {t(appliedBenefitLabelKey ?? "store.pdp.memberPriceApplied")}
                              </span>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              {packages.length <= 1 && quantityBreaks && (
                <div
                  ref={sizeSectionRef}
                  className={`scroll-mt-24 rounded-lg transition ${
                    needSize ? "-mx-2 animate-pulse bg-rose-500/10 px-2 py-1 ring-1 ring-rose-400/60" : ""
                  }`}
                >
                  <QuantityBreaks
                    tiers={quantityBreaks}
                    selectedVariantId={quoteVariantId}
                    onSelect={(id) => setVariantId(id)}
                    formatPrice={(cents) => formatPriceCents(cents, product.currency)}
                  />
                </div>
              )}
              {!(packages.length <= 1 && quantityBreaks) && (
              <>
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
                <SizeGuideTrigger
                  buttonRef={sizeGuideTriggerRef}
                  onClick={() => setSizeGuideOpen(true)}
                />
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {variants
                  .filter(
                    (v) =>
                      packages.length <= 1 ||
                      v.product_packages?.code === selected?.product_packages?.code,
                  )
                  .map((v) => {
                    const label = v.size || v.sku || t("store.pdp.oneSize");
                    // Sellable units, not on-hand `stock` — a size fully held by
                    // other shoppers' pending orders is not selectable, and the
                    // CTA would otherwise silently disable with the label still
                    // reading "Add to cart".
                    const out = !isVariantPurchasable(v, { preorder: isPreorder });
                    // Only highlight a size the shopper has actually chosen — the
                    // CTA's `selected` falls back to variants[0], but showing that
                    // as "picked" made the buy button look ready while the size
                    // guard still blocked it (a dead click). Key off variantId.
                    const isActive = variantId === v.id;
                    return (
                      <button
                        key={v.id}
                        disabled={out}
                        aria-pressed={isActive}
                        onClick={() => setVariantId(v.id)}
                        className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border px-4 py-1.5 text-xs font-medium transition ${
                          isActive
                            ? "border-amber-400 bg-amber-400/15 text-pearl"
                            : "border-border text-mist hover:border-amber-400/40"
                        } ${out ? "opacity-40" : ""}`}
                      >
                        {label} {out && `· ${t("product.out")}`}
                      </button>
                    );
                  })}
                {canWhatsApp && (
                  <button
                    type="button"
                    data-testid="pdp-size-custom"
                    onClick={() => {
                      if (!waDigits) return;
                      const message = `Hi ILWIR SPORTS, I would like to enquire about custom sizing for ${product.title}.`;
                      openWhatsAppChat({
                        url: `whatsapp://send?phone=${waDigits}&text=${encodeURIComponent(message)}`,
                        message,
                        phone: `+${waDigits}`,
                      });
                    }}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border px-4 py-1.5 text-xs font-medium text-amber-300 transition hover:border-amber-400/60 hover:bg-amber-400/10 motion-reduce:transition-none"
                  >
                    Custom
                  </button>
                )}
              </div>
              </>
              )}
              {autoApplied && extras.data?.jersey_size && (
                <p className="mt-2 text-[11px] text-amber-300/80">
                  {t("store.pdp.savedSize", { size: extras.data.jersey_size })}
                </p>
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
                  // "Only N left" must be SELLABLE units. Showing on-hand
                  // `stock` here would promise units already reserved by other
                  // shoppers' pending orders. `undefined` still means "no
                  // reading yet" so the skeleton logic below is unchanged.
                  const hasReading =
                    typeof selected.available === "number" || typeof selected.stock === "number";
                  const liveStock = hasReading ? availableUnits(selected) : undefined;
                  if (liveStock !== undefined) {
                    lastKnownStockRef.current.set(selected.id, liveStock);
                  }
                  const known = lastKnownStockRef.current.get(selected.id);
                  const displayStock = liveStock ?? known;
                  const isRefetching = liveStock === undefined && known !== undefined;
                    const sizeLabel =
                      [selected.size, selected.color].filter(Boolean).join(" / ") || t("store.pdp.thisSize");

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
                      data-testid="pdp-low-stock"
                      data-variant-id={selected.id}
                      data-stock={displayStock}
                      aria-live="polite"
                      // Narrow-viewport safe: long size/color labels wrap
                      // inside the line instead of overflowing the buy box
                      // (inline-flex never wraps — the 320px clip).
                      className={`mt-3 inline-flex max-w-full flex-wrap items-center gap-2 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-amber-200 [overflow-wrap:anywhere] ${isRefetching ? "opacity-70" : ""}`}
                    >
                      <Flame className="h-3 w-3" />
                      {t("store.pdp.lowStock", { count: displayStock, size: sizeLabel })}
                    </p>
                  );
                })()}
            </div>
          )}

          <SizeGuideDialog
            open={sizeGuideOpen}
            onOpenChange={setSizeGuideOpen}
            triggerRef={sizeGuideTriggerRef}
            rawMetadata={product.metadata}
            availableSizes={Array.from(
              new Set(
                variants
                  .filter(
                    (v) =>
                      packages.length <= 1 ||
                      v.product_packages?.code === selected?.product_packages?.code,
                  )
                  .map((v) => v.size?.trim())
                  .filter((s): s is string => Boolean(s && s.length > 0)),
              ),
            )}
          />

          {inputConfig?.enabled && (
            <fieldset disabled={!authConfirmed} className="min-w-0 border-0 p-0">
            <ProductPersonalization
              config={inputConfig}
              values={inputValues}
              onChange={(values) => setInputDraft({ key: draftKey, values })}
              imageUrl={primaryImageUrl || null}
              packageLabel={selected?.product_packages?.title ?? t("store.kit.summary.choosePackage")}
              sizeLabel={variantId ? (selected?.size ?? t("store.kit.summary.oneSize")) : t("store.kit.summary.chooseSize")}
              quantity={qty}
              priceLabel={formatPriceCents(quoted?.merchandise_total_cents ?? 0, product.currency)}
              ready={!!quoted}
              complete={!!validInputs}
              quoteError={kitQuoteError}
              onRetryQuote={() => void effectiveQuote.refetch()}
              obsidian={isObsidianPreset}
              onEditingChange={setKitEditing}
            />
            </fieldset>
          )}
          {inputConfig && !inputConfig.enabled && (
            <p className="mt-5 text-sm text-amber-200" role="status">
              Kit printing is temporarily unavailable.
            </p>
          )}

          {/* FR-A01 — digital download: format/size + instant delivery, with no
              size picker (hidden above) and no shipping row (hidden below). */}
          {isDigitalDownload && (
            <div
              data-testid="pdp-digital-info"
              className="mt-5 rounded-2xl border border-emerald-400/25 bg-emerald-400/5 p-4"
            >
              <p className="flex items-center gap-2 text-sm font-semibold text-pearl">
                  <PackageCheck className="h-4 w-4 shrink-0 text-emerald-300" />
                  {/* PHD5-005 — a MYR 0.00 line has no payment step. */}
                  {t(
                    isFreeLine || price === 0
                      ? "store.pdp.instantDownloadFree"
                      : "store.pdp.instantDownload",
                  )}
              </p>
              {(digitalFormat || digitalSize) && (
                <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-mist">
                  {digitalFormat && (
                    <div className="flex items-center gap-1.5">
                      <dt className="uppercase tracking-[0.14em]">{t("store.pdp.digitalFormat")}</dt>
                      <dd className="font-medium text-pearl/85">{digitalFormat}</dd>
                    </div>
                  )}
                  {digitalSize && (
                    <div className="flex items-center gap-1.5">
                      <dt className="uppercase tracking-[0.14em]">{t("store.pdp.digitalSize")}</dt>
                      <dd className="font-medium text-pearl/85">{digitalSize}</dd>
                    </div>
                  )}
                </dl>
              )}
            </div>
          )}

          {/* FR-A01 — external link: link out; never added to the bag. */}
          {isExternalLink && externalUrl && (
            <div data-testid="pdp-external-block" className="mt-7">
              <ExternalLinkCta url={externalUrl} label={t("store.pdp.externalLink")} />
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
                    {t("store.pdp.earnXp", { n: extras.data.xp_points })}
                  </div>
                )}
                {extras.data.reward && (
                  <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-2 text-sm text-emerald-100">
                    <BadgeCheck className="h-4 w-4 text-emerald-300" />
                    {t("store.pdp.rewardCode", {
                      level: extras.data.reward.level,
                      percent: extras.data.reward.percent,
                      code: extras.data.reward.code,
                    })}
                  </div>
                )}
              </div>
            )}

          {/* Mobile/tablet: the trust strip in the page flow, right above where
              the docked Buy bar sits (desktop renders it inside the inline CTA). */}
          {!isExternalLink && priceReady && (
            <div className="mt-6 lg:hidden" data-testid="pdp-buy-trust-strip-mobile">
              {!isFreeLine && mode !== "sandbox" && isPurchasable && !isPreorder && !selectionAttention && !signInToBuy && !membershipRequired && (
                <div data-testid="pdp-mobile-inline-cta" className="mb-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={(e) => addSelected(e.currentTarget)}
                    disabled={!configuredPurchaseReady || addFlow.isPending}
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-full bg-amber-400 px-3 text-sm font-bold text-onyx shadow-[0_0_24px_rgba(212,175,55,0.3)] transition hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 disabled:opacity-50"
                  >
                    <ShoppingBag className="h-4 w-4 shrink-0" />
                    <span className="truncate">{t("store.pdp.addToCart")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => addSelected(e.currentTarget, { express: true })}
                    disabled={!configuredPurchaseReady || addFlow.isPending}
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-full border-2 border-amber-400/70 bg-amber-400/10 px-3 text-sm font-bold text-amber-100 transition hover:bg-amber-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 disabled:opacity-50"
                  >
                    <Lock className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{t("store.pdp.buyNow")}</span>
                  </button>
                </div>
              )}
              <BuyTrustStrip kind={kind} hideReturns={hideReturnsPromise} />
            </div>
          )}

          {/* Spec 028 FR-028-111: product payment status must be visible on
              mobile too. The original instance lives inside the desktop-only
              inline CTA (hidden lg:block); this in-flow instance reuses the
              same server-validated rails and Realtime query, never an
              independently cached or client-invented payment preference. */}
          {!isExternalLink && (
          <div className="mt-3 lg:hidden" data-testid="pdp-payment-mobile">
            <ProductPaymentChips
              product={product}
              resolved={productRails}
              isChecking={!productRails && (productRailsQuery.isFetching || rails.isLoading || rails.isRefreshing)}
              isPaused={rails.isPaused}
              isError={!productRails && (productRailsQuery.isError || rails.isError)}
              onRetry={() => { void productRailsQuery.refetch(); void rails.refetch(); }}
            />
          </div>
          )}

          {/* CTA — desktop inline (only once the PDP goes 2-col at lg). An
              external_link has its own link-out CTA above and no bag controls. */}
          {!isExternalLink && (
          <div ref={inlineCtaRef} className="mt-8 hidden lg:block">
            <EarlyAccessGate earlyAccessUntil={(product as any).early_access_until ?? null}>
              {!added && (
                <p className="mb-2 text-[12px] leading-snug text-amber-200/80">{t(psych.lineKey)}</p>
              )}
              {isPurchasable && (
                <div className="mb-3 flex items-center gap-3">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-mist">
                    {t("store.pdp.quantity")}
                  </span>
                  <div className="inline-flex items-center gap-1 rounded-full border border-border px-1">
                    <button
                      type="button"
                      aria-label={t("store.cart.decreaseQuantity", { item: product.title })}
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      disabled={qty <= 1 || priceResolving}
                      className="grid h-11 w-11 place-items-center text-mist transition hover:text-gold disabled:opacity-40"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-7 text-center text-sm font-bold tabular-nums text-pearl">{qty}</span>
                    <button
                      type="button"
                      aria-label={t("store.cart.increaseQuantity", { item: product.title })}
                      onClick={() => setQty((q) => Math.min(20, q + 1))}
                      disabled={qty >= 20 || priceResolving}
                      className="grid h-11 w-11 place-items-center text-mist transition hover:text-gold disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
              {source==="live"&&mode==="real"&&isFreeLine&&isPurchasable&&priceReady&&!membershipRequired&&<PublicFreeRewardOffer key={product.id} productId={product.id} signedIn={authConfirmed&&!!user?.id}/>}
              <BuyTrustStrip kind={kind} hideReturns={hideReturnsPromise} />
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <button
                  data-testid="pdp-primary-cta"
                  data-psych={psych.effect}
                  data-free-claim={isFreeLine ? "true" : undefined}
                  data-sign-in-to-buy={signInToBuy ? "true" : undefined}
                  onClick={(e) => (membershipRequired ? goToMemberships() : signInToBuy ? goSignInToBuy() : addSelected(e.currentTarget))}
                  disabled={!membershipRequired && !signInToBuy && (!priceReady || (!isPurchasable && !canGuideToSize) || (!configuredPurchaseReady && !kitIncomplete && !retryKitQuote) || addFlow.isPending)}
                  aria-disabled={(!membershipRequired && (kitIncomplete || missingSize)) || undefined}
                  aria-describedby={!membershipRequired && kitIncomplete ? "pdp-kit-reason-inline" : undefined}
                  className={`inline-flex min-w-0 flex-1 basis-full items-center justify-center gap-2 rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-onyx shadow-[0_0_32px_rgba(212,175,55,0.35)] transition hover:bg-amber-300 disabled:opacity-50 disabled:shimmer-bar-off sm:basis-auto ${
                    added ? "ilwir-buy-pop" : ""
                  }`}
                >
                  {membershipRequired ? <Lock className="h-4 w-4" /> : added ? <Check className="h-4 w-4" /> : signInToBuy ? <Lock className="h-4 w-4" /> : <ShoppingBag className="h-4 w-4" />}
                  <span className="truncate">
                    {membershipRequired
                      ? "Join to unlock"
                      : added
                      ? t("store.pdp.added")
                      : signInToBuy
                        ? t("store.pdp.signInToBuy")
                      : !priceReady
                        ? t("store.pdp.setPriceBeforeCheckout")
                        : selectionAttention
                          ? kitCtaLabel
                        : isFreeLine
                          ? t("store.pdp.getItFree")
                        : mode === "sandbox"
                          ? t("store.pdp.addSandboxCart")
                          : isPreorder
                            ? t("store.pdp.buyNow")
                            : t("store.pdp.addToCart")}
                  </span>
                </button>
                {signInToBuy && !membershipRequired && (
                  <p data-testid="pdp-sign-in-note" className="basis-full text-[11px] text-mist">
                    {t("commerce.quote.signInRequired")}
                  </p>
                )}
                <button
                  onClick={() => navigate({ to: cartHref as any })}
                  className="shrink-0 rounded-full border border-border px-5 py-3 text-sm text-pearl hover:bg-amber-400/10"
                >
                  {t("store.pdp.viewCart")}
                </button>
                <div className="shrink-0">
                  <WishlistButton
                    productId={(product as any).id}
                    variant="inline"
                    notify={isFullyOutOfStock}
                    stopBubble={false}
                  />
                </div>
              </div>
              {kitIncomplete && (
                <p id="pdp-kit-reason-inline" className="mt-2 text-xs text-amber-200">
                  {t("store.kit.finishDetails")}
                </p>
              )}
              {qty > 1 && kitPersonalized && (
                <p role="note" className="mt-2 text-xs leading-snug text-amber-200">{t("store.kit.samePrint")}</p>
              )}

              {!isFreeLine && mode !== "sandbox" && isPurchasable && !isPreorder && !selectionAttention && !signInToBuy && !membershipRequired && (
                <button
                  onClick={(e) => addSelected(e.currentTarget, { express: true })}
                  disabled={!configuredPurchaseReady || addFlow.isPending}
                  className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full border border-amber-400/60 bg-amber-400/10 px-6 py-2.5 text-sm font-semibold text-amber-100 hover:bg-amber-400/20"
                >
                  <Lock className="h-3.5 w-3.5" /> {t("store.pdp.buyNowExpress")}
                </button>
              )}
            </EarlyAccessGate>

            {/* === CH1: trust cluster near the buy CTA (desktop) === */}
            {(kind === "physical" || kind == null) && !isFreeLine && <TrustCluster />}

            {/* Shipping estimate line (display only, i18n). Digital lines are
                delivered by download, so they never show a shipping row. */}
            {(kind === "physical" || kind == null) && (
              <ShippingEstimate metadata={(product as any)?.metadata} />
            )}

            {/* T082 — delivery & returns truth (settings-driven, honest fallback). */}
            {(kind === "physical" || kind == null) && (
              <TrustRow variant="pdp" hideReturns={hideReturnsPromise} />
            )}

            {/* Spec 028 T108 — PDP payment chips per product */}
            <ProductPaymentChips
              product={product}
              resolved={productRails}
              isChecking={!productRails && (productRailsQuery.isFetching || rails.isLoading || rails.isRefreshing)}
              isPaused={rails.isPaused}
              isError={!productRails && (productRailsQuery.isError || rails.isError)}
              onRetry={() => { void productRailsQuery.refetch(); void rails.refetch(); }}
            />

            {/* Spec 028 T032 — Pillar guarantee card */}
            <PillarGuaranteeCard approved={meta?.pillar_guarantee_approved === true} className="mt-4" />
          </div>
          )}

          {addFlow.error && <p className="mt-2 text-xs text-rose-400">{(addFlow.error as Error).message}</p>}

          {/* === CH3: photo review preview near the buy box === */}
          <TopPhotoReview reviews={reviews} />
        </div>
      </section>

      {/* T031 — free-claim panel. A signed-out visitor gives an email; a free
          PHYSICAL line also collects a shipping address. The claim never enters
          the cart and never starts a HitPay payment. */}
      {freeClaimOpen && isFreeLine && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 sm:items-center"
          ref={freeClaimDialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={t("store.pdp.getItFree")}
          data-testid="free-claim-panel"
        >
          <div className="w-full max-w-md rounded-2xl border border-border bg-onyx p-5 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.8)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-pearl">
                  {t("store.pdp.freeClaimTitle")}
                </h2>
                <p className="mt-1 text-xs leading-snug text-mist">
                  {t("store.pdp.freeClaimIntro")}
                </p>
              </div>
              <button
                type="button"
                aria-label={t("store.pdp.freeClaimCancel")}
                onClick={() => setFreeClaimOpen(false)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-mist transition hover:text-pearl"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!user && (
              <div className="mt-4">
                <FreeClaimField
                  id="free-claim-email"
                  label={t("store.pdp.freeClaimEmailLabel")}
                  value={freeClaimEmail}
                  onChange={setFreeClaimEmail}
                  type="email"
                  autoComplete="email"
                  autoFocusField
                />
              </div>
            )}

            {freeNeedsShipping && (
              <div className="mt-4 space-y-3">
                <FreeClaimField
                  id="free-claim-name"
                  label={t("store.pdp.freeClaimNameLabel")}
                  value={freeClaimShipping.name}
                  onChange={(value) => setFreeClaimShipping((s) => ({ ...s, name: value }))}
                  autoComplete="name"
                  autoFocusField={!!user}
                />
                <FreeClaimField
                  id="free-claim-phone"
                  label={t("store.pdp.freeClaimPhoneLabel")}
                  value={freeClaimShipping.phone}
                  onChange={(value) => setFreeClaimShipping((s) => ({ ...s, phone: value }))}
                  type="tel"
                  autoComplete="tel"
                />
                <FreeClaimField
                  id="free-claim-address"
                  label={t("store.pdp.freeClaimAddressLabel")}
                  value={freeClaimShipping.address}
                  onChange={(value) => setFreeClaimShipping((s) => ({ ...s, address: value }))}
                  autoComplete="street-address"
                />
                <div className="grid grid-cols-2 gap-3">
                  <FreeClaimField
                    id="free-claim-city"
                    label={t("store.pdp.freeClaimCityLabel")}
                    value={freeClaimShipping.city}
                    onChange={(value) => setFreeClaimShipping((s) => ({ ...s, city: value }))}
                    autoComplete="address-level2"
                  />
                  <FreeClaimField
                    id="free-claim-postcode"
                    label={t("store.pdp.freeClaimPostcodeLabel")}
                    value={freeClaimShipping.postcode}
                    onChange={(value) => setFreeClaimShipping((s) => ({ ...s, postcode: value }))}
                    autoComplete="postal-code"
                  />
                </div>
              </div>
            )}

            {freeClaimError && (
              <p
                role="alert"
                data-testid="free-claim-error"
                className="mt-3 text-xs text-rose-400"
              >
                {freeClaimError}
              </p>
            )}

            <button
              type="button"
              data-testid="free-claim-submit"
              onClick={() => void submitFreeClaim()}
              disabled={addFlow.isPending}
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-onyx transition hover:bg-amber-300 disabled:opacity-50"
            >
              {addFlow.isPending
                ? t("store.pdp.freeClaimSubmitting")
                : t("store.pdp.freeClaimConfirm")}
            </button>
          </div>
        </div>
      )}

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
                {t("store.pdp.productIntelligence")}
              </p>
              <h2 className="mt-1 font-display text-xl font-bold text-pearl md:text-2xl">
                {t("store.pdp.detailsThatMatter")}
              </h2>
            </div>
          </div>

          {productCopy.summary && (
            <div className="mt-5 max-w-2xl space-y-3 text-sm leading-7 text-pearl/85">
              {readableProductParagraphs(productCopy.summary).map((paragraph, index) => <p key={index} className="break-words">{paragraph}</p>)}
            </div>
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
            <div className="mt-6 border-t border-white/10 pt-5" data-testid="pdp-contents">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.22em] text-pearl/75">
                <ListChecks className="h-4 w-4" /> {productCopy.featuresAreContents ? t("store.pdp.whatsInSet") : isDigitalDownload || kind === "power_up" || isExternalLink ? t("store.pdp.detailsThatMatter") : t("store.pdp.builtForMovement")}
              </div>
              <ul className="mt-4 grid gap-3 md:grid-cols-2">
                {productCopy.features.map((feature) => {
                  const cut = productCopy.featuresAreContents ? feature.indexOf(" - ") : -1;
                  const head = cut > 0 ? feature.slice(0, cut) : feature;
                  const tail = cut > 0 ? feature.slice(cut + 3) : "";
                  return (
                    <li key={feature} className="flex min-w-0 items-start gap-3 text-sm leading-6 text-pearl/85">
                      {(() => {
                        const ItemIcon = productCopy.featuresAreContents ? contentsIconFor(head) : Check;
                        return productCopy.featuresAreContents ? (
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/15 bg-white/5 text-pearl/85">
                            <ItemIcon className="h-4 w-4" aria-hidden="true" />
                          </span>
                        ) : (
                          <ItemIcon className="mt-1 h-4 w-4 shrink-0 text-pearl/70" />
                        );
                      })()}
                      <span className="min-w-0 break-words">
                        <span className="font-semibold text-pearl">{head}</span>
                        {tail && <span className="block text-[13px] leading-5 text-pearl/70">{tail}</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

        </motion.section>
      )}

      {/* === Five pillars: its own slim section, outside Details === */}
      {visiblePillars.length === 0 && !isDigitalDownload && kind !== "power_up" && !isExternalLink && (
        <motion.section
          {...reveal}
          data-testid="pdp-pillars-row"
          className="relative mx-4 mt-6 rounded-3xl border border-border bg-card/40 p-5 md:mx-10 md:p-6"
        >
          <p className="text-center text-[10px] font-bold uppercase tracking-[0.22em] text-pearl/75">
            {t("store.pdp.builtOnPillars")}
          </p>
          <ul className="mt-4 grid grid-cols-5 gap-1.5 md:mx-auto md:max-w-xl">
            {PDP_PILLAR_ROW.map(({ key, Icon }) => (
              <li key={key} className="flex min-w-0 flex-col items-center gap-1.5 text-center">
                <span className="grid h-11 w-11 place-items-center rounded-full border border-white/15 bg-white/5 text-pearl/85">
                  <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                </span>
                <span className="w-full break-words text-[10px] font-medium leading-tight text-pearl/80 md:text-xs">
                  {t(`store.pdp.pillar.${key}`)}
                </span>
              </li>
            ))}
          </ul>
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
              {t("store.pdp.completeTheKit")}
            </h2>
            <span className="inline-block rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.25em] text-emerald-200 ring-1 ring-emerald-400/30">
              {t("store.pdp.bundleDiscountTag", { discount: bundle.data.discount_pct })}
            </span>
          </div>
          <p className="mt-2 max-w-prose text-sm text-pearl/65">
            {t("store.pdp.bundleDescription", {
              name: bundle.data.name,
              discount: bundle.data.discount_pct,
            })}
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
                      className="h-full w-full object-contain"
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
              {addBundleMut.isPending ? t("store.pdp.addingKit") : t("store.pdp.addWholeKit")}
            </button>
          )}
          {addBundleMut.data && (
            <p className="mt-2 text-xs text-emerald-300">
              {t(
                addBundleMut.data.added === 1
                  ? "store.pdp.bundleAdded.one"
                  : "store.pdp.bundleAdded.many",
                { count: addBundleMut.data.added },
              )}
            </p>
          )}
        </motion.section>
      )}

      {/* Admin-published PDP sections: typed, ordered, and limited to existing media. */}
      <PdpCustomSections
        sections={readPdpSections(product.metadata)}
        images={images}
        videoUrl={typeof product.video_url === "string" ? product.video_url : null}
      />

      {/* === Story / pillars === */}
      {visiblePillars.length > 0 && <motion.section {...reveal} className="relative mx-4 mt-10 md:mx-10">
        <h2 className="font-display text-2xl font-bold text-pearl md:text-3xl">
          {t("store.pdp.builtOnPillars")}
        </h2>
        {/* Mobile: horizontal snap carousel with readable widths; desktop: 5-col grid */}
        <div className="mt-5 -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:grid md:grid-cols-5 md:overflow-visible md:px-0 md:pb-0">
          {visiblePillars.map((p) => {
            const description = productPillars[p.key];
            return (
              <div
                key={p.key}
                className="min-w-0 shrink-0 basis-[80%] snap-start rounded-2xl border border-border bg-card/60 p-5 sm:basis-[60%] md:basis-auto md:shrink"
              >
                <p className="break-words font-display text-xs font-bold uppercase tracking-[0.16em] text-amber-300 md:text-sm md:tracking-[0.2em]">
                  {t(p.labelKey)}
                </p>
                <p className="mt-2 break-words text-sm leading-relaxed text-pearl/75">
                  {description}
                </p>
              </div>
            );
          })}
        </div>
      </motion.section>}

      {/* === Reviews (Shopify-parity interactive + real-time) === */}
      <PdpReviewsSection
        product={product as any}
        slug={slug}
        source={source}
        reviews={reviews as any[]}
        verifiedIds={extras.data?.verified_reviewer_ids ?? []}
        user={user}
        reveal={reveal}
        onSubmitted={() => {
          void qc.invalidateQueries({ queryKey: ["storefront", source, "product", slug] });
          void qc.invalidateQueries({ queryKey: ["product-reviews", slug] });
          void qc.invalidateQueries({ queryKey: ["my-orders"] });
          void qc.invalidateQueries({ queryKey: ["xp"] });
        }}
      />

      {/* === FAQ === */}
      <motion.section {...reveal} data-testid="pdp-faq" className="relative mx-4 mt-10 md:mx-10">
        <h2 className="font-display text-2xl font-bold text-pearl md:text-3xl">
          {t("product.faq")}
        </h2>
        <div className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card/40">
          {(() => {
            const metaFaqI18n = locale !== "en"
              ? (product as any)?.metadata?.faq_i18n?.[locale]
              : null;
            const rawFaq = Array.isArray(metaFaqI18n)
              ? metaFaqI18n
              : Array.isArray((product as any)?.faq)
                ? (product as any).faq
                : Array.isArray((product as any)?.metadata?.faq)
                  ? (product as any).metadata.faq
                  : [];
            const productFaq = (rawFaq as Array<{ q: unknown; a: unknown }>).filter(
              (f) => typeof f?.q === "string" && typeof f?.a === "string",
            ) as Array<{ q: string; a: string }>;
            const faqs =
              productFaq.length > 0
                ? productFaq
                : (isDigitalDownload ? DIGITAL_FAQS : DEFAULT_FAQS).map(({ qKey, aKey }) => ({
                    q: t(qKey),
                    a: t(aKey),
                  }));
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
        {/* T-014-040: FD-6 — STORE SUPPORT IS THE ILWIR SUPPORT CHAT.
            This is a REVERSAL of DEF-04, which routed shoppers to the public
            email-only /contact page. That page survives for legal, safety,
            partnership and fallback, but it is no longer the shopper path.

            Signed in  -> open the chat inline (no navigation, no context loss).
            Signed out -> go to /login with the PDP as the return route, so the
            shopper lands back here and the chat opens with product context. */}
        <p className="mt-4 text-center text-sm text-pearl/70">
          {t("store.pdp.support.prompt")}{" "}
          <button
            type="button"
            onClick={openSupport}
            className="font-semibold text-amber-300 underline underline-offset-2 hover:text-amber-200"
          >
            {t("store.pdp.support.cta")}
          </button>
        </p>

        {supportOpen && (
          <div className="mt-4">
            <SupportChat
              asRole="user"
              contextProductSlug={supportContext.slug}
              contextOrderId={supportContext.orderId}
            />
          </div>
        )}
      </motion.section>

      {/* === Purchase clarity === */}
      <motion.section
        {...reveal}
        className="relative mx-4 mt-10 grid gap-3 md:mx-10 md:grid-cols-3"
      >
        {journeySteps.map(({ id, title, description }, index) => {
          const stepTitle = t(`store.pdp.journey.${id}.title`);
          const stepDesc = t(`store.pdp.journey.${id}.desc`);
          const title2 = stepTitle.includes("store.pdp.journey.") ? title : stepTitle;
          const desc = stepDesc.includes("store.pdp.journey.") ? description : stepDesc;
          const Icon = [ListChecks, PackageCheck, Shield][index] ?? Check;
          return (
          <div
            key={id}
            className="flex items-start gap-3 rounded-2xl border border-border bg-card/50 p-4"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-400/10 text-amber-300 ring-1 ring-amber-400/30">
              <Icon className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-pearl">{title2}</p>
              <p className="mt-0.5 text-xs leading-relaxed text-pearl/75">{desc}</p>
            </div>
          </div>
        ); })}
      </motion.section>

      {/* === Related products === */}
      {related.length > 0 && (
        <motion.section {...reveal} className="relative mx-4 mt-10 md:mx-10">
          <h2 className="font-display text-2xl font-bold text-pearl md:text-3xl">
            {t("store.pdp.youMayAlsoLike")}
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
                        className="h-full w-full object-contain transition group-hover:scale-[1.03]"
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
          Product routes suppress BottomNav, so --action-bar-offset resolves to
          0px and the bar docks FLUSH to the screen edge (no see-through strip
          beneath it). Its own bottom padding, --action-bar-pad-bottom =
          max(env(safe-area-inset-bottom), 12px), covers the home indicator;
          --kb-inset lifts it over the keyboard. Its measured height reserves
          the matching scroll-end space. An external_link has no bag controls,
          so the whole bar is omitted for it. */}
      {!isExternalLink && (
      <div
        ref={setStickyBarNode}
        data-testid="pdp-sticky-bar"
        data-docked="bottom"
        className={`fixed inset-x-0 z-30 mx-auto max-w-screen-sm md:max-w-2xl lg:max-w-4xl xl:max-w-5xl rounded-t-2xl border-x border-t border-border bg-onyx/95 px-3 min-[360px]:px-4 pt-2 shadow-[0_-10px_30px_-12px_rgba(0,0,0,0.6)] backdrop-blur-md ${
          kitEditing ? "hidden" : inlineCtaOut ? "" : "lg:hidden"
        }`}
        style={{
          bottom: "calc(var(--action-bar-offset) + var(--kb-inset, 0px))",
          paddingBottom: "var(--action-bar-pad-bottom)",
        }}
      >
        {/* T083 — compact title+price: the title and the price stay above the
            fold inside the ≤80px sticky budget on narrow phones
            (2 pt + 16 meta + 4 gap + 44 action + 12 safe-area floor + 1 border
            = 79). D-097: the old 4 pt top padding plus the 1px top border
            measured 81px; trimming the padding keeps every tap target ≥44px.
            The duplicate price is aria-hidden so screen readers hear it once. */}
        <div
          data-testid="pdp-sticky-meta"
          className="hidden min-w-0 items-baseline gap-1.5 text-[11px] leading-[16px]"
        >
          <span
            data-testid="pdp-sticky-title"
            className="min-w-0 flex-1 truncate font-semibold text-pearl"
          >
            {displayTitle ?? product.title}
          </span>
          {priceReady && (
            <span
              aria-hidden="true"
              className="shrink-0 font-mono font-bold tabular-nums text-gold"
            >
              {formatPriceCents(payableGoodsCents, product.currency)}
            </span>
          )}
        </div>
        {priceReady && (
          // Owner request 2026-10-05: kind-aware trust icons directly above
          // Buy. Below 420px the ≤80px bar budget (T083) wins; the same strip
          // renders in the page flow above the buy area instead.
          <div className="hidden min-[420px]:block lg:hidden">
            <BuyTrustStrip kind={kind} compact hideReturns={hideReturnsPromise} />
          </div>
        )}
        {priceReady && !added && goodsSavedCents > 0 && (
          <p
            className="mt-1 hidden px-1 text-center text-[11px] font-semibold text-amber-300 min-[420px]:block lg:hidden"
            data-testid="pdp-applied-benefit"
            data-benefit={appliedBenefit?.source ?? "none"}
          >
            {/* Name the benefit the SERVER quote actually applied. Hardcoding
                "Member price applied" here contradicted the cart, which labels
                the same quote row "First-purchase discount". */}
            {t(appliedBenefitLabelKey ?? "store.pdp.memberPriceApplied")} ·{" "}
            <span className="line-through opacity-70">
              {formatPriceCents(publicGoodsCents, product.currency)}
            </span>{" "}
            {t("store.pdp.youSave", {
              amount: formatPriceCents(goodsSavedCents, product.currency),
            })}
          </p>
        )}
        {!added && (
          <p className="mt-1 hidden px-1 text-center text-[11px] leading-snug text-amber-200/80 min-[420px]:block lg:hidden">
            {t(psych.lineKey)}
          </p>
        )}
        {/* P2-320: wrap so the primary action always gets a full-width line
            on narrow phones (stepper + cart share line 1, CTA takes line 2).
            sm+ keeps the original single-row layout; desktop uses the
            separate inline CTA above and is untouched.
            T083: below 420px the bar compacts to meta + CTA only (the
            stepper, cart shortcut, trust rail and benefit/psych lines live
            on in the buy box) so the base bar fits the ≤80px budget. */}
        <div className="mt-0 min-[420px]:mt-1.5 flex flex-wrap items-center gap-2">
          {isPurchasable && (
            <div className="hidden min-[420px]:inline-flex order-1 shrink-0 items-center gap-0.5 rounded-full border border-border px-0.5">
              <button
                type="button"
                aria-label={t("store.cart.decreaseQuantity", { item: product.title })}
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                disabled={qty <= 1 || priceResolving}
                className="grid h-11 w-11 place-items-center rounded-full text-mist transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 disabled:opacity-40"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="min-w-6 text-center text-sm font-bold tabular-nums text-pearl">{qty}</span>
              <button
                type="button"
                aria-label={t("store.cart.increaseQuantity", { item: product.title })}
                onClick={() => setQty((q) => Math.min(20, q + 1))}
                disabled={qty >= 20 || priceResolving}
                className="grid h-11 w-11 place-items-center rounded-full text-mist transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <button
            data-testid="pdp-primary-cta"
            data-psych={psych.effect}
            data-free-claim={isFreeLine ? "true" : undefined}
            data-sign-in-to-buy={signInToBuy ? "true" : undefined}
            onClick={(e) => (membershipRequired ? goToMemberships() : signInToBuy ? goSignInToBuy() : addSelected(e.currentTarget))}
            disabled={!membershipRequired && !signInToBuy && (!priceReady || (!isPurchasable && !canGuideToSize) || (!configuredPurchaseReady && !kitIncomplete && !retryKitQuote) || addFlow.isPending)}
            aria-disabled={(!membershipRequired && (kitIncomplete || missingSize)) || undefined}
            aria-label={
              membershipRequired
                ? "Join to unlock"
                : signInToBuy
                ? t("store.pdp.signInToBuy")
                : !priceReady
                ? t("store.pdp.setPriceBeforeCheckout")
                : priceResolving
                ? t("store.kit.price.checking")
                : added
                  ? t("store.pdp.added")
                  : selectionAttention
                    ? kitCtaLabel
                  : isFreeLine
                    ? t("store.pdp.getItFree")
                  : mode === "sandbox"
                    ? t("store.pdp.addSandbox")
                    : isPreorder
                      ? t("store.pdp.buyNow")
                      : t("store.pdp.addToCart")
            }
            className={`inline-flex order-3 min-h-[44px] min-w-0 flex-1 basis-full items-center justify-center gap-2 rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-onyx shadow-[0_0_32px_rgba(212,175,55,0.35)] transition hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 focus-visible:ring-offset-2 focus-visible:ring-offset-onyx disabled:opacity-50 sm:order-2 sm:basis-0 ${
              added ? "ilwir-buy-pop" : ""
            }`}
          >
            {membershipRequired ? <Lock className="h-4 w-4 shrink-0" /> : added ? <Check className="h-4 w-4 shrink-0" /> : signInToBuy ? <Lock className="h-4 w-4 shrink-0" /> : <ShoppingBag className="h-4 w-4 shrink-0" />}
            <span className="min-w-0 truncate">
              {membershipRequired
                ? "Join to unlock"
                : signInToBuy
                ? t("store.pdp.signInToBuy")
                : !priceReady
                ? t("store.pdp.setPriceBeforeCheckout")
                : added
                  ? t("store.pdp.added")
                  : selectionAttention
                    ? kitCtaLabel
                  : isFreeLine
                    ? t("store.pdp.getItFree")
                  : mode === "sandbox"
                    ? t("store.pdp.addSandbox")
                    : isPreorder
                      ? t("store.pdp.buyNow")
                      : t("store.pdp.addToCart")}
            </span>
            {/* Price rides in a muted sibling so the action label stays an
                exact, speakable "Buy now"/"Add to cart" — not a compound
                string a screen reader or QA probe has to parse. */}
            {priceReady && !priceResolving && !added && !selectionAttention && !membershipRequired && (
              <span
                data-testid="pdp-sticky-price"
                className="shrink-0 font-mono text-[13px] font-bold tabular-nums opacity-80"
              >
                · {formatPriceCents(payableGoodsCents, product.currency)}
              </span>
            )}
          </button>
          {added && (
            <button
              onClick={() => navigate({ to: cartHref as any })}
              className="order-2 ms-auto hidden min-h-[44px] shrink-0 items-center rounded-full border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-xs font-semibold text-amber-200 min-[420px]:inline-flex sm:order-3 sm:ms-0"
            >
              {t("store.pdp.viewCart")}
            </button>
          )}
          {!added && (
            <button
              onClick={() => navigate({ to: cartHref as any })}
              aria-label={t("store.pdp.viewCart")}
              className="order-2 ms-auto grid h-11 w-11 shrink-0 place-items-center rounded-full border border-border text-mist transition hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 max-[419px]:hidden sm:order-3 sm:ms-0"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
        {qty > 1 && kitPersonalized && (
          <p role="note" className="mt-1.5 hidden px-1 text-center text-[11px] leading-snug text-amber-200 min-[420px]:block">
            {t("store.kit.samePrint")}
          </p>
        )}
        {!isFreeLine && mode !== "sandbox" && isPurchasable && !isPreorder && !selectionAttention && !signInToBuy && !membershipRequired && (
          <button
            onClick={(e) => addSelected(e.currentTarget, { express: true })}
            disabled={!configuredPurchaseReady || addFlow.isPending}
            className="mt-2 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-amber-400/60 bg-amber-400/10 px-6 py-2 text-sm font-semibold text-amber-100 hover:bg-amber-400/20 max-[419px]:hidden lg:hidden"
          >
            <Lock className="h-3.5 w-3.5" /> {t("store.pdp.buyNowExpress")}
          </button>
        )}
      </div>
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
                  {t("store.pdp.oneTimeOffer")}
                </p>
                <h3 className="mt-1 font-display text-lg font-bold text-pearl">
                  {t("store.pdp.completeYourKit")}
                </h3>
              </div>
              <button
                onClick={() => setUpsell(null)}
                aria-label={t("store.pdp.noThanks")}
                className="grid min-h-[44px] min-w-[44px] shrink-0 place-items-center rounded-full text-mist transition hover:text-pearl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 flex items-center gap-3">
              {upsell.image_url ? (
                <img
                  src={upsell.image_url}
                  alt={upsell.title}
                  className="h-16 w-16 rounded-xl object-contain ring-1 ring-border"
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
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full bg-amber-400 px-4 py-2.5 text-sm font-semibold text-onyx hover:bg-amber-300"
              >
                {t("store.pdp.viewIt")}
              </button>
              <button
                onClick={() => setUpsell(null)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-border px-4 py-2.5 text-sm text-pearl hover:bg-amber-400/10"
              >
                {t("store.pdp.noThanks")}
              </button>
            </div>
          </div>
        </div>
      )}

      <DevPdpDebugPanel />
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
export function RatingSummary({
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
  // Zero reviews: no empty rating near the price. The reviews section lower on
  // the page carries the single "be the first" prompt.
  if (count === 0) return null;
  const sum = reviews.reduce((acc, r) => acc + (r.rating || 0), 0);
  const avg = sum / count;
  const inner = (
    <>
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <Star
            key={n}
            className={`h-3 w-3 ${n <= Math.round(avg) ? "fill-amber-300 text-amber-300" : "text-mist"}`}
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
    <div className="mt-2 flex min-h-[44px] flex-wrap items-center gap-2 text-xs text-mist">
      {canLink ? (
        <Link
          to={"/product/$slug/reviews" as any}
          params={{ slug: productSlug! } as any}
          className="flex min-h-[44px] flex-wrap items-center gap-2"
        >
          {inner}
        </Link>
      ) : (
        inner
      )}
    </div>
  );
}

function PdpReviewsSection({
  product,
  slug,
  source,
  reviews,
  verifiedIds,
  user,
  reveal,
  onSubmitted,
}: {
  product: any;
  slug: string;
  source: StorefrontSource;
  reviews: any[];
  verifiedIds: string[];
  user: any;
  reveal: any;
  onSubmitted: () => void;
}) {
  const { t } = useI18n();
  const helpfulFn = useServerFn(toggleReviewHelpful);
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [photosOnly, setPhotosOnly] = useState(false);
  const [sortBy, setSortBy] = useState<"recent" | "highest" | "lowest" | "helpful">("recent");
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [helpfulBusyId, setHelpfulBusyId] = useState<string | null>(null);
  const [helpfulDelta, setHelpfulDelta] = useState<Record<string, number>>({});

  useProductReviewsRealtime(source === "live" ? product?.id : null, slug);

  const reviewCopy = useMemo(
    () =>
      getProductReviewCopy(
        {
          product_kind: product?.product_kind,
          delivery_method: product?.delivery_method,
          category: product?.category,
          title: product?.title,
        },
        t,
      ),
    [product?.product_kind, product?.delivery_method, product?.category, product?.title, t],
  );

  const visibleReviews = useMemo(
    () => (reviews ?? []).filter((r) => !r.status || r.status === "visible"),
    [reviews],
  );

  const totalCount = visibleReviews.length;
  const avgRating =
    totalCount > 0
      ? visibleReviews.reduce((acc, r) => acc + (Number(r.rating) || 0), 0) / totalCount
      : 0;
  const distribution = useMemo(() => {
    const counts = [0, 0, 0, 0, 0];
    for (const r of visibleReviews) {
      const idx = Math.max(1, Math.min(5, Math.round(Number(r.rating) || 0))) - 1;
      counts[idx] += 1;
    }
    return counts;
  }, [visibleReviews]);

  const filteredReviews = useMemo(() => {
    let list = [...visibleReviews];
    if (starFilter !== null) {
      list = list.filter((r) => Math.round(Number(r.rating) || 0) === starFilter);
    }
    if (photosOnly) {
      list = list.filter((r) => Boolean(r.photo_url));
    }
    if (sortBy === "highest") {
      list.sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0));
    } else if (sortBy === "lowest") {
      list.sort((a, b) => (Number(a.rating) || 0) - (Number(b.rating) || 0));
    } else if (sortBy === "helpful") {
      list.sort(
        (a, b) =>
          (Number(b.helpful_count) || 0) +
          (helpfulDelta[b.id] ?? 0) -
          ((Number(a.helpful_count) || 0) + (helpfulDelta[a.id] ?? 0)),
      );
    } else {
      list.sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
    }
    return list;
  }, [visibleReviews, starFilter, photosOnly, sortBy, helpfulDelta]);

  const autoOpenReview =
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("review") === "1";

  async function handleHelpful(reviewId: string) {
    if (!user) return;
    setHelpfulBusyId(reviewId);
    try {
      const res = await helpfulFn({ data: { review_id: reviewId } });
      setHelpfulDelta((prev) => ({
        ...prev,
        [reviewId]: (prev[reviewId] ?? 0) + (res.voted ? 1 : -1),
      }));
    } catch {
      /* ignore transient vote error */
    } finally {
      setHelpfulBusyId(null);
    }
  }

  return (
    <motion.section {...reveal} id="pdp-reviews" data-testid="pdp-reviews" className="relative mx-4 mt-10 scroll-mt-24 md:mx-10">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-2xl font-bold text-pearl md:text-3xl">
          {reviewCopy.sectionTitle}
        </h2>
        <div className="flex items-center gap-3 text-xs text-mist">
          <span>{t("product.reviewTotal", { count: totalCount })}</span>
          {totalCount > 0 && (
            <Link
              to={"/product/$slug/reviews" as any}
              params={{ slug } as any}
              className="font-semibold text-gold hover:underline"
            >
              {t("store.pdp.review.allReviews")}
            </Link>
          )}
        </div>
      </div>

      {totalCount === 0 ? (
        <p className="mt-3 text-sm text-pearl/60">{reviewCopy.emptyCopy}</p>
      ) : (
        <>
          <div className="mt-4 grid gap-4 rounded-2xl border border-border bg-card/45 p-4 sm:grid-cols-[auto_1fr] sm:items-center">
            <div className="text-center sm:pr-4 sm:text-left">
              <p className="font-display text-3xl font-bold tabular-nums text-amber-300">
                {avgRating.toFixed(1)}
              </p>
              <div className="mt-1 flex justify-center gap-0.5 sm:justify-start">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    className={`h-3.5 w-3.5 ${
                      n <= Math.round(avgRating) ? "fill-amber-400 text-amber-400" : "text-mist/50"
                    }`}
                  />
                ))}
              </div>
              <p className="mt-1 text-[11px] text-mist">{totalCount} verified</p>
            </div>
            <div className="space-y-1.5 text-xs">
              {[5, 4, 3, 2, 1].map((n) => {
                const c = distribution[n - 1];
                const pct = totalCount > 0 ? Math.round((c / totalCount) * 100) : 0;
                const active = starFilter === n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setStarFilter((prev) => (prev === n ? null : n))}
                    className={`flex w-full items-center gap-2 rounded-lg px-1.5 py-0.5 text-left transition ${
                      active ? "bg-amber-400/15 text-amber-200" : "hover:bg-card/70"
                    }`}
                  >
                    <span className="w-7 shrink-0 font-mono text-mist">{n}★</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-background/80">
                      <div className="h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-8 shrink-0 text-right tabular-nums text-mist">{c}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {starFilter !== null && (
                <button
                  type="button"
                  onClick={() => setStarFilter(null)}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 text-xs font-medium text-amber-200"
                >
                  {starFilter}★ only ×
                </button>
              )}
              <button
                type="button"
                onClick={() => setPhotosOnly((v) => !v)}
                className={`inline-flex h-8 items-center rounded-full border px-3 text-xs font-medium transition ${
                  photosOnly
                    ? "border-gold/50 bg-gold/15 text-gold"
                    : "border-border bg-card/50 text-mist hover:text-pearl"
                }`}
              >
                With photos
              </button>
            </div>
            <label className="flex items-center gap-2 text-xs text-mist">
              <span>{t("store.pdp.review.sort")}</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as any)}
                className="h-8 rounded-full border border-border bg-card px-3 text-xs text-pearl focus:border-gold focus:outline-none"
              >
                <option value="recent">{t("store.pdp.review.sort.recent")}</option>
                <option value="highest">{t("store.pdp.review.sort.highest")}</option>
                <option value="lowest">{t("store.pdp.review.sort.lowest")}</option>
                <option value="helpful">{t("store.pdp.review.sort.helpful")}</option>
              </select>
            </label>
          </div>

          {filteredReviews.length === 0 ? (
            <p className="mt-4 text-sm text-mist">{t("store.pdp.review.noFilterMatch")}</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {filteredReviews.slice(0, 8).map((r) => {
                const isFreeClaim = r.verified_kind === "free_claim";
                const verified =
                  source === "live" &&
                  (isFreeClaim ||
                    r.verified_kind === "paid" ||
                    verifiedIds.includes(r.user_id));
                const helpfulCount = Math.max(
                  0,
                  (Number(r.helpful_count) || 0) + (helpfulDelta[r.id] ?? 0),
                );
                return (
                  <li key={r.id} className="rounded-2xl border border-border bg-card/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                      <span className="flex min-w-0 flex-wrap items-center gap-2 font-display text-sm font-semibold text-pearl">
                        <span className="truncate">
                          {r.profiles?.display_name ?? t("store.pdp.ilwirPlayer")}
                        </span>
                        {verified && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-200 ring-1 ring-emerald-400/30">
                            <BadgeCheck className="h-3 w-3" />
                            {isFreeClaim ? t("store.pdp.review.verifiedFreeClaim") : t("store.pdp.verified")}
                          </span>
                        )}
                      </span>
                      <span className="shrink-0 text-xs text-amber-300">
                        {"★".repeat(Math.max(1, Math.min(5, Number(r.rating) || 0)))}
                      </span>
                    </div>

                    {r.body && <p className="mt-2 text-sm text-pearl/80">{r.body}</p>}
                    {r.photo_url && (
                      <button
                        type="button"
                        onClick={() => setLightboxUrl(r.photo_url)}
                        className="mt-3 block overflow-hidden rounded-xl ring-1 ring-border transition hover:ring-gold/50"
                      >
                        <img
                          src={r.photo_url}
                          alt={t("store.pdp.review.photoAlt")}
                          loading="lazy"
                          className="max-h-60 w-auto object-contain"
                        />
                      </button>
                    )}

                    {r.admin_reply && (
                      <div className="mt-3 rounded-xl border border-gold/25 bg-gold/[0.06] px-3 py-2 text-xs text-pearl/85">
                        <p className="font-semibold text-gold">ILWIR Store reply</p>
                        <p className="mt-0.5 leading-relaxed">{r.admin_reply}</p>
                      </div>
                    )}

                    <div className="mt-3 flex items-center justify-between text-[11px] text-mist">
                      <span>{String(r.created_at ?? "").slice(0, 10)}</span>
                      {source === "live" && (
                        <button
                          type="button"
                          disabled={!user || helpfulBusyId === r.id}
                          onClick={() => void handleHelpful(r.id)}
                          className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-[11px] text-mist hover:border-gold/40 hover:text-pearl disabled:opacity-50"
                        >
                          Helpful{helpfulCount > 0 ? ` (${helpfulCount})` : ""}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {source === "live" && user && (
        <ReviewComposer
          productId={product.id}
          reviewCopy={reviewCopy}
          defaultOpen={autoOpenReview}
          onSubmitted={onSubmitted}
        />
      )}

      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[130] grid place-items-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setLightboxUrl(null)}
        >
          <img
            src={lightboxUrl}
            alt={t("store.pdp.review.photoEnlargedAlt")}
            className="max-h-[85dvh] max-w-full rounded-2xl object-contain"
          />
        </div>
      )}
    </motion.section>
  );
}

/**
 * ReviewComposer — verified-buyer review submission with photo upload + XP badge.
 */
function ReviewComposer({
  productId,
  reviewCopy,
  defaultOpen = false,
  onSubmitted,
}: {
  productId: string;
  reviewCopy: ReturnType<typeof getProductReviewCopy>;
  defaultOpen?: boolean;
  onSubmitted: () => void;
}) {
  const { t } = useI18n();
  const submitFn = useServerFn(submitProductReview);
  const uploadUrlFn = useServerFn(getReviewPhotoUploadUrl);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(defaultOpen);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [doneXp, setDoneXp] = useState<number | null>(null);

  const submit = useMutation({
    mutationFn: () =>
      submitFn({
        data: {
          product_id: productId,
          rating,
          body: body.trim() || null,
          photo_url: photoUrl,
        },
      }),
    onSuccess: (res) => {
      setDoneXp(res?.xpAwarded ?? 0);
      onSubmitted();
    },
  });

  async function handleFileChange(file: File | null) {
    if (!file) return;
    setUploadError(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setUploadError("Only JPEG, PNG, or WebP images are supported.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError("Photo must be 5 MB or smaller.");
      return;
    }
    setUploading(true);
    try {
      const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
      const { signedUrl, publicUrl } = await uploadUrlFn({ data: { product_id: productId, ext } });
      const putRes = await fetch(signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!putRes.ok) throw new Error("Upload failed.");
      setPhotoUrl(publicUrl);
    } catch (e: any) {
      setUploadError(e?.message ?? "Photo upload failed.");
    } finally {
      setUploading(false);
    }
  }

  if (doneXp !== null) {
    return (
      <div className="mt-6 flex items-center gap-2 rounded-2xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100">
        <Check className="h-4 w-4" />
        {doneXp > 0
          ? `${t("store.product.reviewLive")} · +${doneXp} XP awarded`
          : t("store.product.reviewLive")}
      </div>
    );
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-amber-400/30 bg-amber-400/5 px-5 py-2.5 text-sm font-semibold text-amber-200 transition hover:bg-amber-400/10"
      >
        <Star className="h-4 w-4" /> {reviewCopy.rateCta} · {t("store.pdp.review.xpShort")}
      </button>
    );
  }

  return (
    <div className="mt-6 rounded-2xl border border-border bg-card/60 p-4">
      <p className="font-display text-sm font-semibold text-pearl">{reviewCopy.rateCta}</p>
      <p className="mt-0.5 text-[11px] text-mist">
        {t("store.product.verifiedBuyers")} · {reviewCopy.xpNote}
      </p>
      <div
        role="radiogroup"
        aria-label="Star rating"
        className="mt-3 flex gap-1.5"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            setRating((r) => Math.min(5, Math.max(1, r + 1)));
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            setRating((r) => Math.max(1, r - 1));
          }
        }}
      >
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={t("store.product.starAria", { count: n })}
            onClick={() => setRating(n)}
            className="grid h-11 w-11 place-items-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <Star
              className={`h-6 w-6 ${
                n <= rating ? "fill-amber-400 text-amber-400" : "text-mist"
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
        placeholder={reviewCopy.placeholder}
        className="mt-3 w-full resize-none rounded-xl border border-border bg-onyx/60 px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-amber-400/40 focus:outline-none"
      />
      <div className="mt-3">
        <input
          ref={photoInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(e) => {
            void handleFileChange(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
        {photoUrl ? (
          <div className="flex items-center gap-3">
            <img
              src={photoUrl}
              alt="Review upload preview"
              className="h-16 w-16 rounded-xl object-contain ring-1 ring-border"
            />
            <button
              type="button"
              onClick={() => setPhotoUrl(null)}
              className="rounded-full border border-border px-3 py-1 text-xs text-rose-300 hover:border-rose-400/50"
            >
              Remove photo
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={uploading}
            onClick={() => photoInputRef.current?.click()}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-border bg-background/60 px-3.5 text-xs font-medium text-mist hover:border-gold/40 hover:text-pearl disabled:opacity-50"
          >
            {uploading ? t("ord.review.uploading") : t("ord.review.addPhoto")}
          </button>
        )}
        {uploadError && <p className="mt-1 text-xs text-rose-400">{uploadError}</p>}
      </div>
      {submit.error && (
        <p className="mt-2 text-xs text-rose-400">{(submit.error as Error).message}</p>
      )}
      <div className="mt-3 flex items-center gap-2">
        <button
          onClick={() => submit.mutate()}
          disabled={rating === 0 || submit.isPending || uploading}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-amber-400 px-5 py-2 text-sm font-semibold text-onyx transition hover:bg-amber-300 disabled:opacity-50"
        >
          {submit.isPending ? t("store.product.posting") : t("store.product.postReview")}
        </button>
        <button
          onClick={() => setOpen(false)}
          className="inline-flex min-h-[44px] items-center rounded-full border border-border px-4 py-2 text-sm text-mist hover:text-pearl"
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
  const { t } = useI18n();
  const withPhoto = (reviews ?? []).filter((r) => !!r.photo_url).slice(0, 1);
  if (withPhoto.length === 0) return null;
  const r = withPhoto[0];
  return (
    <div className="mt-6 flex gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-400/5 p-3">
      <img
        src={r.photo_url!}
        alt=""
        loading="lazy"
        className="h-16 w-16 shrink-0 rounded-xl object-contain ring-1 ring-emerald-400/30"
      />
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-xs text-amber-300">{"★".repeat(r.rating)}</span>
          <span className="truncate font-display text-xs font-semibold text-pearl">
            {r.profiles?.display_name ?? t("store.pdp.ilwirPlayer")}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-400/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-emerald-200">
            <BadgeCheck className="h-2.5 w-2.5" /> {t("store.pdp.verified")}
          </span>
        </div>
        {r.body && <p className="mt-1 line-clamp-2 text-xs text-pearl/75">{r.body}</p>}
      </div>
    </div>
  );
}

/**
 * ExternalLinkCta — FR-A01: an `external_link` product is not bought in the bag,
 * it links out. `target="_blank"` + `rel="noopener noreferrer"` so the opened
 * page can never reach back through `window.opener`.
 */
function ExternalLinkCta({
  url,
  label,
  className,
}: {
  url: string;
  label: string;
  className?: string;
}) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      data-testid="pdp-external-cta"
      className={
        className ??
        "inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-onyx shadow-[0_0_32px_rgba(212,175,55,0.35)] transition hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 focus-visible:ring-offset-2 focus-visible:ring-offset-onyx"
      }
    >
      <ExternalLink className="h-4 w-4 shrink-0" />
      <span className="min-w-0 truncate">{label}</span>
    </a>
  );
}

/**
 * TrustCluster — CH1: reassurance stack that appears immediately below the
 * primary buy CTA. It only states behavior supported by the checkout flow.
 */
function TrustCluster() {
  const { t } = useI18n();
  return (
    <div data-testid="pdp-trust" className="mt-4 rounded-2xl border border-border bg-card/60 p-3">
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

/**
 * Validate and extract shipping configuration from product.metadata.shipping.
 * When present and valid string/object with estimate, returns custom text.
 * If absent or malformed, returns null so default region estimates are rendered.
 */
function parseShippingMetadata(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) return null;
  const shipping = (metadata as Record<string, unknown>).shipping;
  if (typeof shipping === "string" && shipping.trim().length > 0) {
    return shipping.trim();
  }
  if (shipping && typeof shipping === "object" && !Array.isArray(shipping)) {
    const s = shipping as Record<string, unknown>;
    if (typeof s.estimate === "string" && s.estimate.trim().length > 0) {
      return s.estimate.trim();
    }
    if (typeof s.text === "string" && s.text.trim().length > 0) {
      return s.text.trim();
    }
  }
  return null;
}

function ShippingEstimate({ metadata }: { metadata?: unknown }) {
  const { t } = useI18n();
  const customEstimate = parseShippingMetadata(metadata);

  return (
    <div
      data-testid="pdp-shipping-estimate"
      className="mt-4 rounded-2xl border border-border/80 bg-card/50 p-3.5"
    >
      <div className={customEstimate ? "flex flex-wrap items-center justify-between gap-x-4 gap-y-1" : undefined}>
        <div className="flex items-center gap-2 text-xs font-semibold text-pearl">
          <Truck className="h-3.5 w-3.5 text-amber-400" />
          <span>{t("store.shipping.title")}</span>
        </div>
        {customEstimate && (
          <p className="text-[11px] text-pearl/80">
            {t("store.shipping.customPrefix", { estimate: customEstimate })}
          </p>
        )}
      </div>
      <p data-testid="pdp-ships-to" className="mt-1.5 text-[11px] text-pearl/80">
        {t("store.shipping.shipsTo", {
          countries: SUPPORTED_SHIPPING_COUNTRIES.filter((c) => c.region !== "INTL")
            .map((c) => c.label)
            .join(", "),
        })}
      </p>
      {customEstimate ? null : (
        <ul className="mt-2 space-y-1 text-[11px] text-pearl/80">
          <li className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
            <span>{t("store.shipping.malaysia")}</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
            <span>{t("store.shipping.sea")}</span>
          </li>
          <li className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
            <span>{t("store.shipping.global")}</span>
          </li>
        </ul>
      )}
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
      <DiamondIcon className="h-3 w-3" aria-hidden="true" /> {t("store.product.membersAccess", { time: label })}
    </p>
  );
}

// ============================================================
// CH2 — Volume tier ladder (PDP)
// ============================================================
function VolumeTierLadder({ productId, currency }: { productId: string; currency: string }) {
  const { t } = useI18n();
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
        {t("store.pdp.squadSavings")}
      </p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {tiers.map((tier: any) => (
          <li
            key={tier.id}
            className="rounded-full border border-emerald-400/30 bg-black/30 px-3 py-1 text-[11px] text-emerald-100"
          >
            {t(
              tier.product_id ? "store.pdp.buyQuantity" : "store.pdp.buyQuantityPlus",
              { count: tier.min_qty },
            )} · {t("store.pdp.savePercent", { discount: tier.discount_pct })}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[10px] text-mist">
        {t("store.pdp.discountNote")}
      </p>
    </div>
  );
}
