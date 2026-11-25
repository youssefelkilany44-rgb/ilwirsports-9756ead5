/**
 * Guest checkout — public route. No auth wall, no create-account form.
 *
 * Accepts a single variant via URL: `/checkout/guest?variant=<uuid>&qty=1`.
 * (Multi-item guest carts can be layered on later via a localStorage cart.)
 * Server computes all totals via `createGuestOrder`; on submit we mint the
 * order + open the HitPay embed in-app. After payment the webhook stealth-
 * creates the account and emails the magic link + receipt.
 */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { STORE_CURRENCY } from "@/lib/orders.functions";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Lock, Package, ShieldCheck } from "lucide-react";
import { BackButton } from "@/components/navigation/BackButton";
import { getProduct } from "@/lib/store.functions";
import { getGuestCartArtwork } from "@/lib/store/guest-cart-artwork.functions";
import { guestCartArtworkIds } from "@/lib/store/guest-cart-artwork";
import { GuestCartArtwork } from "@/components/store/GuestCartArtwork";
import { readUcpGuestCart } from "@/lib/ucp/guest-cart.functions";
import {
  createGuestOrder,
  startHitpayGuestCheckout,
  validateGuestRewardCode,
} from "@/lib/guest-checkout.functions";
import { HitPayEmbed } from "@/components/payments/HitPayEmbed";
import { toast } from "sonner";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useCommerceQuote } from "@/hooks/useCommerceQuote";
import { CommerceQuoteSummary } from "@/components/store/CommerceQuoteSummary";
import { getStoreOffersPublic } from "@/lib/store-offers.functions";
import { GwpGiftPicker } from "@/components/store/GwpGiftPicker";
import { formatPriceCents } from "@/lib/store-pricing";
import { useI18n } from "@/lib/i18n";
import type { HashedCommerceQuote } from "@/lib/commerce-quote";
import type { CommerceLineRequest } from "@/lib/commerce-line-request";
import { readGuestPersonalizationDraft } from "@/lib/guest-personalization-draft";
import { useAuth } from "@/lib/auth";
import { SAME_PRINT_NOTICE, isPersonalizedKit, kitSummary } from "@/components/store/kit-summary";
import { AsyncButton } from "@/components/ui/async-button";

export const Route = createFileRoute("/checkout/guest")({
  head: () => ({ meta: [{ title: "Secure checkout — ILWIR" }, { name: "referrer", content: "no-referrer" }] }),
  validateSearch: (s) =>
    z
      .object({
        variant: z.string().uuid().optional(),
        qty: z.coerce.number().int().min(1).max(20).optional(),
        slug: z.string().optional(),
        draft: z.string().uuid().optional(),
        ucp_cart: z.string().uuid().optional(),
        ucp_token: z.string().uuid().optional(),
      })
      .parse(s),
  component: GuestCheckoutRoute,
});

function GuestCheckoutRoute() {
  const { variant, qty, slug, draft, ucp_cart, ucp_token } = Route.useSearch();
  const { user, authConfirmed, loading, actorRevision } = useAuth();
  const { t } = useI18n();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Both SSR and the first hydration render must avoid private browser storage.
  if (!mounted || !authConfirmed) return (
    <div className="mx-auto max-w-lg space-y-4 px-5 py-16" role="status">
      <p>{t("common.loading")}</p>
      {mounted && !loading && <button type="button" className="min-h-11 underline"
        onClick={() => window.location.reload()}>{t("common.retry")}</button>}
    </div>
  );
  return <GuestCheckoutPage key={[user?.id ?? "guest", actorRevision, variant, qty, slug, draft, ucp_cart, ucp_token].join(":")} />;
}

const CART_KEY = "ilwir_guest_cart";
type CartLine = CommerceLineRequest & { title?: string; variant_label?: string };

export type GuestOrderInput = {
  email: string;
  shipping_name: string;
  shipping_phone: string;
  shipping_address: string;
  shipping_city: string;
  shipping_postcode: string;
  shipping_country: string;
  notes: null;
  reward_code: string | null;
  selected_gift_variant_id?: string | null;
  expected_quote_hash: string;
  items: CommerceLineRequest[];
};

