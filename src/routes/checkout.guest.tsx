import {guestReentryRequest,guestOriginalInput,matchesOriginalCheckoutRequest,freezeCheckoutRequest,type CheckoutReentryFields} from "@/lib/store/checkout-exact-reentry";
import {replayGuestCheckoutCreation} from "@/lib/guest-checkout.functions";
import {requireOriginalCheckoutCreationIdentity,checkoutIdentityStorage,type StoredCheckoutCreation} from "@/lib/store/checkout-creation-identity";
import { readCheckoutCreationIdentity,rememberCheckoutCreation } from "@/lib/store/checkout-creation-identity";
import {parseGuestCheckoutCreation} from "@/lib/store/checkout-request-contract";
import type {CheckoutJourneyReply} from "@/lib/store/checkout-recovery-contract";
import {CheckoutCreationRecovery,useCheckoutCreationRecovery} from "@/components/store/CheckoutCreationRecovery";
/**
 * Guest checkout — public route. No auth wall, no create-account form.
 *
 * Accepts a single variant via URL: `/checkout/guest?variant=<uuid>&qty=1`.
 * (Multi-item guest carts can be layered on later via a localStorage cart.)
 * Server computes all totals via `createGuestOrder`; on submit we save the
 * order, then offer its authorized rails. After Live HitPay payment the webhook stealth-
 * creates the account and emails the magic link + receipt.
 */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { STORE_CURRENCY } from "@/lib/orders.functions";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

// A wait with no ceiling is a page that can fail silently. When a read we need has not
// arrived after this long, say so and offer a way forward instead of spinning.
const GUEST_READ_DEADLINE_MS = 12_000;

function useDeadline(active: boolean, ms: number) {
  const [fired, setFired] = useState(false);
  useEffect(() => {
    if (!active) { setFired(false); return; }
    const timer = setTimeout(() => setFired(true), ms);
    return () => clearTimeout(timer);
  }, [active, ms]);
  return fired;
}
import { z } from "zod";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Lock, Package, ShieldCheck } from "lucide-react";
import { BackButton } from "@/components/navigation/BackButton";
import { getProduct } from "@/lib/store.functions";
import { readUcpGuestCart } from "@/lib/ucp/guest-cart.functions";
import {
  attachOrderAttribution,
  createGuestOrder,
  type GuestCheckoutCreationRequest,
  startHitpayGuestCheckout,
  validateGuestRewardCode,
} from "@/lib/guest-checkout.functions";
import { trackBeginCheckout } from "@/lib/commerce-events";
import { readStoredCommerceAttribution } from "@/lib/commerce-attribution";
import { GuestManualPaymentPanel } from "@/components/store/GuestManualPaymentPanel";
import { HitPayEmbed } from "@/components/payments/HitPayEmbed";
import { toast } from "sonner";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useCommerceQuote } from "@/hooks/useCommerceQuote";
import { CommerceQuoteSummary } from "@/components/store/CommerceQuoteSummary";
import { GuestWelcomeDiscountNote } from "@/components/store/GuestWelcomeDiscountNote";
import { DeliveryCountrySelect, REGION_DISPLAY_CURRENCY } from "@/components/store/DeliveryCountrySelect";
import { DigitalCurrencySelect } from "@/components/store/DigitalCurrencySelect";
import { getStoreOffersPublic } from "@/lib/store-offers.functions";
import { GwpGiftPicker } from "@/components/store/GwpGiftPicker";
import { formatPriceCents } from "@/lib/store-pricing";
import {
  SUPPORTED_SHIPPING_COUNTRIES,
  postcodeValidationMessage,
  resolveShippingRegion,
} from "@/lib/store-shipping";
import { readCountryOverrideFromSearch } from "@/lib/location";
import { useI18n } from "@/lib/i18n";
import type { CommerceLineRequest } from "@/lib/commerce-line-request";
import { readGuestPersonalizationDraft } from "@/lib/guest-personalization-draft";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { createFreeClaimScopedFetch } from "@/lib/store/free-claim-scoped-fetch";
import { createOrResumeGuestOrder, createOrResumeGuestPayment, GuestOrderCreationUncertain, type GuestOrderAttempt, type GuestPaymentResult } from "@/lib/store/guest-checkout-attempt";
export { assertGuestPaymentResponse, createOrResumeGuestPayment } from "@/lib/store/guest-checkout-attempt";
export type { GuestOrderInput, GuestOrderResult, GuestOrderAttempt, GuestPaymentResult } from "@/lib/store/guest-checkout-attempt";
import { isPersonalizedKit, kitSummary } from "@/components/store/kit-summary";
import { LuxuryMediaThumb } from "@/components/store/LuxuryMediaThumb";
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
  const { t, dir } = useI18n();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Both SSR and the first hydration render must avoid private browser storage.
  if (!mounted || !authConfirmed) return (
    <div className="ilwir-store-light mx-auto max-w-lg space-y-4 px-5 py-16" dir={dir} role="status">
      <p>{t("common.loading")}</p>
      {mounted && !loading && <button type="button" className="min-h-11 underline"
        onClick={() => window.location.reload()}>{t("common.retry")}</button>}
    </div>
  );
  return <GuestCheckoutPage key={[user?.id ?? "guest", actorRevision, variant, qty, slug, draft, ucp_cart, ucp_token].join(":")} />;
}

