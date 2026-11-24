import { Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  Download,
  Upload,
  CheckCircle2,
  QrCode,
  CreditCard,
  Loader2,
  XCircle,
  ShieldCheck,
  Lock,
  Truck,
  ShoppingBag,
  Zap,
  Mail,
  RefreshCw,
} from "lucide-react";

import { getCart } from "@/lib/cart.functions";
import {
  createOrderFromCart,
  startHitpayCheckout,
  submitDuitNowProof,
  getReceiptUploadUrl,
  getDuitnowQrPublicUrl,
  validateRewardCode,
  submitWhatsAppOrderClaim,
} from "@/lib/orders.functions";
import { markFlexOrderState } from "@/lib/flex-order-state.functions";
import { analyzeDuitNowReceipt } from "@/lib/duitnow-ocr.functions";
import { HitPayEmbed } from "@/components/payments/HitPayEmbed";
import { BackButton } from "@/components/navigation/BackButton";
import {
  getPreviewCart,
  createPreviewCheckout,
  simulatePreviewPayment,
} from "@/lib/store-preview.functions";

import { openWhatsAppChat, openWhatsAppShare } from "@/lib/external-open";
import { whatsappOrderInquiry } from "@/lib/store/order-contact";
import { useOnceAction } from "@/hooks/use-once-action";
import { formatPriceCents } from "@/lib/store-pricing";
import {
  SUPPORTED_SHIPPING_COUNTRIES,
  type ShippingRate,
} from "@/lib/store-shipping";
import { useI18n } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";
import { useRealtimePaymentMethods } from "@/lib/use-realtime-payment-methods";
import { getOrderCheckoutRails } from "@/lib/payment-methods.functions";
import { PAYMENT_RAILS } from "@/lib/hitpay-settings.types";
import { AsyncButton } from "@/components/ui/async-button";
import { trackBeginCheckout, trackAddShippingInfo, trackAddPaymentInfo, type CommerceItemInput } from "@/lib/commerce-events";
import { catalogItemIdFromQuote } from "@/lib/store-catalog-event-id";
import { parseQuoteLineIssues, useCommerceQuote } from "@/hooks/useCommerceQuote";
import { parseQuoteRefusal } from "@/lib/commerce-quote";
import { CommerceQuoteSummary } from "./CommerceQuoteSummary";
import { getStoreOffersPublic } from "@/lib/store-offers.functions";
import { GwpGiftPicker } from "./GwpGiftPicker";
import { cartRowsToQuoteItems } from "@/lib/commerce-line-request";

export type CheckoutSource = "live" | "preview";
export type CheckoutMode = "real" | "sandbox";

// Maps a schema field to the DOM id of its input, so we can focus the first error.
const FIELD_EL_ID: Record<string, string> = {
  shipping_name: "shipping_name",
  shipping_phone: "shipping_phone",
  shipping_address: "addr",
  shipping_city: "city",
  shipping_postcode: "post",
  shipping_country: "country",
};

const ShippingSchema = z.object({
  shipping_name: z.string().trim().min(2).max(120),
  shipping_phone: z.string().trim().min(6).max(40),
  shipping_address: z.string().trim().min(5).max(500),
  shipping_city: z.string().trim().min(2).max(120),
  shipping_postcode: z.string().trim().min(2).max(20),
  shipping_country: z.string().trim().min(2).max(80),
  notes: z.string().max(500).optional(),
});

// Digital-only carts (XP Boost Power-Ups) collect only the payer contact —
// name + phone. No shipping address is shown or required.
const DigitalContactSchema = z.object({
  shipping_name: z.string().trim().min(2).max(120),
  shipping_phone: z.string().trim().min(6).max(40),
  notes: z.string().max(500).optional(),
});

const CheckoutRailsResponseSchema = z.object({
  rails: z.array(z.enum(PAYMENT_RAILS)),
  limited_by: z.array(z.object({
    product_id: z.string(),
    title: z.string(),
    rails: z.array(z.enum(PAYMENT_RAILS)),
  })),
  free: z.boolean(),
}).refine(
  (value) => !value.free || (value.rails.length === 0 && value.limited_by.length === 0),
  { message: "Free checkout cannot expose payment rails or limiting items" },
);

function fmt(cents: number, c = "MYR") {
  return formatPriceCents(cents, c);
}

type NormalizedCartItem = {
  id: string;
  /** Canonical product variant, distinct from cart-row UUID. */
  variant_id: string | null;
  line_key: string;
  customization: { display: Array<{ id: string; label: string; value: string }> } | null;
  title: string;
  quantity: number;
  unit_cents: number;
  line_cents: number;
  image_url: string | null;
  variant_label: string | null;
};

type NormalizedCart = {
  items: NormalizedCartItem[];
  subtotal: number;
  shipping: number;
  currency: string;
  digital: boolean;
  shipping_rates: ShippingRate[];
  free_above_cents: number | null;
  /**
   * getCart returns both of these and the cart screen shows them, but this
   * normalizer dropped them, so checkout could not include them in its totals
   * and quoted a first-time buyer more than the server would charge.
   */
  bundle_discount: number;
  signup_discount: number;
  signup_pct: number;
};

/**
 * Never send a cart-row UUID or bare variant UUID to GA4/Meta as a catalog item.
 * A server quote must resolve every live cart variant to the product:variant
 * identity published in the merchant feed. Missing mappings fail CLOSED.
 */
function catalogCheckoutItems(
  cart: NormalizedCart,
  lines: readonly { product_id: string; variant_id: string }[] | null | undefined,
): CommerceItemInput[] | null {
  if (!cart.items.length) return null;
  const projected: Array<CommerceItemInput | null> = cart.items.map((item) => {
    const itemId = catalogItemIdFromQuote(item.variant_id, lines);
    if (!itemId) return null;
    return {
      item_id: itemId,
      item_name: item.title,
      price: item.quantity > 0 ? item.line_cents / item.quantity / 100 : 0,
      quantity: item.quantity,
      currency: cart.currency,
    };
  });
  if (projected.some((item) => item === null)) return null;
  return projected.filter((item): item is CommerceItemInput => item !== null);
}

// Read-time normalizer robust to the RAW getCart shape (items expose
// `product_variants` with nested product/images/package) AND any already-
// normalized shape. Previously it read `it.product?.title` on raw items and
// produced "Item" @ RM0 for every line — the "no logic" order summary.
function normalizeLive(raw: any): NormalizedCart {
  return {
    items: (raw?.items ?? []).map((it: any): NormalizedCartItem => {
      const v = it.product_variants ?? it.variant;
      const p = v?.products ?? it.product;
      const unit = v?.price_cents ?? p?.price_cents ?? it.unit_price_cents ?? 0;
      const qty = it.quantity ?? 1;
      const image =
        ((p?.product_images ?? []) as any[])
          .slice()
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))[0]?.url ??
        it.product?.image_url ??
        null;
      const variantLabel =
        [
          v?.product_packages?.title ?? it.variant?.package_title,
          v?.size ?? it.variant?.size,
          v?.color ?? it.variant?.color,
        ]
          .filter(Boolean)
          .join(" · ") || null;
      return {
        id: it.variant_id ?? it.id,
        variant_id: typeof it.variant_id === "string" ? it.variant_id : typeof v?.id === "string" ? v.id : null,
        line_key: it.line_key ?? "",
        customization: it.customer_input_snapshot ?? null,
        title: p?.title ?? it.product?.title ?? it.title ?? "Item",
        quantity: qty,
        unit_cents: unit,
        line_cents: it.line_cents ?? unit * qty,
        image_url: image,
        variant_label: variantLabel,
      };
    }),
    subtotal: raw?.subtotal ?? 0,
    shipping: raw?.shipping ?? 0,
    currency: raw?.currency ?? "MYR",
    // getCart computes this server-side (every line is a power_up).
    digital: raw?.all_digital === true,
    shipping_rates: (raw?.shipping_rates ?? []) as ShippingRate[],
    free_above_cents: raw?.free_above_cents ?? null,
    bundle_discount: raw?.bundle_discount ?? 0,
    signup_discount: raw?.signup_discount ?? 0,
    signup_pct: raw?.signup_pct ?? 0,
  };
}