export type GuestOrderResult = {
  id: string;
  guest_token: string;
  total_cents: number;
  currency: string;
};

export type GuestPaymentResult = {
  url: string;
  id: string;
  mode: "sandbox" | "live";
  order_id: string;
  guest_token: string;
};

export type GuestOrderAttempt = {
  order: GuestOrderResult;
  input: GuestOrderInput;
  quote: HashedCommerceQuote;
};

type GuestOrderCreator = (args: { data: GuestOrderInput }) => Promise<GuestOrderResult>;
type GuestPaymentStarter = (args: {
  data: { order_id: string; guest_token: string };
}) => Promise<Omit<GuestPaymentResult, "guest_token">>;

function cloneAndFreeze<T>(value: T): T {
  if (Array.isArray(value)) {
    return Object.freeze(value.map((item) => cloneAndFreeze(item))) as T;
  }
  if (value !== null && typeof value === "object") {
    const copy = Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, nested]) => [
        key,
        cloneAndFreeze(nested),
      ]),
    );
    return Object.freeze(copy) as T;
  }
  return value;
}

function freezeGuestOrderAttempt(
  order: GuestOrderResult,
  input: GuestOrderInput,
  quote: HashedCommerceQuote,
): GuestOrderAttempt {
  return cloneAndFreeze({ order, input, quote }) as GuestOrderAttempt;
}

/**
 * A payment response that is missing its provider reference, points at another
 * order, or changes environment between attempts must stop the checkout — not
 * open a payment page anyway.
 *
 * Both the embedded HitPay drawer and the full-page redirect fallback read
 * `url`, `id` (the payment_request_id) and `mode` from this object. On mobile
 * the redirect leaves the app entirely and comes back through
 * /checkout/success?order_id=…&token=…, so a half-formed response here becomes
 * a customer who paid against something we cannot match on return.
 */
export function assertGuestPaymentResponse(
  payment: Omit<GuestPaymentResult, "guest_token">,
  expected: { orderId: string; previousMode?: "sandbox" | "live" | null },
): Omit<GuestPaymentResult, "guest_token"> {
  const paymentRequestId = String(payment?.id ?? "").trim();
  const url = String(payment?.url ?? "").trim();
  if (!paymentRequestId) throw new Error("PAYMENT_REQUEST_ID_MISSING");
  if (!url) throw new Error("PAYMENT_URL_MISSING");
  if (payment.mode !== "sandbox" && payment.mode !== "live") {
    throw new Error("PAYMENT_MODE_INVALID");
  }
  if (payment.order_id !== expected.orderId) {
    throw new Error("PAYMENT_ORDER_MISMATCH");
  }
  if (expected.previousMode && expected.previousMode !== payment.mode) {
    // The environment changed underneath a resumed order. One of the two
    // attempts is real money and the other is a test; never guess.
    throw new Error("PAYMENT_MODE_CHANGED");
  }
  return { ...payment, id: paymentRequestId, url };
}

export async function createOrResumeGuestPayment({
  attempt,
  input,
  quote,
  createOrder,
  startPayment,
  onOrderCreated,
  previousMode = null,
}: {
  attempt: GuestOrderAttempt | null;
  input: GuestOrderInput;
  quote: HashedCommerceQuote;
  createOrder: GuestOrderCreator;
  startPayment: GuestPaymentStarter;
  onOrderCreated?: (attempt: GuestOrderAttempt) => void;
  previousMode?: "sandbox" | "live" | null;
}): Promise<{ attempt: GuestOrderAttempt; payment: GuestPaymentResult }> {
  let current = attempt;
  if (!current) {
    const order = await createOrder({ data: input });
    current = freezeGuestOrderAttempt(order, input, quote);
    onOrderCreated?.(current);
  }

  const payment = assertGuestPaymentResponse(
    await startPayment({
      data: { order_id: current.order.id, guest_token: current.order.guest_token },
    }),
    { orderId: current.order.id, previousMode },
  );
  return {
    attempt: current,
    payment: { ...payment, guest_token: current.order.guest_token },
  };
}