const CART_KEY = "ilwir_guest_cart";
type CartLine = CommerceLineRequest & { title?: string; variant_label?: string };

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
  const { user, actorRevision } = useAuth();
  const actor = user?.id ?? null;
  const lifetime = useRef(false);
  useLayoutEffect(() => { lifetime.current = true; return () => { lifetime.current = false; }; }, []);
  const isCurrent = () => {
    const now = authBoot.getState();
    return lifetime.current && now.authConfirmed && now.actorRevision === actorRevision &&
      (now.user?.id ?? null) === actor && (actor ? now.session?.user.id === actor && !!now.session.access_token : now.session === null);
  };
  const assertCurrent = () => { if (!isCurrent()) throw new Error("guest_checkout_scope_changed"); };
  const { t, dir } = useI18n();
  const { variant, qty, slug, draft, ucp_cart, ucp_token } = Route.useSearch();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [shippingName, setShippingName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [postcode, setPostcode] = useState("");
  const [postcodeError, setPostcodeError] = useState<string|null>(null);
  const [country, setCountry] = useState(() => {
    if (typeof window !== "undefined") {
      const ov = readCountryOverrideFromSearch(window.location.search);
      if (ov && ov !== "RESET") {
        const reg = resolveShippingRegion(ov);
        const matched = SUPPORTED_SHIPPING_COUNTRIES.find((c) => c.region === reg);
        if (matched) return matched.label;
      }
    }
    return "Malaysia";
  });
  const [digitalCurrency, setDigitalCurrency] = useState("MYR");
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
  const exactPaymentRequest=useRef<GuestCheckoutCreationRequest|null>(null);
  const [originalCreationRequest,setOriginalCreationRequest]=useState<GuestCheckoutCreationRequest|null>(null);
  const replayGuest=useServerFn(replayGuestCheckoutCreation);
  const previousPaymentMode = useRef<"sandbox" | "live" | null>(null);
  const paymentRevision=useRef<number|undefined>(undefined);
  const submitInFlight = useRef(false);
  const creationHold = useRef(false);
  const [creationUncertain, setCreationUncertain] = useState(false);
  const recovery=useCheckoutCreationRecovery(true,{actor,revision:actorRevision,guest:true,isCurrent},creationUncertain);
  useEffect(()=>{if(recovery.retired){creationHold.current=false;setCreationUncertain(false);}},[recovery.retired]);
  const [paymentStatus, setPaymentStatus] = useState<"idle" | "starting" | "ready" | "closed" | "error">("idle");

  const fetchProduct = useServerFn(getProduct);
  const productQ = useQuery({
    queryKey: ["guest-checkout-product", slug],
    enabled: !!slug && cart.length === 1,
    queryFn: () => fetchProduct({ data: { slug: slug! } }),
    staleTime: 60_000,
  });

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
    {
      items,
      shipping_country: country,
      checkout_currency: digitalCurrency !== "MYR" ? digitalCurrency : undefined,
      reward_code: appliedReward?.code ?? null,
      selected_gift_variant_id: selectedGiftVariantId,
    },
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

  // Both initial and same-page resumed payments must obtain a fresh exact
  // replay receipt. Reloads have no in-memory request and must use re-entry.
  const verifyExactGuest=async(request:GuestCheckoutCreationRequest,orderId:string,expectedToken?:string)=>{
    assertCurrent();
    const stored=readCheckoutCreationIdentity(checkoutIdentityStorage(true),actor,true);
    if(!stored||stored.order_id!==orderId||stored.creation_request_id!==request.creation_request_id||
       stored.creation_secret!==request.creation_secret||stored.quote_hash!==request.expected_quote_hash)
      throw new GuestOrderCreationUncertain();
    const result=await replayGuest({data:{order_id:orderId,checkout_request:request},fetch:createFreeClaimScopedFetch(actor,assertCurrent)});
    assertCurrent();
    requireOriginalCheckoutCreationIdentity(checkoutIdentityStorage(true),actor,true,stored,request.expected_quote_hash);
    if(result.id!==orderId||result.creation_request_id!==request.creation_request_id||
       typeof result.guest_token!=="string"||!result.guest_token||
       (expectedToken!==undefined&&result.guest_token!==expectedToken)||
       result.commerce_quote?.quote_hash!==request.expected_quote_hash||
       result.total_cents!==result.commerce_quote.grand_total_cents||result.currency!==result.commerce_quote.currency||
       (result.payment_mode!=="sandbox"&&result.payment_mode!=="live"))throw new GuestOrderCreationUncertain();
    const payment_mode: "sandbox" | "live" = result.payment_mode === "sandbox" ? "sandbox" : "live";
    const verified: Omit<typeof result, "payment_mode"> & { payment_mode: "sandbox" | "live" } = {...result, payment_mode};
    return verified;
  };
  const submit = useMutation({
    // The order is created before payment startup. Automatic mutation retries
    // could create a second order after startup fails before state rerenders.
    retry: false,
    mutationFn: async (rail?: "hitpay") => {
      assertCurrent();
      const savedAttempt = orderAttemptRef.current ?? orderAttempt;
      if ((!savedAttempt&&recovery.held)||creationHold.current) throw new GuestOrderCreationUncertain();
      if (missingKit&&!savedAttempt) throw new Error("Reconfigure your kit before paying.");
      const quoteForSubmit = savedAttempt?.quote ?? activeQuote;
      if (!savedAttempt && items.length === 0) throw new Error("Nothing to check out.");
      if (!quoteForSubmit || (!savedAttempt && (quoteQuery.isFetching || quoteQuery.isError))) {
        throw new Error(t("commerce.quote.wait"));
      }
      // FR-C05: when nothing ships the address block is hidden, so never post an
      // empty postal address. The server stores NULL for a non-physical order
      // anyway; the sentinel only satisfies the order schema. Physical orders
      // send the real address.
      const input=savedAttempt?.input??guestOriginalInput(quoteForSubmit.quote_hash,{
        digital:digitalOnly,email,name:shippingName,phone,address,city,postcode,country,
        notes:"",reward:appliedReward?.code??"",gift:selectedGiftVariantId??"",
      },items);
      const options: Parameters<typeof createOrResumeGuestPayment>[0] = {
        attempt: savedAttempt,
        input,
        quote: quoteForSubmit,
        createOrder: async (args) => {
          assertCurrent();
          const identity=recovery.identityForSubmit(args.data.expected_quote_hash);
          if(!identity.creation_secret)throw new GuestOrderCreationUncertain();
          const request:GuestCheckoutCreationRequest=freezeCheckoutRequest({
            ...args.data,
            ...(digitalCurrency !== "MYR" ? { checkout_currency: digitalCurrency } : {}),
            creation_request_id:identity.creation_request_id,
            creation_secret:identity.creation_secret,
          });
          setOriginalCreationRequest(request);
          const result=await create({data:request,fetch:createFreeClaimScopedFetch(actor,assertCurrent)});
          assertCurrent();
          if(result.creation_request_id!==identity.creation_request_id||!result.id||!result.guest_token||result.total_cents!==quoteForSubmit.grand_total_cents||result.currency!==quoteForSubmit.currency)throw new GuestOrderCreationUncertain();
          // R166: Persist first-party UTM / fbclid / ttclid / gclid attribution on guest order
          const storedAttr = readStoredCommerceAttribution();
          if (storedAttr) {
            void attachOrderAttribution({
              data: { order_id: result.id, guest_token: result.guest_token, attribution: storedAttr as Record<string, unknown> },
            }).catch(() => {});
          }
          rememberCheckoutCreation(checkoutIdentityStorage(true),actor,true,identity,result.id);
          const replayed=await verifyExactGuest(request,result.id,result.guest_token);
          if(replayed.status!=="pending")throw new GuestOrderCreationUncertain();
          if(replayed.total_cents!==result.total_cents||replayed.currency!==result.currency)throw new GuestOrderCreationUncertain();
          exactPaymentRequest.current=Object.freeze(request);
          previousPaymentMode.current=replayed.payment_mode;
          return result;
        },
        startPayment: async (args) => {
          assertCurrent();
          const request=exactPaymentRequest.current;
          const stored=readCheckoutCreationIdentity(checkoutIdentityStorage(true),actor,true);
          if(!request||!stored||stored.order_id!==args.data.order_id||stored.creation_request_id!==request.creation_request_id||
            stored.creation_secret!==request.creation_secret||stored.quote_hash!==request.expected_quote_hash)
            throw new GuestOrderCreationUncertain();
          const verified=await verifyExactGuest(request,args.data.order_id,args.data.guest_token);
          if(verified.status!=="pending"||
             (previousPaymentMode.current!==null&&verified.payment_mode!==previousPaymentMode.current))throw new GuestOrderCreationUncertain();
          assertCurrent();
          return start({data:{...args.data,checkout_request:request,...(paymentRevision.current!==undefined?{expected_mode:previousPaymentMode.current!,payment_revision:paymentRevision.current}:{})},fetch:createFreeClaimScopedFetch(actor,assertCurrent)});
        },
        assertCurrent,
        onOrderCreated: (attempt) => {
          orderAttemptRef.current = attempt;
          setOrderAttempt(attempt);
        },
        // A resumed attempt must come back in the same environment it started
        // in; a switch is stopped rather than silently charged.
        previousMode: previousPaymentMode.current,
      };
      if(rail==="hitpay")return createOrResumeGuestPayment(options);
      return {attempt:await createOrResumeGuestOrder(options),payment:null};
    },
    onMutate: () => {
      setPaymentStatus("starting");
    },
    onSuccess: (res) => {
      if (!isCurrent()) return;
      orderAttemptRef.current = res.attempt;
      setOrderAttempt(res.attempt);
      if(res.payment)previousPaymentMode.current = res.payment.mode;
      setPay(res.payment);
      setPaymentStatus(res.payment?"ready":"idle");
    },
    onError: (e: any) => {
      if (!isCurrent()) return;
      if (e instanceof GuestOrderCreationUncertain && !orderAttemptRef.current) {
        creationHold.current = true;
        setCreationUncertain(true);
      }
      const message = e?.message ?? "Could not start secure payment.";
      setPaymentStatus("error");
      toast.error(message);
    },
    onSettled: () => { submitInFlight.current = false; },
  });

  const replayOriginal=async(saved:StoredCheckoutCreation,fields?:CheckoutReentryFields,restored?:CheckoutJourneyReply["original_request"])=>{
    assertCurrent();if(!saved.order_id)throw Error("checkout_replay_unavailable");
    requireOriginalCheckoutCreationIdentity(checkoutIdentityStorage(true),actor,true,saved,saved.quote_hash);
    const request=restored?freezeCheckoutRequest(parseGuestCheckoutCreation(restored)):fields?(!missingKit&&items.length?freezeCheckoutRequest(guestReentryRequest(saved,fields,items)):null):
      matchesOriginalCheckoutRequest(saved,originalCreationRequest)?originalCreationRequest:null;
    if(!request)throw Error("checkout_replay_unavailable");
    const result=await verifyExactGuest(request,saved.order_id);
    if(result.status!=="pending"){void nav({to:"/checkout/success",search:{order_id:result.id,token:result.guest_token}});return;}
    const {creation_request_id,creation_secret,...body}=request;
    const attempt:GuestOrderAttempt={order:{id:result.id,guest_token:result.guest_token,total_cents:result.total_cents,currency:result.currency},
      input:{...body,notes:body.notes??null,reward_code:body.reward_code??null},quote:result.commerce_quote};
    setOriginalCreationRequest(request);exactPaymentRequest.current=request;orderAttemptRef.current=attempt;setOrderAttempt(attempt);
    previousPaymentMode.current=result.payment_mode;creationHold.current=false;setCreationUncertain(false);
    setEmail(request.email);setShippingName(request.shipping_name);setPhone(request.shipping_phone);setAddress(request.shipping_address);setCity(request.shipping_city);setPostcode(request.shipping_postcode);setCountry(request.shipping_country);
    setCart(request.items);
  };
  // A title we have not read is not "ILWIR item". Keep it null and let the two render sites
  // show a skeleton, so the page never names a product it has not been told about.
  const productTitle = ((productQ.data as any)?.product?.title as string | undefined)?.trim() || null;
  // A quote that has SETTLED with "needs configuration" is a correct stop, not a slow read. It must
  // never arm the ceiling - the page is already telling the buyer exactly what to do. Only a settled
  // error is excluded: a quote still in flight on a configurable line keeps its protection.
  const quoteNeedsConfiguration =
    quoteQuery.isError &&
    String((quoteQuery.error as any)?.message ?? "").includes("QUOTE_LINE_NEEDS_CONFIGURATION");

  // `missingKit` is a legitimate stop, not a slow read - it must never trip the deadline.
  const summaryPending =
    !missingKit && !quoteNeedsConfiguration && (!activeQuote || !productTitle);
  const readOverdue = useDeadline(summaryPending, GUEST_READ_DEADLINE_MS);
  const firstProductImageUrl =
    ((productQ.data as any)?.product?.product_images ?? [])
      .slice()
      .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0))[0]?.url ?? null;
  // R166b: Hoist hook above all conditional early returns (fixes React error #310)
  const guestBeginTrackedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeQuote?.quote_hash || guestBeginTrackedRef.current === activeQuote.quote_hash) return;
    guestBeginTrackedRef.current = activeQuote.quote_hash;
    trackBeginCheckout({
      value: activeQuote.grand_total_cents / 100,
      currency: activeQuote.currency,
      items: (activeQuote.lines ?? []).map((l: any) => ({
        item_id: l.product_id && l.variant_id ? `${l.product_id}:${l.variant_id}` : String(l.variant_id ?? ""),
        item_name: String(l.product_title ?? productTitle ?? ""),
        price: Number(l.unit_price_cents ?? 0) / 100,
        quantity: Number(l.quantity ?? 1),
        currency: activeQuote.currency,
      })),
    });
  }, [activeQuote, productTitle]);

  if(!orderAttempt&&!pay&&recovery.held)return <CheckoutCreationRecovery recovery={recovery} itemsReady={!missingKit&&items.length>0}
    currentQuoteHash={items.length>0?(!missingKit&&quoteQuery.data&&!quoteQuery.isFetching&&!quoteQuery.isError?quoteQuery.data.quote_hash:null):undefined}
    onReplay={replayOriginal} canReplayKnown={!!recovery.stored&&matchesOriginalCheckoutRequest(recovery.stored,originalCreationRequest)} onReplayKnown={(saved,restored)=>replayOriginal(saved,undefined,restored)} onRetry={()=>{creationHold.current=false;setCreationUncertain(false);}}/>;

  if (!orderAttempt&&(ucp_cart || ucp_token)) {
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
  if (!orderAttempt&&items.length === 0) {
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

  // The quote refuses to price a line that still needs configuration. That guard
  // is correct and stays as it is; what was wrong is that the page then showed a
  // buyer no money at all - measured on the served page 2026-12-22, /checkout/guest
  // for the Obsidian jersey rendered no price and no delivery line anywhere. The
  // variant the buyer picked carries its own price, so show that price and label
  // it for what it is: the price before configuration.
  const blockedLinePriceCents: number | null =
    (typeof guestVariant?.price_cents === "number" && guestVariant.price_cents > 0
      ? guestVariant.price_cents
      : ((productQ.data as any)?.product?.product_variants ?? [])
          .map((v: any) => v?.price_cents)
          .filter((n: any) => typeof n === "number" && n > 0)
          .sort((a: number, b: number) => a - b)[0]) ?? null;

  // Malaysia delivery is free by policy. "MYR 0.00" reads as a charge that
  // happens to be zero, not as a promise, so say it in words. It steps aside for
  // a non-MY address and for a digital-only cart, where nothing ships.
  // `country` holds the country LABEL ("Malaysia"), not the ISO code, so compare
  // through the resolver the rest of this file already uses. Comparing it to "MY"
  // directly is always true, which is how the first version of this line managed
  // to render nowhere at all (caught on the served page 2026-12-22 03:04).
  const deliveryNote =
    digitalOnly || resolveShippingRegion(country) !== "MY" ? null : t("cart.shippingFreeMy");

  return (
    <div dir={dir} className="ilwir-store-light mx-auto max-w-lg px-5 py-8">
      <div className="mb-1">
        <BackButton fallbackTo="/store" />
      </div>
      <p className="text-xs uppercase tracking-widest text-amber-300/80">
        Welcome — you're joining ILWIR
      </p>
      <h1 className="mt-2 font-display text-2xl text-pearl">
        {isMulti
          ? `${cart.length} items in your cart`
          : productTitle
            ? `Claim your ${productTitle}`
            : <span className="inline-block h-[1em] w-40 animate-pulse rounded bg-pearl/20 align-middle" aria-hidden="true" />}
        {!isMulti && !productTitle && <span className="sr-only">{t("common.loading")}</span>}
      </h1>
      <p className="mt-1 text-sm text-pearl/60">
        Your ILWIR player account is set up for you the moment you order — no password to
        remember. Wear the code. Just represent.
      </p>

      {missingKit && (
        <div role="alert" className="mt-5 border-l-2 border-amber-300 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
          {t("store.kit.checkout.lostDetails")}
          {slug && <button type="button" className="ml-2 min-h-11 font-semibold underline"
            onClick={() => nav({ to: "/product/$slug", params: { slug } })}>{t("store.kit.checkout.configureKit")}</button>}
        </div>
      )}

      {readOverdue && (
        <div role="alert" className="mt-5 border-l-2 border-amber-300 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
          <p>{t("commerce.quote.wait")}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => { void quoteQuery.refetch(); void productQ.refetch(); }}
              className="min-h-11 font-semibold underline underline-offset-2"
            >
              {t("common.retry")}
            </button>
          </div>
        </div>
      )}

      {cart.length > 0 && (
        <section aria-label={t("store.kit.summary.kit")} className="mt-5 border-y border-amber-400/20 py-4 text-sm">
          <h2 className="text-xs font-semibold uppercase text-amber-300">{t("store.kit.summary.kit")}</h2>
          <div className="mt-2 flex items-start gap-3">
            <LuxuryMediaThumb src={firstProductImageUrl} alt={productTitle ?? ""} size="md" />
            <div className="min-w-0">
              <p className="text-pearl">
                {guestVariant?.product_packages?.title ?? productTitle ?? (
                  <span className="inline-block h-[1em] w-32 animate-pulse rounded bg-pearl/20 align-middle" aria-hidden="true" />
                )}
                {guestVariant?.product_packages?.title || productTitle
                  ? ` · ${guestVariant?.size ?? t("store.kit.summary.oneSize")}`
                  : null}
              </p>
              {guestKit && <p className="mt-1 text-pearl/75">{kitSummary(guestKit.values, t)}</p>}
              <p className="mt-1 text-pearl/75">{t("store.kit.summary.quantity")} {cart[0]?.quantity ?? 1}</p>
            </div>
          </div>
          {(cart[0]?.quantity ?? 1) > 1 && guestKit && isPersonalizedKit(guestKit.values) && (
            <p role="note" className="mt-1 text-xs leading-snug text-amber-200">{t("store.kit.samePrint")}</p>
          )}
          {activeQuote ? (
            <p className="mt-2 font-semibold text-pearl">
              {formatPriceCents(activeQuote.grand_total_cents, activeQuote.currency)}
            </p>
          ) : quoteQuery.isError ? (
            <>
              {!isMulti && String((quoteQuery.error as any)?.message ?? "").includes("QUOTE_LINE_NEEDS_CONFIGURATION") && blockedLinePriceCents != null && (
                <p className="mt-2 font-semibold text-pearl">
                  {formatPriceCents(blockedLinePriceCents, STORE_CURRENCY)}{" "}
                  <span className="text-xs font-normal text-pearl/60">before configuration</span>
                </p>
              )}
              <p role="alert" className="mt-2 flex flex-wrap items-center gap-x-3 text-rose-300">
                <span>
                  {String((quoteQuery.error as any)?.message ?? "").includes("QUOTE_LINE_NEEDS_CONFIGURATION")
                    ? "This kit requires custom printing options before checkout. Configure your kit on the product page first."
                    : t("commerce.quote.error")}
                </span>
                {String((quoteQuery.error as any)?.message ?? "").includes("QUOTE_LINE_NEEDS_CONFIGURATION") && slug ? (
                  <button
                    type="button"
                    onClick={() => nav({ to: "/product/$slug", params: { slug } })}
                    className="min-h-11 cursor-pointer font-semibold text-amber-300 underline underline-offset-2"
                  >
                    Configure kit
                  </button>
                ) : (
                  <button type="button" onClick={() => quoteQuery.refetch()}
                    className="min-h-11 cursor-pointer font-semibold text-amber-300 underline underline-offset-2">
                    {t("common.retry")}
                  </button>
                )}
              </p>
              {deliveryNote && <p className="mt-1 text-xs text-pearl/60">{deliveryNote}</p>}
            </>
          ) : (
            <p role="status" className="mt-2 font-semibold text-pearl/75">{t("commerce.quote.loading")}</p>
          )}
        </section>
      )}

      {isMulti && (
        <ul className="mt-4 divide-y divide-white/5 rounded-2xl border border-white/10 bg-black/30">
          {cart.map((l, index) => (
            <li
              key={`${l.variant_id}:${index}`}
              className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-pearl/90"
            >
              <div className="min-w-0 flex-1 truncate">
                {l.title ?? t("store.kit.checkout.itemFallback")}
                {l.variant_label ? ` · ${l.variant_label}` : ""}
                <span className="ml-2 text-[11px] text-pearl">{l.variant_id.slice(0, 8)}</span>
                {l.customization && (
                  <span className="block text-[11px] text-amber-200">
                    {kitSummary(l.customization.values, t)}
                    {l.quantity > 1 && isPersonalizedKit(l.customization.values) ? ` · ${t("store.kit.checkout.samePrintEach")}` : ""}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => updateQty(index, -1)}
                  disabled={!!orderAttempt}
                  aria-label={`Decrease ${l.title ?? "item"} quantity`}
                  className="h-11 w-11 rounded-full border border-white/10 text-pearl/70 hover:bg-white/5"
                >
                  −
                </button>
                <span className="w-8 text-center font-mono">{l.quantity}</span>
                <button
                  type="button"
                  onClick={() => updateQty(index, +1)}
                  disabled={!!orderAttempt}
                  aria-label={`Increase ${l.title ?? "item"} quantity`}
                  className="h-11 w-11 rounded-full border border-white/10 text-pearl/70 hover:bg-white/5"
                >
                  +
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Trust cues (non-blocking) */}
      <div className="mt-5 grid grid-cols-1 gap-2 text-xs text-pearl/70 sm:grid-cols-3">
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
          <Lock className="h-3.5 w-3.5 text-emerald-300" /> Encrypted payment
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" /> {(activeQuote?.currency ?? (digitalOnly ? digitalCurrency : REGION_DISPLAY_CURRENCY[resolveShippingRegion(country)])) === "MYR" ? "HitPay · DuitNow" : "HitPay · Cards"}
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

      {creationUncertain && (
        <div role="alert" className="mt-5 rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-amber-100">
          We could not confirm whether your order was created. No new payment page was opened. Check your receipt email or contact support before starting another checkout.
          <button type="button" className="mt-3 block min-h-11 underline" onClick={() => nav({ to: "/settings/support/contact" })}>Contact support</button>
        </div>
      )}
      {orderAttempt && !pay && paymentStatus!=="idle" && (
        <div
          role={paymentStatus === "error" ? "alert" : "status"}
          className="mt-5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100/90"
        >
          {paymentStatus === "starting"
            ? "Preparing secure payment for your saved order…"
            : paymentStatus === "closed"
              ? "Secure payment was closed. Check your saved order status before paying again."
              : paymentStatus === "error"
                ? "Secure payment could not be confirmed. Check your saved order status before paying again."
                : "This order is saved. Check its payment status before continuing."}
          <button
            type="button"
            disabled={submit.isPending}
            className="mt-2 block min-h-11 w-full rounded-lg border border-amber-400/40 font-semibold underline"
            onClick={() => nav({
              to: "/checkout/success",
              search: { order_id: orderAttempt.order.id, token: orderAttempt.order.guest_token },
            })}
          >
            Check saved order status
          </button>
        </div>
      )}

      {pay ? (
        <div className="mt-6 rounded-3xl border border-white/10 bg-black/30 p-4">
          <HitPayEmbed
            url={pay.url}
            paymentRequestId={pay.id}
            mode={pay.mode}
            onSuccess={() => {
              if (!isCurrent()) return;
              void nav({
                to: "/checkout/success",
                search: { order_id: pay.order_id, token: pay.guest_token } as any,
              });
            }}
            onClose={() => {
              if (!isCurrent()) return;
              setPay(null);
              setPaymentStatus("closed");
            }}
            onError={(e) => {
              if (!isCurrent()) return;
              const message = String((e as any)?.message ?? "Payment failed");
              setPay(null);
              setPaymentStatus("error");
              toast.error(message);
            }}
          />
        </div>
      ) : orderAttempt && previousPaymentMode.current ? (
        <div className="mt-6 space-y-4">
          <CommerceQuoteSummary quote={orderAttempt.quote} displayCountry={digitalOnly ? undefined : country} displayCurrency={digitalOnly ? digitalCurrency : undefined} />
          <GuestManualPaymentPanel key={orderAttempt.order.id} order={orderAttempt.order} shippingCountry={digitalOnly ? undefined : country} selectedCurrency={digitalOnly ? digitalCurrency : REGION_DISPLAY_CURRENCY[resolveShippingRegion(country)]} productIds={orderAttempt.quote.lines.map(line=>line.product_id)} mode={previousPaymentMode.current} actorRevision={actorRevision} assertCurrent={assertCurrent}
            verifyOriginal={async(mode)=>{const req=exactPaymentRequest.current;if(!req)throw new GuestOrderCreationUncertain();const result=await verifyExactGuest(req,orderAttempt.order.id,orderAttempt.order.guest_token);if(result.status!=="pending"||result.payment_mode!==mode)throw new GuestOrderCreationUncertain();}}
            hitpayBusy={submit.isPending} onHitpay={(mode,revision)=>{if(!isCurrent()||submitInFlight.current)return;previousPaymentMode.current=mode;paymentRevision.current=revision;submitInFlight.current=true;submit.mutate("hitpay");}}
            onReceipt={()=>nav({to:"/checkout/success",search:{order_id:orderAttempt.order.id,token:orderAttempt.order.guest_token}})} />
        </div>
      ) : (
        <form
          className="mt-6 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isCurrent() || submitInFlight.current || creationHold.current) return;
            if (!orderAttempt && !digitalOnly) {
              const issue=postcodeValidationMessage(country,postcode);
              if(issue){setPostcodeError(issue);document.getElementById("guest-postcode")?.focus();return;}
            }
            setPostcodeError(null);
            submitInFlight.current = true;
            submit.mutate(undefined);
          }}
        >
          <GuestCheckoutField
            id="guest-email"
            name="email"
            label={t("checkout.email")}
            autoComplete="email"
            value={email}
            onChange={setEmail}
            type="email"
            required
            disabled={!!orderAttempt || creationUncertain || submit.isPending}
          />
          <GuestCheckoutField
            id="guest-name"
            name="name"
            label={t("checkout.fullName")}
            autoComplete="shipping name"
            value={shippingName}
            onChange={setShippingName}
            required
            disabled={!!orderAttempt || creationUncertain || submit.isPending}
          />
          <GuestCheckoutField
            id="guest-phone"
            name="phone"
            label={t("checkout.phone")}
            autoComplete="shipping tel"
            inputMode="tel"
            value={phone}
            onChange={setPhone}
            required
            disabled={!!orderAttempt || creationUncertain || submit.isPending}
          />
          {!digitalOnly && <>
          <GuestCheckoutField
            id="guest-address"
            name="address"
            label={t("checkout.address")}
            autoComplete="shipping address-line1"
            value={address}
            onChange={setAddress}
            required
            disabled={!!orderAttempt || creationUncertain || submit.isPending}
          />
          <div className="grid grid-cols-2 gap-3">
            <GuestCheckoutField
              id="guest-city"
              name="city"
              label={t("checkout.city")}
              autoComplete="shipping address-level2"
              value={city}
              onChange={setCity}
              required
              disabled={!!orderAttempt || creationUncertain || submit.isPending}
            />
            <GuestCheckoutField
              id="guest-postcode"
              name="postcode"
              label={t("checkout.postcode")}
              autoComplete="shipping postal-code"
              inputMode="numeric"
              value={postcode}
              onChange={(v)=>{setPostcode(v);setPostcodeError(null);}}
              error={postcodeError ?? undefined}
              required
              disabled={!!orderAttempt || creationUncertain || submit.isPending}
            />
          </div>
          <DeliveryCountrySelect
            id="guest-country"
            label={t("checkout.country")}
            value={country}
            onChange={(v) => {
              setCountry(v);
              setPostcodeError(null);
            }}
            disabled={!!orderAttempt || creationUncertain || submit.isPending}
          />
          </>}
          {digitalOnly && (
            <DigitalCurrencySelect
              id="guest-digital-currency"
              value={digitalCurrency}
              onChange={setDigitalCurrency}
              disabled={!!orderAttempt || creationUncertain || submit.isPending}
            />
          )}

          {/* Guest promo redemption. The signed-in checkout has had this since
              launch; the guest form shipped without it, so an amount or
              free-shipping code could not be redeemed without an account.
              Only admin-issued discount codes resolve here — XP-level rewards
              stay account-only, because they are unlocked per user. */}
          <div className="pt-1">
            <label htmlFor="guest-reward" className="block text-xs uppercase tracking-widest text-pearl/60">
              {t("checkout.promoCode")} <span className="normal-case tracking-normal text-pearl/60">({t("checkout.optional")})</span>
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="guest-reward"
                name="promo-code"
                autoComplete="off"
                value={rewardInput}
                disabled={!!appliedReward || !!orderAttempt || creationUncertain || submit.isPending}
                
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
                  disabled={!rewardInput.trim() || applyReward.isPending || !!orderAttempt || creationUncertain || submit.isPending}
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

          {!orderAttempt && !pay && !creationUncertain && !submit.isPending && <GwpGiftPicker
          offer={offersQuery.data?.gwp ?? null}
          selectedId={selectedGiftVariantId}
          onChange={setSelectedGiftVariantId}
        />}
        {!missingKit && (activeQuote && (orderAttempt || !quoteQuery.isError) ? <CommerceQuoteSummary quote={activeQuote} displayCountry={digitalOnly ? undefined : country} displayCurrency={digitalOnly ? digitalCurrency : undefined} /> :
            <div role={quoteQuery.isError ? "alert" : "status"}>
              {/* The line price is shown once, in the kit summary above. Repeating it
                  here printed it twice on every single-line blocked page (served page
                  2026-12-22 03:04). A multi-line cart cannot be priced from one line's
                  variant, so it gets the message and the delivery promise, not a price. */}
              <p>
                {quoteQuery.isError
                  ? String((quoteQuery.error as any)?.message ?? "").includes("QUOTE_LINE_NEEDS_CONFIGURATION")
                    ? "This kit requires custom printing options before checkout. Configure your kit on the product page first."
                    : t("commerce.quote.error")
                  : t("commerce.quote.loading")}
              </p>
              {quoteQuery.isError && !String((quoteQuery.error as any)?.message ?? "").includes("QUOTE_LINE_NEEDS_CONFIGURATION") && (
                <button type="button" onClick={() => quoteQuery.refetch()} className="min-h-11 underline">{t("common.retry")}</button>
              )}
              {quoteQuery.isError && (slug || String((quoteQuery.error as any)?.message ?? "").includes("QUOTE_LINE_NEEDS_CONFIGURATION")) && (
                <button
                  type="button"
                  onClick={() =>
                    slug
                      ? nav({ to: "/product/$slug", params: { slug } })
                      : nav({ to: "/store" })
                  }
                  className="ml-3 min-h-11 font-semibold text-amber-300 underline"
                >
                  {String((quoteQuery.error as any)?.message ?? "").includes("QUOTE_LINE_NEEDS_CONFIGURATION")
                    ? slug
                      ? "Configure kit"
                      : "Browse & configure kit"
                    : "Review kit"}
                </button>
              )}
              {quoteQuery.isError && deliveryNote && <p className="mt-1 text-xs text-pearl/60">{deliveryNote}</p>}
            </div>)}
          {!user && <GuestWelcomeDiscountNote />}
          <AsyncButton
            type="submit"
            disabled={creationUncertain || missingKit || submit.isPending || !activeQuote || (!orderAttempt && (quoteQuery.isFetching || quoteQuery.isError))}
            className="mt-4 w-full rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-onyx shadow-[0_0_32px_rgba(212,175,55,0.35)] hover:bg-amber-300"
          >
            {submit.isPending ? "Preparing checkout…" : orderAttempt ? "Resume secure payment" : "Continue to secure payment"}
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
  error,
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
  error?: string;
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
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? id+"-error" : undefined}
        onChange={(e) => onChange(e.target.value)}
        className="min-h-11 w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-sm text-pearl outline-none focus:border-amber-400/40 aria-invalid:border-rose-400"
      />
      {error && <span id={id+"-error"} role="alert" className="mt-1 block text-xs text-rose-300">{error}</span>}
    </label>
  );
}