function normalizePreview(raw: any): NormalizedCart {
  const items = (raw?.items ?? []) as any[];
  const digital = items.length > 0 && items.every((it) => it.product?.kind === "power_up");
  const subtotal = raw?.subtotal_cents ?? 0;
  const shipping = raw?.shipping_cents ?? 0;
  return {
    items: (raw?.items ?? []).map((it: any): NormalizedCartItem => {
      const qty = it.quantity ?? 1;
      const unit = it.unit_price_cents ?? (qty > 0 ? Math.round((it.line_cents ?? 0) / qty) : 0);
      return {
        id: it.variant_id ?? it.id,
        variant_id: typeof it.variant_id === "string" ? it.variant_id : typeof it.variant?.id === "string" ? it.variant.id : null,
        line_key: it.line_key ?? "",
        customization: it.customer_input_snapshot ?? null,
        title: it.product?.title ?? "Item",
        quantity: qty,
        unit_cents: unit,
        line_cents: it.line_cents ?? unit * qty,
        image_url: it.product?.image_url ?? null,
        variant_label:
          [it.variant?.package_title, it.variant?.size, it.variant?.color]
            .filter(Boolean)
            .join(" · ") || null,
      };
    }),
    subtotal,
    shipping,
    currency: items[0]?.product?.currency ?? "MYR",
    digital,
    shipping_rates: [],
    free_above_cents: raw?.free_above_cents ?? null,
    // The admin preview cart is a synthetic basket with no buyer behind it, so
    // there is no first-purchase history to grant a welcome discount against
    // and no bundle evaluation. Explicit zeros, not defaults.
    bundle_discount: 0,
    signup_discount: 0,
    signup_pct: 0,
  };
}