function readLocalCart(): CartLine[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((l) => l && typeof l.variant_id === "string" && Number.isFinite(l.quantity))
      .slice(0, 20);
  } catch {
    return [];
  }
}
function writeLocalCart(lines: CartLine[]) {
  try {
    window.localStorage.setItem(CART_KEY, JSON.stringify(lines));
  } catch {
    // Storage may be blocked in private browsing; the server checkout remains authoritative.
  }
}

function GuestCheckoutPage() {
  const { t } = useI18n();
  const { variant, qty, slug, draft, ucp_cart, ucp_token } = Route.useSearch();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [shippingName, setShippingName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [postcode, setPostcode] = useState("");
  const [country, setCountry] = useState("Malaysia");
  const [cart, setCart] = useState<CartLine[]>(() => {
    if (ucp_cart || ucp_token) return [];
    if (variant) {
      let saved = null;
      if (draft && typeof window !== "undefined") {
        try { saved = readGuestPersonalizationDraft(draft, variant, window.sessionStorage); }
        catch { /* Browser storage may be disabled; quote remains fail-closed. */ }
      }
      if (saved?.slug !== slug) saved = null;
      return [{ variant_id: variant, quantity: Math.max(1, qty ?? saved?.quantity ?? 1),
        ...(saved ? { customization: saved.customization } : {}) }];
    }
    return readLocalCart();
  });
  const loadUcpCart = useServerFn(readUcpGuestCart);
  const agentCart = useQuery({
    queryKey: ["ucp-guest-cart", ucp_cart, ucp_token],
    enabled: !!ucp_cart && !!ucp_token,
    queryFn: () => loadUcpCart({ data: {cart_id: ucp_cart!, cart_token: ucp_token!} }),
    retry: false,
  });
  const [ucpLoaded, setUcpLoaded] = useState(false);
  useEffect(() => {
    if (ucp_cart && ucp_token && agentCart.data && !ucpLoaded) {
      setCart(agentCart.data.items);
      setCountry(agentCart.data.shipping_country || "Malaysia");
      setUcpLoaded(true);
    }
  }, [ucp_cart, ucp_token, agentCart.data, ucpLoaded]);
  const [pay, setPay] = useState<GuestPaymentResult | null>(null);
  const missingKit = !!(draft && variant && !cart[0]?.customization);
  const [orderAttempt, setOrderAttempt] = useState<GuestOrderAttempt | null>(null);
  const orderAttemptRef = useRef<GuestOrderAttempt | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<"idle" | "starting" | "ready" | "closed" | "error">("idle");
  const [paymentError, setPaymentError] = useState<string | null>(null);

  const fetchProduct = useServerFn(getProduct);
  const productQ = useQuery({
    queryKey: ["guest-checkout-product", slug],
    enabled: !!slug && cart.length === 1,
    queryFn: () => fetchProduct({ data: { slug: slug! } }),
    staleTime: 60_000,
  });

  // Decorative, public-only lookup by actual variant identity. Never send the
  // guest/cart token, customisation, quantity or money to the artwork endpoint.
  const artworkIds = useMemo(() => guestCartArtworkIds(cart), [cart]);
  const fetchArtwork = useServerFn(getGuestCartArtwork);
  const artworkQ = useQuery({
    queryKey: ["guest-cart-public-artwork", artworkIds],
    enabled: artworkIds.length > 0,
    queryFn: () => fetchArtwork({ data: { variantIds: artworkIds } }),
    staleTime: 0,
    gcTime: 60_000,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    retry: false,
  });
  const artworkByVariant = useMemo(
    () =>
      new Map(
        (artworkQ.isError ? [] : (artworkQ.data ?? [])).map((item) => [item.variantId, item]),
      ),
    [artworkQ.data, artworkQ.isError],
  );

  const items = useMemo(
    () =>
      cart.map((l) => ({
        variant_id: l.variant_id,
        quantity: Math.max(1, Math.min(20, l.quantity)),
        ...(l.customization ? { customization: l.customization } : {}),
      })),
    [cart],
  );

  const updateQty = (index: number, delta: number) => {
    setCart((prev) => {
      const next = prev
        .map((l, row) =>
          row === index ? { ...l, quantity: Math.max(0, l.quantity + delta) } : l,
        )
        .filter((l) => l.quantity > 0);
      if (!variant) writeLocalCart(next);
      return next;
    });
  };

  const create = useServerFn(createGuestOrder);
  const start = useServerFn(startHitpayGuestCheckout);
  const validateReward = useServerFn(validateGuestRewardCode);
  const fetchOffers = useServerFn(getStoreOffersPublic);
  const [selectedGiftVariantId, setSelectedGiftVariantId] = useState<string | null>(null);
  const offersQuery = useQuery({
    queryKey: ["guest-checkout-gwp"], queryFn: () => fetchOffers(),
    enabled: !pay && !orderAttempt, staleTime: 60_000,
    retry: false, throwOnError: false,
  });

  const [rewardInput, setRewardInput] = useState("");
  const [rewardError, setRewardError] = useState<string | null>(null);
  const [appliedReward, setAppliedReward] = useState<{
    code: string;
    percent: number;
    amountCents: number;
    freeShipping: boolean;
  } | null>(null);

  // The code is only held here for display and to name it on the order. The
  // server re-resolves it at order creation against the live discount_codes row
  // and recomputes the totals, so nothing shown here can decide the price.
  const quoteQuery = useCommerceQuote(
    { items, shipping_country: country, reward_code: appliedReward?.code ?? null,
      selected_gift_variant_id: selectedGiftVariantId },
    null,
    !pay && !orderAttempt && !missingKit,
  );
  const activeQuote = orderAttempt?.quote ?? (missingKit ? null : quoteQuery.data);
  const digitalOnly = !!activeQuote && activeQuote.shipping_region === null;
  const applyReward = useMutation({
    mutationFn: (code: string) =>
      validateReward({ data: { code, currency: STORE_CURRENCY, items } }),
    onSuccess: (res: any) => {
      if (res?.valid) {
        setAppliedReward({
          code: res.code,
          percent: res.percent ?? 0,
          amountCents: res.amountCents ?? 0,
          freeShipping: res.freeShipping ?? false,
        });
        setRewardError(null);
      } else {
        setAppliedReward(null);
        setRewardError(res?.message ?? "That code could not be applied.");
      }
    },
    onError: (e: any) => {
      setAppliedReward(null);
      setRewardError(e?.message ?? "Could not check that code.");
    },
  });

  const submit = useMutation({
    // The order is created before payment startup. Automatic mutation retries
    // could create a second order after startup fails before state rerenders.
    retry: false,
    mutationFn: async () => {
      if (missingKit) throw new Error("Reconfigure your kit before paying.");
      const savedAttempt = orderAttemptRef.current ?? orderAttempt;
      const quoteForSubmit = savedAttempt?.quote ?? activeQuote;
      if (!savedAttempt && items.length === 0) throw new Error("Nothing to check out.");
      if (!quoteForSubmit || (!savedAttempt && (quoteQuery.isFetching || quoteQuery.isError))) {
        throw new Error(t("commerce.quote.wait"));
      }
      // FR-C05: when nothing ships the address block is hidden, so never post an
      // empty postal address. The server stores NULL for a non-physical order
      // anyway; the sentinel only satisfies the order schema. Physical orders
      // send the real address.
      const addressInput = digitalOnly
        ? { shipping_address: "Digital — no shipping", shipping_city: "—",
            shipping_postcode: "00000", shipping_country: country || "MY" }
        : { shipping_address: address, shipping_city: city,
            shipping_postcode: postcode, shipping_country: country };
      const input = savedAttempt?.input ?? {
        email,
        shipping_name: shippingName,
        shipping_phone: phone,
        ...addressInput,
        notes: null,
        reward_code: appliedReward?.code ?? null,
        selected_gift_variant_id: selectedGiftVariantId,
        expected_quote_hash: quoteForSubmit.quote_hash,
        items,
      };
      return createOrResumeGuestPayment({
        attempt: savedAttempt,
        input,
        quote: quoteForSubmit,
        createOrder: create,
        startPayment: start,
        onOrderCreated: (attempt) => {
          orderAttemptRef.current = attempt;
          setOrderAttempt(attempt);
        },
        // A resumed attempt must come back in the same environment it started
        // in; a switch is stopped rather than silently charged.
        previousMode: pay?.mode ?? null,
      });
    },
    onMutate: () => {
      setPaymentStatus("starting");
      setPaymentError(null);
    },
    onSuccess: (res) => {
      orderAttemptRef.current = res.attempt;
      setOrderAttempt(res.attempt);
      setPay(res.payment);
      setPaymentStatus("ready");
      setPaymentError(null);
    },
    onError: (e: any) => {
      const message = e?.message ?? "Could not start secure payment.";
      setPaymentStatus("error");
      setPaymentError(message);
      toast.error(message);
    },
  });

  if (ucp_cart || ucp_token) {
    if (!ucp_cart || !ucp_token || agentCart.isError) return (
      <div className="mx-auto max-w-lg px-5 py-16" role="alert">
        Your shopping-agent basket is unavailable or expired. Please choose the products again.
        <button className="mt-5 block underline" onClick={() => nav({ to: "/store" })}>Browse store</button>
      </div>
    );
    if (!ucpLoaded || agentCart.isPending) return (
      <div className="mx-auto max-w-lg px-5 py-16" role="status">Checking your shopping-agent basket…</div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-lg px-5 py-16 text-center">
        <h1 className="font-display text-2xl text-amber-300">Nothing selected</h1>
        <p className="mt-3 text-sm text-pearl/70">
          Head back to the store and choose an item to check out as a guest.
        </p>
        <button
          onClick={() => nav({ to: "/store" })}
          className="mt-6 rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-onyx"
        >
          Go to store
        </button>
      </div>
    );
  }

  const isMulti = cart.length > 1;
  const guestKit = cart.length === 1 ? cart[0].customization : null;
  const guestVariant = (productQ.data as any)?.product?.product_variants
    ?.find((item: any) => item.id === cart[0]?.variant_id);
  const singleArtwork = artworkByVariant.get(cart[0]?.variant_id.toLowerCase());
  // The optional URL slug cannot label a different selected variant.
  const productTitle =
    singleArtwork?.title ??
    (guestVariant ? (productQ.data as any)?.product?.title : null) ??
    "ILWIR item";

  return (
    <div className="mx-auto max-w-lg px-5 py-8">
      <div className="mb-1">
        <BackButton fallbackTo="/store" />
      </div>
      <p className="text-xs uppercase tracking-widest text-amber-300/80">
        Welcome — you're joining ILWIR
      </p>
      <h1 className="mt-2 font-display text-2xl text-pearl">
        {isMulti ? `${cart.length} items in your cart` : `Claim your ${productTitle}`}
      </h1>
      <p className="mt-1 text-sm text-pearl/60">
        Your ILWIR player account is set up for you the moment you order — no password to
        remember. Wear the code. Just represent.
      </p>

      {!isMulti && (
        <section
          aria-label="Selected item"
          className="mt-5 flex items-center gap-3 border-y border-white/10 py-4"
        >
          <GuestCartArtwork artwork={singleArtwork} />
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm font-semibold text-pearl">{productTitle}</p>
            {singleArtwork?.variantLabel && (
              <p className="mt-1 text-xs text-pearl/70">{singleArtwork.variantLabel}</p>
            )}
            <p className="mt-1 text-xs text-pearl/70">Quantity {cart[0].quantity}</p>
          </div>
        </section>
      )}

      {missingKit && (
        <div role="alert" className="mt-5 border-l-2 border-amber-300 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
          Your kit details are no longer available in this tab. Reconfigure before paying.
          {slug && <button type="button" className="ml-2 min-h-11 font-semibold underline"
            onClick={() => nav({ to: "/product/$slug", params: { slug } })}>Configure kit</button>}
        </div>
      )}

      {guestKit && (
        <section aria-label="Your kit" className="mt-5 border-y border-amber-400/20 py-4 text-sm">
          <h2 className="text-xs font-semibold uppercase text-amber-300">Your kit</h2>
          <p className="mt-2 text-pearl">{guestVariant?.product_packages?.title ?? productTitle} · {guestVariant?.size ?? "One size"}</p>
          <p className="mt-1 text-pearl/75">{kitSummary(guestKit.values)}</p>
          <p className="mt-1 text-pearl/75">Quantity {cart[0].quantity}</p>
          {cart[0].quantity > 1 && isPersonalizedKit(guestKit.values) && (
            <p role="note" className="mt-1 text-xs leading-snug text-amber-200">{SAME_PRINT_NOTICE}</p>
          )}
          {activeQuote ? (
            <p className="mt-2 font-semibold text-pearl">
              {formatPriceCents(activeQuote.grand_total_cents, activeQuote.currency)}
            </p>
          ) : quoteQuery.isError ? (
            <p role="alert" className="mt-2 flex flex-wrap items-center gap-x-3 text-rose-300">
              <span>{t("commerce.quote.error")}</span>
              <button type="button" onClick={() => quoteQuery.refetch()}
                className="min-h-11 cursor-pointer font-semibold text-amber-300 underline underline-offset-2">
                {t("common.retry")}
              </button>
            </p>
          ) : (
            <p role="status" className="mt-2 font-semibold text-pearl/75">{t("commerce.quote.loading")}</p>
          )}
        </section>
      )}

      {isMulti && (
        <ul className="mt-4 divide-y divide-white/5 rounded-2xl border border-white/10 bg-black/30">
          {cart.map((l, index) => {
            const artwork = artworkByVariant.get(l.variant_id.toLowerCase());
            const title = artwork?.title ?? "ILWIR item";
            return (
              <li
                key={`${l.variant_id}:${index}`}
                className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm text-pearl/90"
              >
                <GuestCartArtwork artwork={artwork} />
                <div className="min-w-0 flex-1 break-words">
                  <span className="font-semibold">{title}</span>
                  {artwork?.variantLabel && (
                    <span className="mt-1 block text-xs text-pearl/70">{artwork.variantLabel}</span>
                  )}
                  {l.customization && (
                    <span className="block text-[11px] text-amber-200">
                      {kitSummary(l.customization.values)}
                      {l.quantity > 1 && isPersonalizedKit(l.customization.values)
                        ? " · same print on each"
                        : ""}
                    </span>
                  )}
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => updateQty(index, -1)}
                    disabled={!!orderAttempt}
                    aria-label={`Decrease ${title} quantity`}
                    className="h-11 w-11 rounded-full border border-white/10 text-pearl/70 hover:bg-white/5"
                  >
                    −
                  </button>
                  <span className="w-8 text-center font-mono">{l.quantity}</span>
                  <button
                    type="button"
                    onClick={() => updateQty(index, +1)}
                    disabled={!!orderAttempt}
                    aria-label={`Increase ${title} quantity`}
                    className="h-11 w-11 rounded-full border border-white/10 text-pearl/70 hover:bg-white/5"
                  >
                    +
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Trust cues (non-blocking) */}
      <div className="mt-5 grid grid-cols-1 gap-2 text-xs text-pearl/70 sm:grid-cols-3">
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
          <Lock className="h-3.5 w-3.5 text-emerald-300" /> Encrypted payment
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" /> HitPay · DuitNow
        </div>
        {/*
          Was: "Barakah portion funds free sessions". Removed 2026-09-06 - a
          donation attached to a purchase is a commitment to a third party that
          nothing in the app tracked or paid out. Replaced with a claim the
          checkout can actually honour: the guest receipt is reachable without
          an account, via the guest_token this order carries.
        */}
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
          <Package className="h-3.5 w-3.5 text-emerald-300" /> Receipt &amp; order status, no account needed
        </div>
      </div>

      {orderAttempt && !pay && (
        <div
          role={paymentStatus === "error" ? "alert" : "status"}
          className="mt-5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100/90"
        >
          {paymentStatus === "starting"
            ? "Preparing secure payment for your saved order…"
            : paymentStatus === "closed"
              ? "Secure payment was closed. This order is still pending. Retry to reopen payment."
              : paymentStatus === "error"
                ? `Secure payment could not be opened. ${paymentError ?? "This order is still pending."} Retry to reopen payment.`
                : "This order is saved and still pending. Retry secure payment to continue."}
        </div>
      )}

      {pay ? (
        <div className="mt-6 rounded-3xl border border-white/10 bg-black/30 p-4">
          <HitPayEmbed
            url={pay.url}
            paymentRequestId={pay.id}
            mode={pay.mode}
            onSuccess={() =>
              nav({
                to: "/checkout/success",
                search: { order_id: pay.order_id, token: pay.guest_token } as any,
              })
            }
            onClose={() => {
              setPay(null);
              setPaymentStatus("closed");
              setPaymentError(null);
            }}
            onError={(e) => {
              const message = String((e as any)?.message ?? "Payment failed");
              setPay(null);
              setPaymentStatus("error");
              setPaymentError(message);
              toast.error(message);
            }}
          />
        </div>
      ) : (
        <form
          className="mt-6 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            submit.mutate();
          }}
        >
          <GuestCheckoutField
            id="guest-email"
            name="email"
            label="Email"
            autoComplete="email"
            value={email}
            onChange={setEmail}
            type="email"
            required
            disabled={!!orderAttempt}
          />
          <GuestCheckoutField
            id="guest-name"
            name="name"
            label="Full name"
            autoComplete="shipping name"
            value={shippingName}
            onChange={setShippingName}
            required
            disabled={!!orderAttempt}
          />
          <GuestCheckoutField
            id="guest-phone"
            name="phone"
            label="Phone"
            autoComplete="shipping tel"
            inputMode="tel"
            value={phone}
            onChange={setPhone}
            required
            disabled={!!orderAttempt}
          />
          {!digitalOnly && <>
          <GuestCheckoutField
            id="guest-address"
            name="address"
            label="Address"
            autoComplete="shipping address-line1"
            value={address}
            onChange={setAddress}
            required
            disabled={!!orderAttempt}
          />
          <div className="grid grid-cols-2 gap-3">
            <GuestCheckoutField
              id="guest-city"
              name="city"
              label="City"
              autoComplete="shipping address-level2"
              value={city}
              onChange={setCity}
              required
              disabled={!!orderAttempt}
            />
            <GuestCheckoutField
              id="guest-postcode"
              name="postcode"
              label="Postcode"
              autoComplete="shipping postal-code"
              inputMode="numeric"
              value={postcode}
              onChange={setPostcode}
              required
              disabled={!!orderAttempt}
            />
          </div>
          <GuestCheckoutField
            id="guest-country"
            name="country"
            label="Country"
            autoComplete="shipping country"
            value={country}
            onChange={setCountry}
            required
            disabled={!!orderAttempt}
          />
          </>}

          {/* Guest promo redemption. The signed-in checkout has had this since
              launch; the guest form shipped without it, so an amount or
              free-shipping code could not be redeemed without an account.
              Only admin-issued discount codes resolve here — XP-level rewards
              stay account-only, because they are unlocked per user. */}
          <div className="pt-1">
            <label htmlFor="guest-reward" className="block text-xs uppercase tracking-widest text-pearl/60">
              Promo code <span className="normal-case tracking-normal text-pearl/60">(optional)</span>
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="guest-reward"
                name="promo-code"
                autoComplete="off"
                value={rewardInput}
                disabled={!!appliedReward || !!orderAttempt}
                placeholder="ILWIR10"
                aria-invalid={rewardError ? true : undefined}
                aria-describedby={rewardError ? "guest-reward-error" : undefined}
                onChange={(e) => {
                  setRewardInput(e.target.value.toUpperCase());
                  setRewardError(null);
                }}
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-pearl placeholder:text-pearl/60 disabled:opacity-60"
              />
              {appliedReward ? (
                <button
                  type="button"
                  onClick={() => {
                    setAppliedReward(null);
                    setRewardInput("");
                    setRewardError(null);
                  }}
                  className="min-h-11 shrink-0 rounded-xl border border-white/15 px-4 py-2 text-sm text-pearl/80"
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!rewardInput.trim() || applyReward.isPending || !!orderAttempt}
                  aria-busy={applyReward.isPending}
                  onClick={() => applyReward.mutate(rewardInput.trim())}
                  className="min-h-11 shrink-0 rounded-xl border border-amber-400/40 px-4 py-2 text-sm text-amber-300 disabled:opacity-50"
                >
                  {applyReward.isPending ? "Applying…" : "Apply"}
                </button>
              )}
            </div>
            {rewardError && (
              <p id="guest-reward-error" role="alert" className="mt-1 text-xs text-red-300">
                {rewardError}
              </p>
            )}
            {appliedReward && (
              <p className="mt-1 text-xs text-emerald-300">
                {appliedReward.code} applied
                {appliedReward.freeShipping
                  ? " — free shipping"
                  : appliedReward.amountCents > 0
                    ? ` — ${formatPriceCents(appliedReward.amountCents, STORE_CURRENCY)} off`
                    : appliedReward.percent > 0
                      ? ` — ${appliedReward.percent}% off`
                      : ""}
                . Your final total is confirmed on the payment step.
              </p>
            )}
          </div>

          {!orderAttempt && !pay && <GwpGiftPicker
          offer={offersQuery.data?.gwp ?? null}
          selectedId={selectedGiftVariantId}
          onChange={setSelectedGiftVariantId}
        />}
        {!missingKit && (activeQuote && (orderAttempt || !quoteQuery.isFetching) ? <CommerceQuoteSummary quote={activeQuote} /> :
            <div role={quoteQuery.isError ? "alert" : "status"}>
              <p>{t(quoteQuery.isError ? "commerce.quote.error" : "commerce.quote.loading")}</p>
              {quoteQuery.isError && <button type="button" onClick={() => quoteQuery.refetch()} className="min-h-11 underline">{t("common.retry")}</button>}
              {quoteQuery.isError && slug && <button type="button"
                onClick={() => nav({ to: "/product/$slug", params: { slug } })}
                className="ml-3 min-h-11 font-semibold underline">Review kit</button>}
            </div>)}
          <AsyncButton
            type="submit"
            disabled={missingKit || submit.isPending || !activeQuote || (!orderAttempt && (quoteQuery.isFetching || quoteQuery.isError))}
            className="mt-4 w-full rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-onyx shadow-[0_0_32px_rgba(212,175,55,0.35)] hover:bg-amber-300"
          >
            {submit.isPending ? "Preparing checkout…" : orderAttempt ? "Retry secure payment" : "Continue to secure payment"}
          </AsyncButton>
          <p className="pt-2 text-center text-[11px] text-pearl/50">
            By continuing you agree to receive your receipt by email.
          </p>
        </form>
      )}
    </div>
  );
}

export function GuestCheckoutField({
  id,
  name,
  label,
  autoComplete,
  inputMode,
  value,
  onChange,
  type = "text",
  required,
  disabled,
}: {
  id: string;
  name: string;
  label: string;
  autoComplete: string;
  inputMode?: "text" | "tel" | "email" | "numeric";
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  return (
    <label htmlFor={id} className="block">
      <span className="mb-1 block text-xs text-pearl/60">{label}</span>
      <input
        id={id}
        name={name}
        autoComplete={autoComplete}
        inputMode={inputMode}
        type={type}
        value={value}
        required={required}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-sm text-pearl outline-none focus:border-amber-400/40"
      />
    </label>
  );
}