export function Checkout({ source, mode }: { source: CheckoutSource; mode: CheckoutMode }) {
  const { t } = useI18n();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();

  const fetchLive = useServerFn(getCart);
  const fetchPreview = useServerFn(getPreviewCart);
  const cartKey = source === "live" ? ["cart"] : ["preview-cart"];
  // The live cart server fn is auth-gated: calling it while signed out throws a
  // raw 401 Response, which surfaced as "Error: [object Response]" + blank
  // screen on /checkout for guests. Gate on the user and swallow rejections.
  const cartQuery = useQuery<any>({
    queryKey: cartKey,
    refetchOnMount: "always", // checkout always charges for the server's bag
    enabled: source === "preview" || !!user,
    queryFn: async (): Promise<any> => {
      return ((source === "live" ? await fetchLive() : await fetchPreview()) ?? {}) as any;
    },
  });

  const cart: NormalizedCart | null = cartQuery.data
    ? source === "live"
      ? normalizeLive(cartQuery.data)
      : normalizePreview(cartQuery.data)
    : null;

  const validateReward = useServerFn(validateRewardCode);
  const createOrder = useServerFn(createOrderFromCart);
  const createPreviewOrder = useServerFn(createPreviewCheckout);
  const fetchOffers = useServerFn(getStoreOffersPublic);

  const [step, setStep] = useState<"ship" | "pay">("ship");
  const [order, setOrder] = useState<any>(null);
  const [form, setForm] = useState({
    shipping_name: "",
    shipping_phone: "",
    shipping_address: "",
    shipping_city: "",
    shipping_postcode: "",
    shipping_country: "Malaysia",
    notes: "",
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [rewardInput, setRewardInput] = useState("");
  const [appliedReward, setAppliedReward] = useState<{
    code: string;
    percent: number;
    label: string;
    amountCents?: number;
    freeShipping?: boolean;
  } | null>(null);
  const [rewardError, setRewardError] = useState<string | null>(null);
  const [method, setMethod] = useState<"hitpay" | "duitnow">("hitpay");
  const [selectedGiftVariantId, setSelectedGiftVariantId] = useState<string | null>(null);
  const offersQuery = useQuery({
    queryKey: ["checkout-gwp-offer"], queryFn: () => fetchOffers(),
    enabled: source === "live" && step === "ship",
    staleTime: 60_000, retry: false, throwOnError: false,
  });
  const quoteQuery = useCommerceQuote({
    items: cartRowsToQuoteItems(cartQuery.data?.items ?? []),
    shipping_country: form.shipping_country,
    reward_code: appliedReward?.code ?? null,
    selected_gift_variant_id: selectedGiftVariantId,
  }, user?.id ?? null, !!user && step === "ship", source);
  const beginCheckoutTracked = useRef(false);

  const applyRewardMut = useMutation({
    mutationFn: (code: string) => validateReward({ data: { code } }),
    onSuccess: (res: any) => {
      if (res.valid) {
        setAppliedReward({
          code: res.code,
          percent: res.percent,
          label: res.label,
          amountCents: res.amountCents ?? 0,
          freeShipping: res.freeShipping ?? false,
        });
        setRewardError(null);
        if (String(res.code).startsWith("IFR-")) {
          toast.info("Account reward verified. Checkout will confirm eligibility and the exact saving.");
          return;
        }
        toast.success(
          mode === "sandbox"
            ? t("store.checkout.rewardAppliedSandbox", {
                code: res.code,
                percent: res.percent,
              })
            : t("store.checkout.rewardApplied", {
                code: res.code,
                percent: res.percent,
              }),
        );
      } else {
        setAppliedReward(null);
        setRewardError(res.message);
      }
    },
    onError: (e: any) => {
      setAppliedReward(null);
      setRewardError(e?.message ?? t("checkout.error.validateReward"));
    },
  });

  const liveOrderMut = useMutation({
    mutationFn: (data: any) => createOrder({ data }),
    onSuccess: (o) => {
      setOrder(o);
      setStep("pay");
    },
    onError: (e: any) => toast.error(e.message ?? t("checkout.error.createOrder")),
  });

  // FR-C05 / T024 — the quote is the source of truth for whether anything
  // ships: a null shipping_region means every line delivers without shipping
  // (digital download, power-up), so the address block is hidden. Fall back to
  // the cart's own hint until the quote resolves.
  const digital = quoteQuery.data ? quoteQuery.data.shipping_region === null : (cart?.digital ?? false);
  // FR-E05 — cart-level refusals get specific copy and, for a zero-total bag,
  // keep the shopper off the payment rail entirely.
  const refusal = quoteQuery.isError ? parseQuoteRefusal(quoteQuery.error) : null;
  const quoteErrorKey = refusal === "QUOTE_MIXED_CURRENCY" ? "commerce.quote.mixedCurrency"
    : refusal === "QUOTE_ZERO_TOTAL_USE_FREE_CLAIM" ? "commerce.quote.zeroTotal"
    : refusal === "QUOTE_SHIPPING_UNAVAILABLE" ? "commerce.quote.shippingUnavailable"
    : refusal === "QUOTE_SIGN_IN_REQUIRED" ? "commerce.quote.signInRequired"
    : "commerce.quote.error";

  const clearFieldErr = (key: string) =>
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  const submitShipping = (e: React.FormEvent) => {
    e.preventDefault();
    // Digital-only carts skip the postal address entirely.
    const parsed = digital ? DigitalContactSchema.safeParse(form) : ShippingSchema.safeParse(form);
    if (!parsed.success) {
      // Friendly, per-field guidance instead of Zod's raw "String must contain…".
      const fe = parsed.error.flatten().fieldErrors as Record<string, string[]>;
      const msgMap: Record<string, string> = {
        shipping_name: t("checkout.fix.name"),
        shipping_phone: t("checkout.fix.phone"),
        shipping_address: t("checkout.fix.address"),
        shipping_city: t("checkout.fix.city"),
        shipping_postcode: t("checkout.fix.postcode"),
        shipping_country: t("checkout.fix.country"),
      };
      const next: Record<string, string> = {};
      for (const k of Object.keys(fe)) if (msgMap[k]) next[k] = msgMap[k];
      setFieldErrors(next);
      toast.error(t("checkout.fixSummary"));
      const firstKey = Object.keys(next)[0];
      if (firstKey) {
        const el = document.getElementById(FIELD_EL_ID[firstKey] ?? firstKey);
        el?.focus();
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      return;
    }
    setFieldErrors({});
    if (!quoteQuery.data || quoteQuery.isFetching || quoteQuery.isError) {
        toast.error(t("commerce.quote.wait"));
        return;
    }
    if (source === "live") {
      // Canonical GA4: valid shipping/contact info submitted (live only,
      // server quote value — the same number the server will charge).
      const catalogItems = cart ? catalogCheckoutItems(cart, quoteQuery.data.lines) : null;
      if (catalogItems) {
        trackAddShippingInfo({
          items: catalogItems,
          value: (quoteQuery.data.grand_total_cents ?? 0) / 100,
          currency: cart?.currency ?? "MYR",
        });
      }
      liveOrderMut.mutate({
        ...parsed.data,
        reward_code: appliedReward?.code ?? null,
        selected_gift_variant_id: selectedGiftVariantId,
        expected_quote_hash: quoteQuery.data.quote_hash,
      });
    } else {
      // sandbox: defer order creation until payment step (needs payment_method)
      setStep("pay");
    }
  };

  const total = order?.commerce_quote?.grand_total_cents ?? quoteQuery.data?.grand_total_cents ?? 0;

  useEffect(() => {
    if (beginCheckoutTracked.current || !cart || cart.items.length === 0) return;
    // Sandbox/preview checkouts must not inflate production Meta or GA4.
    if (source !== "live" || !quoteQuery.data) return;
    const catalogItems = catalogCheckoutItems(cart, quoteQuery.data.lines);
    if (!catalogItems) return;
    beginCheckoutTracked.current = true;
    trackBeginCheckout({
      items: catalogItems,
      value: total / 100,
      currency: cart.currency,
    });
  }, [cart, total, source, quoteQuery.data]);

  if (source === "live" && !user) {
    return (
      <div data-testid="checkout-restricted" className="mx-auto max-w-md p-8 text-center">
        <p className="font-display text-base font-bold text-pearl">{t("cart.signIn")}</p>
        <p className="mt-2 text-xs text-mist">{t("checkout.restricted.body")}</p>
        <div className="mt-4 flex flex-col items-center gap-3">
          <Link
            to="/login"
            search={{ redirect: "/checkout" }}
            className="tap-44 inline-block rounded-full border border-gold/40 bg-gold/10 px-5 py-2 text-xs font-bold uppercase tracking-[0.18em] text-gold hover:bg-gold/20"
          >
            {t("common.signIn")}
          </Link>
          {/* Spec 016 FR-016-03: never a dead end for a signed-out shopper.
              Guest checkout starts from a product page (single item, no
              account cart), so send them back to pick it there. */}
          <Link
            to="/store"
            data-testid="checkout-restricted-guest"
            className="tap-44 inline-flex items-center text-xs font-semibold text-pearl underline underline-offset-4 hover:text-gold"
          >
            {t("checkout.restricted.guest")}
          </Link>
        </div>
      </div>
    );
  }

  if (cartQuery.isLoading) {
    return (
      <div data-testid="checkout-loading" className="p-8 text-center text-mist">
        {t("checkout.loading")}
      </div>
    );
  }

  if (cartQuery.isError) {
    return (
      <div role="alert" data-testid="checkout-failed" className="mx-auto max-w-md p-8 text-center">
        <p className="font-display text-base font-bold text-pearl">Couldn't load checkout</p>
        <p className="mt-2 text-xs text-mist">
          {(cartQuery.error as Error)?.message ||
            "We couldn't load your checkout details. Please try again."}
        </p>
        <button
          type="button"
          onClick={() => cartQuery.refetch()}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full border border-gold/40 bg-gold/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-gold hover:bg-gold/20"
        >
          <RefreshCw className="mr-2 h-4 w-4" />
          {t("common.tryAgain")}
        </button>
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div data-testid="checkout-empty" className="p-8 text-center">
        <p className="text-mist">{t("checkout.empty")}</p>
        <Link
          to={source === "preview" ? "/admin/store/preview" : "/store"}
          className="mt-3 inline-block text-emerald-400"
        >
          {t("home.browseStore")}
        </Link>
      </div>
    );
  }

  return (
    <div
      data-testid="checkout-success"
      className="mx-auto max-w-2xl p-5 pb-[calc(var(--bottom-nav-h)+3rem)]"
    >
      <div className="mb-1">
        <BackButton fallbackTo={source === "preview" ? "/admin/store/preview" : "/cart"} />
      </div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.28em] text-gold/80">
        {t("checkout.atelier")}
      </p>
      <h1 className="font-display text-3xl font-bold text-pearl">{t("checkout.title")}</h1>

      <div className="mt-4 flex items-center gap-3">
        <StepDot active={step === "ship"} done={step === "pay"} n={1} label={t("checkout.ship")} />
        <div
          className={`h-px flex-1 ${step === "pay" ? "bg-gradient-to-r from-gold to-emerald-500" : "bg-border"}`}
        />
        <StepDot active={step === "pay"} done={false} n={2} label={t("checkout.pay")} />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-[10px] text-mist">
        <span className="inline-flex items-center justify-center gap-1 rounded-full border border-emerald-900/40 bg-black/40 px-2 py-1 uppercase tracking-[0.16em] text-emerald-200/80">
          <Lock className="h-3 w-3" /> {t("checkout.sslSecure")}
        </span>
        <span className="inline-flex items-center justify-center gap-1 rounded-full border border-emerald-900/40 bg-black/40 px-2 py-1 uppercase tracking-[0.16em] text-emerald-200/80">
          <ShieldCheck className="h-3 w-3" /> {t("checkout.buyerProtection")}
        </span>
        <span className="inline-flex items-center justify-center gap-1 rounded-full border border-emerald-900/40 bg-black/40 px-2 py-1 uppercase tracking-[0.16em] text-emerald-200/80">
          {digital ? (
            <>
              <Zap className="h-3 w-3" /> {t("checkout.instantDelivery")}
            </>
          ) : (
            <>
              <Truck className="h-3 w-3" /> {t("checkout.trackedShipping")}
            </>
          )}
        </span>
      </div>

      {step === "ship" && (
        <form onSubmit={submitShipping} className="mt-6 space-y-4">
          <Field
            id="shipping_name"
            label={t("checkout.fullName")}
            value={form.shipping_name}
            autoComplete="name"
            error={fieldErrors.shipping_name}
            onChange={(v) => {
              setForm({ ...form, shipping_name: v });
              clearFieldErr("shipping_name");
            }}
          />
          <Field
            id="shipping_phone"
            label={t("checkout.phone")}
            value={form.shipping_phone}
            autoComplete="tel"
            inputMode="tel"
            error={fieldErrors.shipping_phone}
            onChange={(v) => {
              setForm({ ...form, shipping_phone: v });
              clearFieldErr("shipping_phone");
            }}
          />

          {digital ? (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-400/25 bg-amber-500/5 p-4">
              <Zap className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-pearl">{t("checkout.instantDelivery")}</p>
                <p className="text-[11px] leading-relaxed text-mist">{t("checkout.digitalNote")}</p>
                {user?.email && (
                  <p className="inline-flex items-center gap-1.5 text-[11px] text-amber-200/80">
                    <Mail className="h-3 w-3" />
                    {t("checkout.emailNote", { email: user.email })}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <>
              <div>
                <Label htmlFor="addr">{t("checkout.address")}</Label>
                <Textarea
                  id="addr"
                  value={form.shipping_address}
                  autoComplete="street-address"
                  aria-invalid={fieldErrors.shipping_address ? true : undefined}
                  className={fieldErrors.shipping_address ? "border-red-500/70" : undefined}
                  onChange={(e) => {
                    setForm({ ...form, shipping_address: e.target.value });
                    clearFieldErr("shipping_address");
                  }}
                />
                {fieldErrors.shipping_address && (
                  <p className="mt-1 text-[11px] text-red-400">{fieldErrors.shipping_address}</p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field
                  id="city"
                  label={t("checkout.city")}
                  value={form.shipping_city}
                  autoComplete="address-level2"
                  error={fieldErrors.shipping_city}
                  onChange={(v) => {
                    setForm({ ...form, shipping_city: v });
                    clearFieldErr("shipping_city");
                  }}
                />
                <Field
                  id="post"
                  label={t("checkout.postcode")}
                  value={form.shipping_postcode}
                  autoComplete="postal-code"
                  inputMode="numeric"
                  error={fieldErrors.shipping_postcode}
                  onChange={(v) => {
                    setForm({ ...form, shipping_postcode: v });
                    clearFieldErr("shipping_postcode");
                  }}
                />
              </div>
              <CountrySelect
                id="country"
                label={t("checkout.country")}
                value={form.shipping_country}
                availableRegions={source === "live" && cart ? cart.shipping_rates.map((r) => r.region) : undefined}
                error={fieldErrors.shipping_country}
                onChange={(v) => {
                  setForm({ ...form, shipping_country: v });
                  clearFieldErr("shipping_country");
                }}
              />
              <div>
                <Label htmlFor="notes">{t("checkout.notes")}</Label>
                <Textarea
                  id="notes"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
            </>
          )}

          <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <div>
              <Label htmlFor="reward">{t("checkout.reward")}</Label>
              <div className="mt-1 flex gap-2">
                <Input
                  id="reward"
                  value={rewardInput}
                  placeholder={t("checkout.rewardPlaceholder")}
                  onChange={(e) => {
                    setRewardInput(e.target.value.toUpperCase());
                    setRewardError(null);
                  }}
                  disabled={!!appliedReward}
                  aria-invalid={rewardError ? true : undefined}
                  aria-describedby={rewardError ? "reward-error" : undefined}
                  className="font-mono uppercase"
                />
                {appliedReward ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setAppliedReward(null);
                      setRewardInput("");
                      setRewardError(null);
                    }}
                  >
                    {t("checkout.remove")}
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!rewardInput.trim() || applyRewardMut.isPending}
                    aria-busy={applyRewardMut.isPending}
                    onClick={() => applyRewardMut.mutate(rewardInput.trim())}
                  >
                    {applyRewardMut.isPending ? `${t("checkout.apply")}…` : t("checkout.apply")}
                  </Button>
                )}
              </div>
              {appliedReward && (
                <p className="mt-2 text-[11px] text-emerald-400">
                  {t("checkout.rewardActive", {
                    code: appliedReward.code,
                    percent: appliedReward.percent,
                  })}
                  {mode === "sandbox" && ` · ${t("checkout.simulatedNotConsumed")}`}
                </p>
              )}
              {rewardError && (
                <p id="reward-error" role="alert" className="mt-2 text-[11px] text-red-400">
                  {rewardError}
                </p>
              )}
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-mist">
                {t("checkout.oneReward")}
              </p>
            </div>

            {source === "live" && (
              <GwpGiftPicker
                offer={offersQuery.data?.gwp ?? null}
                selectedId={selectedGiftVariantId}
                onChange={setSelectedGiftVariantId}
              />
            )}
            <CheckoutItemsSummary cart={cart} />
            {/* A failed refetch keeps stale data mounted but disables Continue;
                say why and offer Retry instead of a silent dead button. */}
            {/* A personalised bag line needs its printing chosen (or re-chosen):
                name the line(s) and send the shopper to the bag to fix them. */}
            {quoteQuery.isError && parseQuoteLineIssues(quoteQuery.error).length > 0 ? (
              <div role="alert" data-testid="commerce-quote-line-issues" className="space-y-2 rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 text-sm">
                <p className="font-semibold text-amber-100">
                  {t("commerce.lineIssue.summary", { count: parseQuoteLineIssues(quoteQuery.error).length })}
                </p>
                <ul className="list-disc ps-5 text-xs text-amber-100/90">
                  {parseQuoteLineIssues(quoteQuery.error).map((issue) => {
                    const line = cart?.items.find((item) => item.id === issue.variantId);
                    return <li key={`${issue.code}:${issue.variantId}`}>
                      {line ? `${line.title}${line.variant_label ? ` · ${line.variant_label}` : ""}: ` : ""}
                      {t(issue.code === "QUOTE_LINE_CONFIG_STALE" ? "commerce.lineIssue.stale" : "commerce.lineIssue.needsPrinting")}
                    </li>;
                  })}
                </ul>
                <Button type="button" variant="outline" className="min-h-[44px]"
                  onClick={() => nav({ to: (source === "live" ? "/cart" : "/admin/store/preview/cart") as any })}>
                  {t("commerce.lineIssue.reviewBag")}
                </Button>
              </div>
            ) : quoteQuery.data && quoteQuery.isError && (
              <div role="alert" data-testid="commerce-quote-stale-error" className="space-y-1 text-sm">
                <p className="text-rose-300">{t(quoteErrorKey)}</p>
                <Button type="button" variant="ghost" onClick={() => quoteQuery.refetch()}><RefreshCw className="me-2 h-4 w-4" />{t("common.retry")}</Button>
              </div>
            )}
            {(
              // Zero-flicker quote: settled data stays mounted through background
              // refetches (never swap back to a loader), and the loader itself is
              // a size-matched skeleton so skeleton→content has no layout shift
              // at 360px. Error keeps the same reserved height.
              quoteQuery.isError && parseQuoteLineIssues(quoteQuery.error).length > 0 ? null :
              quoteQuery.data ? <CommerceQuoteSummary quote={quoteQuery.data} /> :
              quoteQuery.isError ? (
              <div role="alert" data-testid={refusal ? `checkout-quote-refusal-${refusal}` : "commerce-quote-error"} className="min-h-[160px] space-y-2 text-sm">
                <p className="text-mist">{t(quoteErrorKey)}</p>
                <Button type="button" variant="ghost" onClick={() => quoteQuery.refetch()}><RefreshCw className="me-2 h-4 w-4" />{t("common.retry")}</Button>
              </div>
              ) : (
              <div role="status" aria-busy="true" aria-label={t("commerce.quote.loading")} data-testid="commerce-quote-skeleton" className="min-h-[160px] animate-pulse space-y-2 text-sm">
                <span className="sr-only">{t("commerce.quote.loading")}</span>
                <div aria-hidden="true" className="flex justify-between gap-4"><span className="h-4 w-1/3 rounded bg-white/10" /><span className="h-4 w-16 shrink-0 rounded bg-white/10" /></div>
                <div aria-hidden="true" className="flex justify-between gap-4"><span className="h-4 w-2/5 rounded bg-white/10" /><span className="h-4 w-16 shrink-0 rounded bg-white/10" /></div>
                <div aria-hidden="true" className="flex justify-between gap-4"><span className="h-4 w-1/4 rounded bg-white/10" /><span className="h-4 w-16 shrink-0 rounded bg-white/10" /></div>
                <div aria-hidden="true" className="flex justify-between gap-4"><span className="h-4 w-1/5 rounded bg-white/10" /><span className="h-4 w-16 shrink-0 rounded bg-white/10" /></div>
                <div aria-hidden="true" className="border-t border-border pt-3"><div className="flex justify-between gap-4"><span className="h-4 w-1/4 rounded bg-white/10" /><span className="h-4 w-20 shrink-0 rounded bg-white/10" /></div></div>
              </div>
              )
            )}
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={liveOrderMut.isPending || !quoteQuery.data || quoteQuery.isFetching || quoteQuery.isError}
          >
            {source === "live" && liveOrderMut.isPending
              ? t("checkout.creatingOrder")
              : t("checkout.continue")}
          </Button>
        </form>
      )}

      {step === "pay" && (
        <PaymentStep
          mode={mode}
          source={source}
          form={form}
          cart={cart}
          digital={digital}
          total={total}
          appliedReward={appliedReward}
          liveOrder={order}
          expectedQuoteHash={quoteQuery.data?.quote_hash}
          onSandboxComplete={(orderId) => {
            qc.invalidateQueries({ queryKey: ["preview-cart"] });
            nav({
              to: "/admin/store/preview/order/$id" as any,
              params: { id: orderId } as any,
            });
          }}
          onLiveDuitNowComplete={(orderId) => {
            nav({
              to: "/checkout/success",
              search: { order_id: orderId } as any,
            });
          }}
          onLiveHitpayComplete={(orderId) => {
            qc.invalidateQueries({ queryKey: ["cart"] });
            nav({
              to: "/checkout/success",
              search: { order_id: orderId } as any,
            });
          }}
          setMethod={setMethod}
          method={method}
        />
      )}
    </div>
  );
}

export function CheckoutItemsSummary({ cart }: { cart: NormalizedCart }) {
  const { t } = useI18n();
  const itemCount = cart.items.reduce((n, it) => n + it.quantity, 0);
  return (
    <div className="space-y-3">
      {cart.items.length > 0 && (
        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-mist">
            {t("checkout.orderSummary", { count: itemCount })}
          </p>
          {cart.items.map((it) => (
            <div key={`${it.id}:${it.line_key}`} className="flex items-center gap-3">
              <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-onyx/40 ring-1 ring-border">
                {it.image_url ? (
                  <img src={it.image_url} alt={it.title} className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full w-full place-items-center text-mist">
                    <ShoppingBag className="h-5 w-5" />
                  </div>
                )}
                <span className="absolute -right-1 -top-1 grid h-5 min-w-5 items-center justify-center rounded-full bg-gradient-gold px-1 text-center font-mono text-[10px] font-bold tabular-nums text-onyx ring-2 ring-card">
                  {it.quantity}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-pearl">{it.title}</p>
                {it.variant_label && (
                  <p className="truncate text-[11px] text-mist">{it.variant_label}</p>
                )}
                {it.customization?.display?.length ? (
                  <p className="text-[11px] text-gold/90">
                    {it.customization.display.map((part) => part.value).join(" / ")}
                  </p>
                ) : null}
                {it.quantity > 1 && (
                  <p className="text-[10px] text-mist">
                    {fmt(it.unit_cents, cart.currency)} × {it.quantity}
                  </p>
                )}
              </div>
              <p className="shrink-0 text-sm font-bold tabular-nums text-pearl">
                {fmt(it.line_cents, cart.currency)}
              </p>
            </div>
          ))}
          <div className="h-px bg-border" />
        </div>
      )}
    </div>
  );
}

function PaymentStep({
  mode,
  source,
  form,
  cart,
  digital,
  total,
  appliedReward,
  liveOrder,
  expectedQuoteHash,
  method,
  setMethod,
  onSandboxComplete,
  onLiveDuitNowComplete,
  onLiveHitpayComplete,
}: {
  mode: CheckoutMode;
  source: CheckoutSource;
  form: any;
  cart: NormalizedCart;
  digital: boolean;
  total: number;
  appliedReward: { code: string; percent: number } | null;
  liveOrder: any;
  expectedQuoteHash?: string;
  method: "hitpay" | "duitnow";
  setMethod: (m: "hitpay" | "duitnow") => void;
  onSandboxComplete: (orderId: string) => void;
  onLiveDuitNowComplete: (orderId: string) => void;
  onLiveHitpayComplete: (orderId: string) => void;
}) {
  if (mode === "real") {
    return (
      <RealPaymentStep
        order={liveOrder}
        digital={digital}
        method={method}
        setMethod={setMethod}
        onDuitNowComplete={onLiveDuitNowComplete}
        onHitpayComplete={onLiveHitpayComplete}
      />
    );
  }
  return (
    <SandboxPaymentStep
      form={form}
      cart={cart}
      total={total}
      appliedReward={appliedReward}
      expectedQuoteHash={expectedQuoteHash}
      onComplete={onSandboxComplete}
    />
  );
}

function whatsAppClaimFailureCode(error: unknown): "existing_hitpay" | "in_progress" | "uncertain" {
  const message = typeof error === "string"
    ? error
    : error && typeof error === "object" && "message" in error && typeof error.message === "string"
      ? error.message
      : "";
  if (message.includes("[payment_attempt_exists]")) return "existing_hitpay";
  if (message.includes("[payment_in_progress]")) return "in_progress";
  return "uncertain";
}

function RealPaymentStep({
  order,
  digital,
  method,
  setMethod,
  onDuitNowComplete,
  onHitpayComplete,
}: {
  order: any;
  digital: boolean;
  method: "hitpay" | "duitnow";
  setMethod: (m: "hitpay" | "duitnow") => void;
  onDuitNowComplete: (orderId: string) => void;
  onHitpayComplete: (orderId: string) => void;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const methods = useRealtimePaymentMethods("store");
  const resolveRails = useServerFn(getOrderCheckoutRails);

  const resolvedQuery = useQuery({
    queryKey: ["checkout-rails", "store", order?.id],
    queryFn: async () => {
      const response = await resolveRails({ data: {
        order_id: order.id,
        ...(order.guest_token ? { guest_token: order.guest_token } : {}),
      } });
      if (!CheckoutRailsResponseSchema.safeParse(response).success) {
        throw new Error("[rail_resolution_failed] Payment options response is invalid — retry checkout");
      }
      // Validate at the server-function response boundary without replacing or
      // stripping fields from the server's result.
      return response;
    },
    enabled: Boolean(order?.id),
    retry: false,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: methods.isLive ? false : 15_000,
  });

  // A fresh server result is required before a payment action can run. During a
  // refresh, keep cached server-resolved labels visible but make them inert.
  const effectiveRails = useMemo<("hitpay" | "duitnow" | "whatsapp")[] | null>(() => {
    if (!order?.id) return null;
    if (resolvedQuery.fetchStatus === "fetching") return null;
    if (resolvedQuery.fetchStatus === "paused") return null;
    if (resolvedQuery.isPending) return null;
    if (resolvedQuery.isError || !resolvedQuery.data?.rails) return [];
    return resolvedQuery.data.rails;
  }, [order?.id, resolvedQuery.isPending, resolvedQuery.fetchStatus, resolvedQuery.isError, resolvedQuery.data]);

  const railsLoading = effectiveRails === null;
  const rails = effectiveRails ?? [];
  // Cached rails are not usable while a refresh is running or after it failed.
  // Keep the retry state explicit when a background read fails with stale data.
  const railResolutionFailed = resolvedQuery.fetchStatus === "paused" ||
    (resolvedQuery.fetchStatus === "idle" &&
      (resolvedQuery.isError || (!resolvedQuery.data && !resolvedQuery.isPending)));
  const railsVerified = !railsLoading && !railResolutionFailed;
  const displayRails = resolvedQuery.data?.rails ?? rails;
  const noCommonRail = Boolean(
    !railsLoading && !railResolutionFailed && resolvedQuery.data && resolvedQuery.data.rails.length === 0 &&
      !resolvedQuery.data.free && resolvedQuery.data.limited_by.length > 0,
  );
  const railsEmpty = !railsLoading && !railResolutionFailed && rails.length === 0 && !resolvedQuery.data?.free && !noCommonRail;

  const showHitpay = displayRails.includes("hitpay");
  const showDuitNow = displayRails.includes("duitnow");
  const showWhatsApp = displayRails.includes("whatsapp");

  // A server refusal means the rail matrix moved under the shopper. Say so and
  // re-read both sources instead of letting the click fail silently.
  const lastRailError = useRef<string | null>(null);
  useEffect(() => {
    const err = resolvedQuery.error;
    if (!err) return;
    const msg = err instanceof Error ? err.message : "";
    if (!/\[(rail_not_allowed_for_domain|rail_not_ready|no_common_payment_rail)\]/.test(msg)) return;
    if (lastRailError.current === msg) return;
    lastRailError.current = msg;
    toast.error("Payment options changed — refreshed");
    void methods.refetch();
    void resolvedQuery.refetch();
  }, [resolvedQuery.error, resolvedQuery, methods]);

  useEffect(() => {
    if (!showDuitNow && method === "duitnow" && showHitpay) setMethod("hitpay");
    if (!showHitpay && method === "hitpay" && showDuitNow) setMethod("duitnow");
  }, [showDuitNow, showHitpay, method, setMethod]);
  const startHitpay = useServerFn(startHitpayCheckout);
  const submitProof = useServerFn(submitDuitNowProof);
  const getQr = useServerFn(getDuitnowQrPublicUrl);
  const getUploadUrl = useServerFn(getReceiptUploadUrl);
  const markOrder = useServerFn(markFlexOrderState);
  const analyzeReceipt = useServerFn(analyzeDuitNowReceipt);
  const submitWhatsAppClaim = useServerFn(submitWhatsAppOrderClaim);
  const [whatsAppClaim, setWhatsAppClaim] = useState<{
    orderId: string;
    inquiry: ReturnType<typeof whatsappOrderInquiry>;
  } | null>(null);
  const claimInFlight = useRef(false);
  const claim = whatsAppClaim?.orderId === order?.id ? whatsAppClaim : null;
  const whatsAppClaimMut = useMutation({
    mutationFn: () => submitWhatsAppClaim({
      data: {
        order_id: order.id,
        ...(order.guest_token ? { guest_token: order.guest_token } : {}),
      },
    }),
    onSuccess: (result) => {
      const inquiry = whatsappOrderInquiry(result.whatsapp_number, order.id);
      setWhatsAppClaim({ orderId: order.id, inquiry });
      if (inquiry) openWhatsAppChat(inquiry, { context: "whatsapp_checkout" });
    },
    onError: () => {
      void methods.refetch();
      void resolvedQuery.refetch();
    },
  });
  const claimFailureCode = whatsAppClaimFailureCode(whatsAppClaimMut.error);
  // These refusals happen before a WhatsApp claim is written. An existing
  // HitPay attempt can be resumed; an in-flight attempt needs reconciliation.
  const existingHitpayAttempt = whatsAppClaimMut.isError && claimFailureCode === "existing_hitpay";
  const paymentInProgress = whatsAppClaimMut.isError && claimFailureCode === "in_progress";

  const qr = useQuery({
    queryKey: ["duitnow-qr"], queryFn: () => getQr(), enabled: method === "duitnow",
    staleTime: 0, refetchOnMount: "always", refetchOnWindowFocus: "always", refetchOnReconnect: "always",
    refetchInterval: methods.isLive ? false : 15_000,
  });
  // A cached QR is only scannable after the latest read has succeeded. Keep a
  // fixed-size placeholder during revalidation so the checkout layout stays put.
  const currentQrUrl = railsVerified && rails.includes("duitnow") && methods.isOnline && qr.isSuccess && qr.fetchStatus === "idle" && qr.data?.url
    ? qr.data.url
    : null;
  const qrChecking = railsVerified && methods.isOnline &&
    (qr.isPending || qr.isFetching || qr.fetchStatus === "paused");
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [embed, setEmbed] = useState<{
    url: string;
    id: string;
    mode: "sandbox" | "live";
    orderId: string;
  } | null>(null);

  const startHitpayMut = useMutation({
    mutationFn: () => startHitpay({ data: { order_id: order.id } }),
    // Store checkout uses the same in-app HitPayEmbed drop-in as flex-league
    // entry — no navigation away, webhook still owns the paid-flip. The
    // browser redirect is only a legacy fallback; keep it as a graceful
    // last-resort if the drop-in fields are missing.
    onSuccess: (res: any) => {
      if (res?.url && res?.payment_request_id && res?.order_id && res?.mode) {
        // Canonical GA4: payment method presented to the shopper (HitPay
        // rail). Identity/values come from the server-created order items +
        // quote — the same numbers the server will charge, never cart math.
        const q: any = order?.commerce_quote ?? {};
        const payItems: any[] = Array.isArray(order?.order_items) ? order.order_items : [];
        trackAddPaymentInfo({
          items: payItems.map((oi: any) => ({
            item_id: String(oi.product_id ?? oi.variant_id ?? "unknown"),
            item_name: String(oi.product_title ?? "Item"),
            price: Number(oi.unit_price_cents ?? 0) / 100,
            quantity: Number(oi.quantity ?? 1),
            currency: String(q.currency ?? order?.currency ?? "MYR"),
          })),
          value: Number(q.grand_total_cents ?? order?.grand_total_cents ?? 0) / 100,
          currency: String(q.currency ?? order?.currency ?? "MYR"),
        });
        setEmbed({
          url: res.url,
          id: res.payment_request_id,
          mode: res.mode,
          orderId: res.order_id,
        });
        return;
      }
      window.location.href = res.url;
    },
    onError: (e: any) => toast.error(e.message ?? t("checkout.error.startPayment")),
  });

  const onReceiptFile = async (file: File) => {
    if (!order || !railsVerified || !rails.includes("duitnow")) return;
    const lower = file.name.toLowerCase();
    const looksImage =
      file.type === "image/png" ||
      file.type === "image/jpeg" ||
      file.type === "image/jpg" ||
      file.type === "image/heic" ||
      file.type === "image/heif" ||
      /\.(png|jpe?g|heic|heif)$/.test(lower);
    if (!looksImage) {
      toast.error(t("checkout.error.screenshotsOnly"));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error(t("checkout.error.receiptSize"));
      return;
    }
    setUploading(true);
    try {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const { signedUrl, path } = await getUploadUrl({
        data: { order_id: order.id, ext },
      });
      const res = await fetch(signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!res.ok) throw new Error(t("checkout.error.uploadFailed"));
      setReceiptPath(path);
      toast.success(t("checkout.receiptUploaded"));
    } catch (e: any) {
      toast.error(e.message ?? t("checkout.error.uploadFailed"));
    } finally {
      setUploading(false);
    }
  };

  const submitProofMut = useMutation({
    mutationFn: () => submitProof({ data: { order_id: order.id, receipt_path: receiptPath! } }),
    onSuccess: (res: any) => {
      if (res?.payment_id) {
        // Best-effort OCR; the receipt is already pending admin review even if
        // the AI gateway is unavailable.
        analyzeReceipt({ data: { payment_id: res.payment_id } }).catch(() => {});
      }
      const wa = res?.whatsapp_number;
      if (wa) {
        const msg = t("store.checkout.duitNowWhatsAppMsg", {
          orderId: order.id.slice(0, 8),
          amount: fmt(order.total_cents, order.currency),
        });
        openWhatsAppShare(msg, { context: "duitnow_proof" });
      }
      onDuitNowComplete(order.id);
    },
    onError: (e: any) => toast.error(e.message ?? t("checkout.error.submitProof")),
  });

  const onStartHitpay = useOnceAction(() => startHitpayMut.mutate(), 900);
  const onSubmitProof = useOnceAction(() => submitProofMut.mutate(), 900);

  if (!order) return null;

  return (
    <div className="mt-6 space-y-5">
      <div className="rounded-2xl border border-border bg-card p-4">
        <p className="text-xs uppercase tracking-[0.2em] text-mist">{t("checkout.order")}</p>
        <p className="font-mono text-sm text-pearl">{order.id.slice(0, 8)}</p>
        {/* The server applies the first-purchase welcome discount and any bundle
            discount at order creation (signup_discount_cents /
            bundle_discount_cents on the order row). This block previously
            listed only the member rows, so a first-time buyer saw a reduced
            total with nothing explaining where the reduction came from — and no
            confirmation that the welcome discount had actually been granted. */}
        {order.commerce_quote ? <div className="mt-3"><CommerceQuoteSummary quote={order.commerce_quote} /></div> : <>
        {(() => {
          const hasMember = (order.member_discount_cents ?? 0) > 0;
          const hasSignup = (order.signup_discount_cents ?? 0) > 0;
          const hasBundle = (order.bundle_discount_cents ?? 0) > 0;
          const hasShipDiscount = (order.member_shipping_discount_cents ?? 0) > 0;
          if (!hasMember && !hasSignup && !hasBundle && !hasShipDiscount) return null;

          const memberBeats =
            (order.member_discount_cents ?? 0) >= (order.signup_discount_cents ?? 0);
          return (
            <div className="mt-3 space-y-1 border-t border-border pt-3">
              {hasBundle && (
                <Row
                  label={t("checkout.bundleDiscount")}
                  value={`- ${fmt(order.bundle_discount_cents, order.currency)}`}
                />
              )}
              {hasMember && memberBeats && (
                <Row
                  label={t("checkout.memberDiscount", {
                    percent: order.member_discount_pct ?? 0,
                  })}
                  value={`- ${fmt(order.member_discount_cents, order.currency)}`}
                />
              )}
              {hasSignup && !memberBeats && (
                <Row
                  label={t("checkout.signupDiscount", {
                    percent: order.signup_discount_pct ?? 0,
                  })}
                  value={`- ${fmt(order.signup_discount_cents, order.currency)}`}
                />
              )}
              {hasShipDiscount && <Row label={t("checkout.freeShipping")} value={t("cart.free")} />}
            </div>
          );
        })()}
        <p className="mt-1 text-2xl font-bold text-pearl">
          {fmt(order.total_cents, order.currency)}
        </p>
        </>}
      </div>

      {claim ? (
        <section role="status" className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-pearl">
          <p className="font-semibold">WhatsApp request awaiting review</p>
          <p className="text-xs text-mist">Your payment is not confirmed. Contact the store to complete your request; the team will review it.</p>
          {claim.inquiry ? (
            <div className="space-y-2">
              <a href={claim.inquiry.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg border border-amber-400/40 px-3 text-xs font-semibold text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300">
                Open WhatsApp
              </a>
              <p className="break-words text-xs text-mist">If WhatsApp did not open, message {claim.inquiry.phone}:</p>
              <p className="select-all break-words text-xs text-pearl">{claim.inquiry.message}</p>
              <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={async () => {
                try {
                  if (!navigator.clipboard) throw new Error("Clipboard unavailable");
                  await navigator.clipboard.writeText(claim.inquiry!.message);
                  toast.success("Message copied");
                } catch {
                  toast.error("Select and copy the message above");
                }
              }}>Copy message</Button>
            </div>
          ) : (
            <p className="text-xs text-mist">The store contact is unavailable. Open your orders and contact support with this order reference.</p>
          )}
          <Link to="/orders" className="inline-flex min-h-11 items-center text-xs font-semibold text-amber-200 underline underline-offset-4">View orders</Link>
        </section>
      ) : (
      <fieldset disabled={whatsAppClaimMut.isPending} className="min-w-0 space-y-5">
      {railsLoading && !railResolutionFailed && (
        <p role="status" aria-live="polite" className="text-xs text-mist">Checking payment options…</p>
      )}
      {!existingHitpayAttempt && !paymentInProgress && railResolutionFailed && (
        <div role="alert" className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
          <p>Payment options could not be checked. Check your connection and try again, or view your order before starting another checkout.</p>
          <Button type="button" variant="outline" size="sm" className="mt-3 min-h-11" onClick={() => void resolvedQuery.refetch()}>Retry payment options</Button>
          <Link to="/orders" className="ms-3 inline-flex min-h-11 items-center underline underline-offset-4">View orders</Link>
        </div>
      )}
      {!whatsAppClaimMut.isError && noCommonRail && resolvedQuery.data && (
        <div
          role="alert"
          data-testid="no-common-payment-rail-card"
          className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5 text-sm"
        >
          <p className="font-semibold text-pearl">Items require different payment methods</p>
          <p className="mt-1 text-xs text-mist">
            Some items in your order cannot be purchased together under the same payment method:
          </p>
          <ul className="mt-3 space-y-1.5 text-xs text-amber-200">
            {resolvedQuery.data.limited_by.map((item) => (
              <li key={item.product_id} className="flex justify-between">
                <span>{item.title}</span>
                <span className="text-mist uppercase">Allowed: {item.rails.join(", ")}</span>
              </li>
            ))}
          </ul>
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate({ to: "/cart" })}
            className="mt-4 w-full border-amber-400/40 text-amber-300 hover:bg-amber-400/10"
          >
            Split order in bag
          </Button>
        </div>
      )}

      {!whatsAppClaimMut.isError && railsEmpty && (
        <div
          role="status"
          className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-center text-xs text-amber-200"
        >
          <p>Checkout is paused, please try again shortly.</p>
        </div>
      )}

      {whatsAppClaimMut.isError && !embed && (
        <div role="alert" className="space-y-2 text-xs text-amber-200">
          <p>{existingHitpayAttempt
            ? "A HitPay checkout already exists for this order. Resume it below."
            : paymentInProgress
              ? "A payment is in progress. Check your order before trying another payment."
              : "We couldn't confirm the request was recorded. Retry WhatsApp or check your order before using another payment method."}</p>
          <Link to="/orders" className="inline-flex min-h-11 items-center underline underline-offset-4">View orders</Link>
        </div>
      )}

      {!embed && !startHitpayMut.isPending && (railsLoading && !railResolutionFailed && displayRails.length === 0 && (order?.total_cents ?? 0) > 0 ? (
        <div className="grid grid-cols-2 gap-3" aria-hidden>
          <div className="h-[68px] animate-pulse rounded-xl border border-border bg-card/60 motion-reduce:animate-none" />
          <div className="h-[68px] animate-pulse rounded-xl border border-border bg-card/60 motion-reduce:animate-none" />
        </div>
      ) : (
        <div className={showDuitNow ? "grid grid-cols-2 gap-3" : "grid grid-cols-1 gap-3"}>
          {showHitpay && !whatsAppClaimMut.isError && (
            <PayOpt
              active={method === "hitpay"}
              title={t("checkout.cardFpxWallet")}
              sub={t("checkout.poweredByHitPay")}
              disabled={!railsVerified}
              onClick={() => setMethod("hitpay")}
            />
          )}
          {showDuitNow && !whatsAppClaimMut.isError && (
            <PayOpt
              active={method === "duitnow"}
              title={t("store.checkout.duitNowQr")}
              sub={t("checkout.manualTransfer")}
              disabled={!railsVerified}
              onClick={() => setMethod("duitnow")}
            />
          )}
        </div>
      ))}
      {showWhatsApp && !existingHitpayAttempt && !paymentInProgress && (
        <div className="space-y-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full"
            disabled={!railsVerified || whatsAppClaimMut.isPending || startHitpayMut.isPending || submitProofMut.isPending || uploading || Boolean(embed)}
            onClick={async () => {
              if (claimInFlight.current) return;
              claimInFlight.current = true;
              try {
                await whatsAppClaimMut.mutateAsync();
              } catch (error) {
                const code = whatsAppClaimFailureCode(error);
                toast.error(code === "existing_hitpay"
                  ? "A HitPay checkout already exists. Resume it below."
                  : code === "in_progress"
                    ? "A payment is in progress. Check your order."
                    : "We couldn't confirm the request. Retry WhatsApp or check your order.");
              } finally {
                claimInFlight.current = false;
              }
            }}
          >
            {whatsAppClaimMut.isPending ? "Recording request…" : "Continue on WhatsApp"}
          </Button>
        </div>
      )}

      {!embed && (existingHitpayAttempt || (railsVerified && showHitpay && !whatsAppClaimMut.isError && method === "hitpay")) && (
        <AsyncButton
          className="w-full"
          onClick={async () => {
            await startHitpayMut.mutateAsync();
          }}
          disabled={startHitpayMut.isPending}
        >
          {startHitpayMut.isPending ? t("checkout.openingSecure") : existingHitpayAttempt ? "Resume HitPay checkout" : t("checkout.paySecurely")}
        </AsyncButton>
      )}

      {embed && (!whatsAppClaimMut.isError || existingHitpayAttempt) && (
        <div className="space-y-3">
          <p className="text-[11px] text-mist">{t("checkout.embeddedPaymentHelp")}</p>
          <HitPayEmbed
            url={embed.url}
            paymentRequestId={embed.id}
            mode={embed.mode}
            onSuccess={() => {
              toast.message(t("checkout.paymentSubmitted"));
              onHitpayComplete(embed.orderId);
            }}
            onClose={() => {
              // User closed the drop-in without paying — flip the still-
              // pending order to `abandoned` so inventory/UX isn't stuck.
              // Late webhooks can still reconcile (idempotent server-side).
              markOrder({ data: { order_id: embed.orderId, state: "abandoned" } }).catch(() => {});
              setEmbed(null);
            }}
            onError={(e: any) => {
              toast.error(t("checkout.paymentFailed"), {
                description: e?.message ?? t("checkout.tryAgainOrDuitNow"),
              });
              markOrder({ data: { order_id: embed.orderId, state: "failed" } }).catch(() => {});
              setEmbed(null);
            }}
          />
          <Button
            variant="outline"
            className="w-full"
            onClick={() => {
              markOrder({ data: { order_id: embed.orderId, state: "abandoned" } }).catch(() => {});
              setEmbed(null);
            }}
          >
            {t("checkout.cancelMethod")}
          </Button>
        </div>
      )}

      {showDuitNow && !whatsAppClaimMut.isError && !embed && !startHitpayMut.isPending && method === "duitnow" && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-500/30 bg-card p-5 text-center">
            <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
              <QrCode className="h-4 w-4" />
            </div>
            <p className="mt-2 text-xs uppercase tracking-[0.2em] text-mist">
              {t("checkout.scanAndPay", { amount: fmt(order.total_cents, order.currency) })}
            </p>
            {currentQrUrl ? (
              <>
                <div className="mx-auto mt-3 flex aspect-square w-full max-w-[260px] items-center justify-center overflow-hidden rounded-2xl bg-white p-3">
                  <img src={currentQrUrl} alt={t("checkout.duitnowQrAlt")} className="block h-full w-full object-contain" />
                </div>
                <a href={currentQrUrl} download="duitnow-qr.png" className="mt-3 inline-flex min-h-11 items-center gap-2 text-xs uppercase tracking-[0.2em] text-emerald-400">
                  <Download className="h-3 w-3" /> {t("checkout.downloadQr")}
                </a>
              </>
            ) : (
              <div className="mx-auto mt-3 flex aspect-square w-full max-w-[260px] items-center justify-center overflow-hidden rounded-2xl border border-border bg-card/50 p-4 text-center">
                {railResolutionFailed ? (
                  <p className="text-sm text-mist" aria-hidden="true">Payment options need checking</p>
                ) : railsLoading ? (
                  <p className="text-sm text-mist" role="status" aria-live="polite">Checking payment options…</p>
                ) : qrChecking ? (
                  <p className="text-sm text-mist" role="status" aria-live="polite">Checking the payment QR…</p>
                ) : (
                  <p className="text-sm text-mist" aria-hidden="true">Payment QR unavailable</p>
                )}
              </div>
            )}
            {!currentQrUrl && railsVerified && !qrChecking && (!methods.isOnline || qr.isError) ? (
              <div className="mt-3 text-sm text-mist" role="alert">
                Payment QR is unavailable. We could not check the payment QR. Choose another payment method or
                <button type="button" className="ms-2 inline-flex min-h-11 items-center underline" onClick={() => void qr.refetch()}>Retry</button>.
              </div>
            ) : !currentQrUrl && railsVerified && !qrChecking ? (
              <div className="mt-3 text-sm text-mist" role="alert">
                Payment QR is unavailable. It is disabled or not configured. Choose another payment method.
                <button type="button" className="ms-2 inline-flex min-h-11 items-center underline" onClick={() => void qr.refetch()}>Retry</button>
              </div>
            ) : null}
            <p className="mt-3 text-xs text-mist">
              {t("checkout.useReferenceBefore")}{" "}
              <span className="font-mono text-pearl">{order.id.slice(0, 8)}</span>{" "}
              {t("checkout.useReferenceAfter")}
            </p>
          </div>

          <div>
            <Label className="mb-2 block">{t("checkout.uploadReceipt")}</Label>
            <label className={`flex items-center justify-between rounded-2xl border border-dashed border-border bg-card p-4 ${railsVerified ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}>
              <div className="flex items-center gap-3">
                {receiptPath ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                ) : (
                  <Upload className="h-5 w-5 text-mist" />
                )}
                <span className="text-sm text-pearl">
                  {uploading
                    ? t("checkout.uploading")
                    : receiptPath
                      ? t("checkout.receiptAttached")
                      : t("checkout.chooseScreenshot")}
                </span>
              </div>
              <input
                type="file"
                accept="image/png,image/jpeg,image/jpg,image/heic,image/heif"
                className="hidden"
                disabled={!railsVerified}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onReceiptFile(f);
                }}
              />
            </label>
          </div>

          <Button
            className="w-full"
            disabled={!railsVerified || !rails.includes("duitnow") || !receiptPath || submitProofMut.isPending}
            onClick={onSubmitProof}
          >
            {submitProofMut.isPending ? t("checkout.submitting") : t("checkout.submitReview")}
          </Button>
        </div>
      )}
      </fieldset>
      )}
    </div>
  );
}

function SandboxPaymentStep({
  form,
  cart,
  total,
  appliedReward,
  expectedQuoteHash,
  onComplete,
}: {
  form: any;
  cart: NormalizedCart;
  total: number;
  appliedReward: { code: string; percent: number } | null;
  expectedQuoteHash?: string;
  onComplete: (orderId: string) => void;
}) {
  const { t } = useI18n();
  const createOrder = useServerFn(createPreviewCheckout);
  const simulate = useServerFn(simulatePreviewPayment);

  const [payMethod, setPayMethod] = useState<"hitpay_card" | "hitpay_duitnow" | "manual">(
    "hitpay_card",
  );
  const [terminal, setTerminal] = useState<{
    orderId: string;
    total: number;
  } | null>(null);
  const [terminalState, setTerminalState] = useState<"idle" | "processing" | "success" | "failed">(
    "idle",
  );

  const create = useMutation({
    mutationFn: () =>
      createOrder({
        data: {
          shipping_name: form.shipping_name,
          shipping_phone: form.shipping_phone,
          // Digital carts hide the postal fields; the preview schema still
          // requires them, so send harmless sandbox sentinels when empty.
          shipping_address: form.shipping_address || "Digital — no shipping",
          shipping_city: form.shipping_city || "—",
          shipping_postcode: form.shipping_postcode || "00000",
          shipping_country: form.shipping_country || "MY",
          notes: form.notes,
          payment_method: payMethod,
          expected_quote_hash: expectedQuoteHash ?? "",
          reward_code: appliedReward?.code ?? null,
        },
      }),
    onSuccess: (res: any) => {
      setTerminal({ orderId: res.order_id, total: res.total_cents });
      setTerminalState("idle");
    },
    onError: (e: any) => toast.error(e.message ?? t("checkout.error.sandboxOrder")),
  });

  const pay = useMutation({
    mutationFn: (outcome: "success" | "failure") =>
      simulate({ data: { order_id: terminal!.orderId, outcome } }),
    onMutate: () => setTerminalState("processing"),
    onSuccess: (res: any) => {
      setTimeout(() => {
        if (res.status === "paid") {
          setTerminalState("success");
          setTimeout(() => onComplete(terminal!.orderId), 900);
        } else {
          setTerminalState("failed");
        }
      }, 1200);
    },
  });

  return (
    <div className="mt-6 space-y-5">
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3 text-center text-[11px] uppercase tracking-[0.2em] text-amber-300">
        {t("checkout.sandboxBanner")}
        {appliedReward && ` · ${t("checkout.rewardDisplayOnly", { code: appliedReward.code })}`}
      </div>

      <div className="rounded-2xl border border-border bg-card p-4">
        <p className="text-xs uppercase tracking-[0.2em] text-mist">{t("checkout.amount")}</p>
        <p className="mt-1 text-2xl font-bold text-pearl">{fmt(total, cart.currency)}</p>
      </div>

      <div>
        <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-mist">
          {t("checkout.paymentMethod")}
        </p>
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { id: "hitpay_card", label: t("checkout.card") },
              { id: "hitpay_duitnow", label: t("store.checkout.duitNow") },
              { id: "manual", label: t("checkout.manual") },
            ] as const
          ).map((m) => (
            <PayOpt
              key={m.id}
              active={payMethod === m.id}
              title={m.label}
              sub={t("checkout.sandbox")}
              onClick={() => setPayMethod(m.id)}
            />
          ))}
        </div>
      </div>

      <Button className="w-full" onClick={() => create.mutate()} disabled={create.isPending}>
        {create.isPending ? t("checkout.preparingTerminal") : t("checkout.openTerminal")}
      </Button>
      {create.error && <p className="text-xs text-rose-400">{(create.error as any).message}</p>}

      {terminal && (
        <HitPayTerminal
          total={terminal.total}
          currency={cart.currency}
          method={payMethod}
          state={terminalState}
          onApprove={() => pay.mutate("success")}
          onDecline={() => pay.mutate("failure")}
          onClose={() => {
            setTerminal(null);
            setTerminalState("idle");
          }}
        />
      )}
    </div>
  );
}

function HitPayTerminal({
  total,
  currency,
  method,
  state,
  onApprove,
  onDecline,
  onClose,
}: {
  total: number;
  currency: string;
  method: string;
  state: "idle" | "processing" | "success" | "failed";
  onApprove: () => void;
  onDecline: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-emerald-900/50 bg-gradient-to-b from-card to-background p-6 shadow-[0_0_60px_rgba(52,211,153,0.2)]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-500/20 ring-1 ring-emerald-400/30">
              <CreditCard className="h-4 w-4 text-emerald-200" />
            </div>
            <div>
              <p className="font-display text-xs font-bold text-emerald-100">
                {t("checkout.hitpayTerminal")}
              </p>
              <p className="text-[10px] uppercase tracking-widest text-amber-200/70">
                {t("checkout.sandbox")}
              </p>
            </div>
          </div>
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] uppercase tracking-widest text-emerald-200 ring-1 ring-emerald-400/30">
            {method.replace("hitpay_", "")}
          </span>
        </div>

        <div className="mt-6 text-center">
          <p className="text-[11px] uppercase tracking-widest text-emerald-200/50">
            {t("checkout.amountDue")}
          </p>
          <p className="mt-1 font-display text-4xl font-black text-emerald-50">
            {fmt(total, currency)}
          </p>
        </div>

        <div className="mt-6 grid h-32 place-items-center rounded-2xl border border-emerald-900/40 bg-black/60">
          {state === "idle" && (
            <p className="text-xs text-emerald-200/60">{t("checkout.tapToPay")}</p>
          )}
          {state === "processing" && (
            <div className="flex items-center gap-2 text-emerald-200">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">{t("checkout.authorising")}</span>
            </div>
          )}
          {state === "success" && (
            <div className="flex flex-col items-center gap-2 text-emerald-200">
              <CheckCircle2 className="h-10 w-10 text-emerald-300" />
              <span className="text-sm font-semibold">{t("checkout.approved")}</span>
            </div>
          )}
          {state === "failed" && (
            <div className="flex flex-col items-center gap-2 text-rose-200">
              <XCircle className="h-10 w-10 text-rose-300" />
              <span className="text-sm font-semibold">{t("checkout.declined")}</span>
            </div>
          )}
        </div>

        {state === "idle" && (
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button
              onClick={onApprove}
              className="min-h-11 rounded-full bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-400"
            >
              {t("checkout.simulateSuccess")}
            </button>
            <button
              onClick={onDecline}
              className="min-h-11 rounded-full border border-rose-400/30 bg-rose-500/15 px-4 py-2.5 text-sm font-semibold text-rose-100 hover:bg-rose-500/25"
            >
              {t("checkout.simulateFailure")}
            </button>
          </div>
        )}
        {state === "failed" && (
          <button
            onClick={onClose}
            className="mt-4 min-h-11 w-full rounded-full border border-emerald-900/40 px-4 py-2 text-sm text-emerald-100 hover:bg-emerald-500/10"
          >
            {t("checkout.differentPayment")}
          </button>
        )}
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
  error,
  autoComplete,
  inputMode,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  autoComplete?: string;
  inputMode?: React.ComponentProps<typeof Input>["inputMode"];
  placeholder?: string;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        inputMode={inputMode}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={error ? "border-red-500/70 focus-visible:ring-red-500/40" : undefined}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-[11px] text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

function CountrySelect({
  id,
  label,
  value,
  onChange,
  error,
  availableRegions,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  availableRegions?: string[];
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="country-name"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={
          "flex h-11 w-full rounded-md border border-input bg-transparent px-3 py-1 text-base shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring md:h-9 md:text-sm " +
          (error ? "border-red-500/70 focus-visible:ring-red-500/40" : "")
        }
      >
        {SUPPORTED_SHIPPING_COUNTRIES
          .filter((country) => !availableRegions || availableRegions.includes(country.region))
          .map((c) => (
          <option key={c.region} value={c.label} className="bg-background text-foreground">
            {c.label}
          </option>
        ))}
      </select>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-[11px] text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

function PayOpt({
  active,
  title,
  sub,
  onClick,
  disabled = false,
}: {
  active: boolean;
  title: string;
  sub: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-2xl border p-3 text-left transition ${disabled ? "cursor-not-allowed opacity-60" : ""} ${
        active ? "border-emerald-500/60 bg-emerald-500/10" : "border-border bg-card"
      }`}
    >
      <p className="text-sm font-semibold text-pearl">{title}</p>
      <p className="text-[11px] text-mist">{sub}</p>
    </button>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={bold ? "font-bold text-pearl" : "text-sm text-mist"}>{label}</span>
      <span className={bold ? "font-bold text-pearl" : "text-sm text-pearl"}>{value}</span>
    </div>
  );
}

function StepDot({
  n,
  label,
  active,
  done,
}: {
  n: number;
  label: string;
  active: boolean;
  done: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <div
        className={`grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold ring-1 transition ${
          done
            ? "bg-emerald-500 text-emerald-950 ring-emerald-400"
            : active
              ? "bg-gradient-to-br from-gold to-amber-400 text-emerald-950 ring-gold shadow-[0_0_18px_rgba(212,175,55,0.4)]"
              : "bg-card text-mist ring-border"
        }`}
      >
        {done ? <CheckCircle2 className="h-4 w-4" /> : n}
      </div>
      <span
        className={`text-[11px] uppercase tracking-[0.2em] ${active || done ? "text-pearl" : "text-mist"}`}
      >
        {label}
      </span>
    </div>
  );
}
