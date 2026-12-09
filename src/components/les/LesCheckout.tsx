// LES guest checkout: one page, zero login. Contact & delivery -> review
// with live les_shipping_rates totals -> payment method (WhatsApp rail
// creates a real pending order; online rails appear only when enabled for
// every item). Form state persists to sessionStorage.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import {
  fetchLesProducts,
  fetchLesShippingRates,
  LES_STORE_SLUG,
  type LesProduct,
} from "@/lib/les/catalog";
import {
  clearLesCart,
  lesCartRailSupport,
  lesCartSubtotal,
  readLesCart,
  type LesCartLine,
} from "@/lib/les/cart";
import { createLesWhatsappOrder } from "@/lib/les/orders.server";
import { startLesHitpayCheckout } from "@/lib/les/les-hitpay.functions";
import { saveLesGuestOrder } from "@/lib/les/orders";
import { readLesCountry } from "@/lib/les/cart";
import { fetchLesStoreSettings, lesSettingsWhatsAppNumber, lesWhatsAppLinkWithNumber } from "@/lib/les/settings";
import { LesLogo } from "@/components/les/LesLogo";
import { LesFooter } from "@/components/les/LesFooter";
import { LesLangSelect, LesLangStrip } from "@/components/les/LesLangSelect";
import { formatLesPrice } from "@/components/les/LesStorefront";

const FORM_KEY = "les_checkout_form_v1";

type FormState = {
  name: string;
  phone: string;
  email: string;
  delivery: "delivery" | "pickup";
  country: string;
  address: string;
  city: string;
  postcode: string;
  note: string;
};

const EMPTY_FORM: FormState = {
  name: "",
  phone: "",
  email: "",
  delivery: "delivery",
  country: "MY",
  address: "",
  city: "",
  postcode: "",
  note: "",
};

function readForm(): FormState {
  if (typeof window === "undefined") return EMPTY_FORM;
  try {
    const raw = window.sessionStorage.getItem(FORM_KEY);
    return raw ? { ...EMPTY_FORM, ...JSON.parse(raw) } : { ...EMPTY_FORM, country: readLesCountry() };
  } catch {
    return EMPTY_FORM;
  }
}

/** Default payment method on the LES checkout. HitPay (online) is the default now
 * that the LES webhook branch is live; WhatsApp stays one tap away below it. */
/** Never show a customer a serialized validator payload: known codes become
 * sentences, anything that still looks like JSON falls back to plain words. */
function lesFriendlyError(raw: string, fallback: string): string {
  const m = (raw || "").toLowerCase();
  if (m.includes("custom_size_required")) return "Choose a width and height before placing the order.";
  if (m.includes("guest_email_required")) return "Add an email address so we can send your confirmation.";
  if (m.includes("order_lines_required")) return "Your bag is empty.";
  if (m.includes("shipping_address_required")) return "Add your delivery address.";
  if (m.includes("product_unavailable")) return "One of these pieces is no longer available. Please refresh your bag.";
  if (/[[{]/.test(raw)) return fallback;
  return raw || fallback;
}

// A customer reading this on WhatsApp needs the country in words, not a code.
const LES_COUNTRY_NAMES: Record<string, string> = {
  MY: "Malaysia",
  SG: "Singapore",
  BN: "Brunei",
  ID: "Indonesia",
  TH: "Thailand",
};

const LES_DEFAULT_PAYMENT_METHOD: "whatsapp" | "online" = "online";

export function LesCheckout({ rail }: { rail?: string }) {
  const { t } = useI18n();
  const live = useQuery({ queryKey: ["les-products"], queryFn: fetchLesProducts, staleTime: 10_000 });
  const shipping = useQuery({ queryKey: ["les-shipping"], queryFn: fetchLesShippingRates, staleTime: 60_000 });
  const settings = useQuery({ queryKey: ["les-settings"], queryFn: fetchLesStoreSettings, staleTime: 60_000 });
  const whatsappNumber = lesSettingsWhatsAppNumber(settings.data);
  const shippingRates = shipping.data ?? [];
  const products: LesProduct[] = live.data && live.data.length > 0 ? live.data : [];

  const [cart] = useState<LesCartLine[]>(() => readLesCart());
  const [form, setForm] = useState<FormState>(() => readForm());
  const [method, setMethod] = useState<"whatsapp" | "online">(LES_DEFAULT_PAYMENT_METHOD);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<{ order_id: string; order_ref: string; total_cents: number; currency: string; guest_token: string } | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(FORM_KEY, JSON.stringify(form));
    } catch {
      // ignore
    }
  }, [form]);

  useEffect(() => {
    track("checkout_start", { store_slug: LES_STORE_SLUG });
  }, []);

  const rails = useMemo(() => lesCartRailSupport(cart), [cart]);
  const subtotal = lesCartSubtotal(cart);
  const currency = cart[0]?.currency ?? "MYR";
  const rate = shippingRates.find((r) => r.region === form.country) ?? shippingRates.find((r) => r.region === "MY");
  const shippingFee = form.delivery === "pickup"
    ? 0
    : rate
      ? rate.free_above_cents != null && subtotal >= rate.free_above_cents
        ? 0
        : rate.rate_cents
      : 0;
  const total = subtotal + shippingFee;

  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const fieldErr: Record<"name" | "phone" | "email", string> = {
    name: form.name.trim() ? "" : "Enter your full name.",
    phone: form.phone.replace(/\D/g, "").length >= 7 ? "" : "Enter a phone number with at least 7 digits, for example +60 12 345 6789.",
    email: form.email.includes("@") ? "" : "Enter an email address we can send your confirmation to.",
  };
  const showErr = (k: "name" | "phone" | "email") => {
    if (!fieldErr[k]) return false;
    const typed = k === "name" ? form.name.length > 0 : k === "phone" ? form.phone.length > 0 : form.email.length > 0;
    return Boolean(touched[k]) || typed;
  };

  const canSubmit = cart.length > 0
    && form.name.trim()
    && form.phone.replace(/\D/g, "").length >= 7
    && form.email.trim()
    && (form.delivery === "pickup" || (form.address.trim() && form.city.trim() && form.postcode.trim()));

  const placeWhatsAppOrder = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const guest_token = crypto.randomUUID();
      const result = await createLesWhatsappOrder({
        data: {
          guest_email: form.email.trim(),
          guest_token,
          shipping_name: form.name.trim(),
          shipping_phone: form.phone.trim(),
          shipping_address: form.delivery === "pickup" ? "" : form.address.trim(),
          shipping_city: form.delivery === "pickup" ? "" : form.city.trim(),
          shipping_postcode: form.delivery === "pickup" ? "" : form.postcode.trim(),
          shipping_country: form.country,
          delivery_method: form.delivery,
          notes: form.note.trim(),
          lines: cart.map((l) => ({
            product_id: l.product_id ?? "",
            variant_id: l.variant_id ?? null,
            quantity: l.qty,
            custom_label: l.custom
              ? `${[l.custom.width, l.custom.height].filter(Boolean).join(" x ")} ${l.custom.unit}${l.custom.note ? `, ${l.custom.note}` : ""}`
              : undefined,
          })),
        },
      }) as { order_id: string; order_ref: string; total_cents: number; currency: string; guest_token: string };
      saveLesGuestOrder({ order_id: result.order_id, guest_token: result.guest_token, ref: result.order_ref, created_at: new Date().toISOString() });
      clearLesCart();
      track("store_whatsapp_click", { store_slug: LES_STORE_SLUG, product: "checkout" });
      setPlaced(result);
    } catch (e) {
      setError(lesFriendlyError((e as Error).message, t("les.orders.notFound")));
    } finally {
      setSubmitting(false);
    }
  };

  const placeHitpayOrder = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const guest_token = crypto.randomUUID();
      const result = await createLesWhatsappOrder({
        data: {
          guest_email: form.email.trim(),
          guest_token,
          shipping_name: form.name.trim(),
          shipping_phone: form.phone.trim(),
          shipping_address: form.delivery === "pickup" ? "" : form.address.trim(),
          shipping_city: form.delivery === "pickup" ? "" : form.city.trim(),
          shipping_postcode: form.delivery === "pickup" ? "" : form.postcode.trim(),
          shipping_country: form.country,
          delivery_method: form.delivery,
          notes: form.note.trim(),
          lines: cart.map((l) => ({
            product_id: l.product_id ?? "",
            variant_id: l.variant_id ?? null,
            quantity: l.qty,
            custom_label: l.custom
              ? `${[l.custom.width, l.custom.height].filter(Boolean).join(" x ")} ${l.custom.unit}${l.custom.note ? `, ${l.custom.note}` : ""}`
              : undefined,
          })),
        },
      }) as { order_id: string; order_ref: string; guest_token: string };
      saveLesGuestOrder({ order_id: result.order_id, guest_token: result.guest_token, ref: result.order_ref, created_at: new Date().toISOString() });
      const payment = await startLesHitpayCheckout({ data: { order_id: result.order_id, guest_token: result.guest_token } }) as { url: string };
      clearLesCart();
      track("checkout_payment_start", { store_slug: LES_STORE_SLUG, method: "hitpay" });
      window.location.assign(payment.url);
    } catch (e) {
      setError(lesFriendlyError((e as Error).message, t("les.orders.notFound")));
      setSubmitting(false);
    }
  };

  if (placed) {
    const waLines = [
      t("les.orderGreeting"),
      `${t("les.checkout.orderRef")} #${placed.order_ref}`,
      ...cart.map((l) => {
        const custom = l.custom && (l.custom.width || l.custom.height)
          ? `${l.custom.width} x ${l.custom.height} ${l.custom.unit}${l.custom.note ? `, ${l.custom.note}` : ""}`
          : null;
        const size = l.size === "custom" ? (custom ?? t("les.size.custom")) : l.size ? t(`les.size.${l.size}`) : null;
        const line = `- ${l.title}${l.finish ? ` (${t(`les.finish.${l.finish}`)})` : ""}${size ? ` / ${size}` : ""} x${l.qty}`;
        return l.unit_price_cents
          ? `${line} - ${formatLesPrice(l.unit_price_cents * l.qty, placed.currency)}`
          : line;
      }),
      `${t("les.checkout.total")}: ${formatLesPrice(placed.total_cents, placed.currency)}`,
      form.name.trim() ? `${t("les.checkout.name")}: ${form.name.trim()}` : "",
      form.country ? `Country: ${LES_COUNTRY_NAMES[form.country] ?? form.country}` : "",
      form.delivery === "delivery" && form.address.trim()
        ? `Address: ${[form.address.trim(), form.city.trim(), form.postcode.trim()].filter(Boolean).join(", ")}`
        : "",
      form.delivery === "pickup" ? "Self-pickup at Nilai 3 showroom" : "",
      form.note.trim() ? `${t("les.checkout.note")}: ${form.note.trim()}` : "",
    ].filter(Boolean);
    return (
      <div className="les">
        <header className="les-header">
          <Link to="/littleegyptshop" aria-label={t("les.eyebrow")}>
            <LesLogo className="les-logo" />
          </Link>
          <div className="les-headericons">
            <LesLangSelect />
          </div>
        </header>
        <section className="les-placed" id="les-main">
          <img src="/les/main-logo.webp" alt="" className="les-cartempty-crest" width="104" height="104" />
          <h1>{t("les.checkout.placed")}</h1>
          <p>
            {t("les.checkout.orderRef")} <span dir="ltr" className="les-orderref">#{placed.order_ref}</span>
          </p>
          <p>{t("les.checkout.placedBody")}</p>
          <p className="les-cartsubtotal">
            {t("les.checkout.total")}: <strong>{formatLesPrice(placed.total_cents, placed.currency)}</strong>
          </p>
          <div className="les-cartctas">
            <a className="les-wa" href={lesWhatsAppLinkWithNumber(whatsappNumber, waLines)} target="_blank" rel="noreferrer">
              {t("les.checkout.openWhatsApp")}
            </a>
            <Link to="/littleegyptshop/orders" search={{ order_id: placed.order_id, token: placed.guest_token }} className="les-details">
              {t("les.orders.viewReceipt")}
            </Link>
            <Link to="/littleegyptshop" className="les-details">{t("les.checkout.continueShopping")}</Link>
          </div>
        </section>
        <LesFooter />
      </div>
    );
  }

  return (
    <div className="les">
      <header className="les-header">
        <Link to="/littleegyptshop" aria-label={t("les.eyebrow")}>
          <LesLogo className="les-logo" />
        </Link>
        <div className="les-headericons">
          <LesLangSelect />
          <Link to="/littleegyptshop" className="les-cartlink">{t("les.backToShop")}</Link>
        </div>
      </header>
      <LesLangStrip />

      <section className="les-checkout" id="les-main">
        <h1>{t("les.checkout.title")}</h1>
        <p className="les-checkout-noaccount">{t("les.checkout.noAccount")}</p>

        <fieldset className="les-form">
          <legend>{t("les.checkout.contact")}</legend>
          <label>
            <span>{t("les.checkout.name")}</span>
            <input
              value={form.name}
              aria-invalid={!form.name.trim()}
              aria-describedby={showErr("name") ? "les-name-err" : undefined}
              onBlur={() => setTouched((t) => ({ ...t, name: true }))}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              autoComplete="name"
            />
            {showErr("name") && <span className="les-fielderr" id="les-name-err">{fieldErr.name}</span>}
          </label>
          <label>
            <span>{t("les.checkout.phone")}</span>
            <input
              value={form.phone}
              aria-invalid={form.phone.replace(/\D/g, "").length < 7}
              aria-describedby={showErr("phone") ? "les-phone-err" : undefined}
              onBlur={() => setTouched((t) => ({ ...t, phone: true }))}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              autoComplete="tel"
              inputMode="tel"
              placeholder="+60"
            />
            {showErr("phone") && <span className="les-fielderr" id="les-phone-err">{fieldErr.phone}</span>}
          </label>
          <label>
            <span>{t("les.checkout.email")}</span>
            <input
              type="email"
              value={form.email}
              aria-invalid={!form.email.includes("@")}
              aria-describedby={showErr("email") ? "les-email-err" : undefined}
              onBlur={() => setTouched((t) => ({ ...t, email: true }))}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              autoComplete="email"
              inputMode="email"
            />
            {showErr("email") && <span className="les-fielderr" id="les-email-err">{fieldErr.email}</span>}
          </label>
          <div className="les-optrow" role="group" aria-label={t("les.checkout.deliveryMethod")}>
            <button type="button" className={form.delivery === "delivery" ? "les-sizechip on" : "les-sizechip"} onClick={() => setForm({ ...form, delivery: "delivery" })}>
              {t("les.checkout.delivery")}
            </button>
            <button type="button" className={form.delivery === "pickup" ? "les-sizechip on" : "les-sizechip"} onClick={() => setForm({ ...form, delivery: "pickup" })}>
              {t("les.checkout.pickup")}
            </button>
          </div>
          {form.delivery === "delivery" && (
            <>
              <label>
                <span>{t("les.pdp.country")}</span>
                <select className="les-select" value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })}>
                  {(shippingRates.length > 0 ? shippingRates : [{ region: "MY", label: "Malaysia" }]).map((r) => (
                    <option key={r.region} value={r.region}>{r.label ?? r.region}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t("les.checkout.address")}</span>
                <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} autoComplete="street-address" />
              </label>
              <div className="les-custom-grid">
                <label>
                  <span>{t("les.checkout.city")}</span>
                  <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} autoComplete="address-level2" />
                </label>
                <label>
                  <span>{t("les.checkout.postcode")}</span>
                  <input value={form.postcode} onChange={(e) => setForm({ ...form, postcode: e.target.value })} autoComplete="postal-code" inputMode="numeric" />
                </label>
              </div>
            </>
          )}
          <label>
            <span>{t("les.checkout.note")}</span>
            <input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </label>
        </fieldset>

        <fieldset className="les-form">
          <legend>{t("les.checkout.review")}</legend>
          <ul className="les-review-lines">
            {cart.map((l, i) => (
              <li key={`${l.slug}-${i}`}>
                <span>
                  {l.title}
                  {l.finish ? ` · ${t(`les.finish.${l.finish}`)}` : ""}
                  {l.size ? ` · ${t(`les.size.${l.size}`)}` : ""}
                  {l.custom && (l.custom.width || l.custom.height)
                    ? ` · ${[l.custom.width, l.custom.height].filter(Boolean).join(" x ")} ${l.custom.unit}`
                    : ""}
                  {` × ${l.qty}`}
                </span>
                <span>{formatLesPrice((l.unit_price_cents ?? 0) * l.qty, l.currency ?? currency)}</span>
              </li>
            ))}
          </ul>
          <p className="les-review-total"><span>{t("les.checkout.subtotal")}</span><span>{formatLesPrice(subtotal, currency)}</span></p>
          <p className="les-review-total">
            <span>{t("les.checkout.shipping")}</span>
            <span>{shippingFee === 0 ? t("les.pdp.free") : formatLesPrice(shippingFee, currency)}</span>
          </p>
          {form.delivery !== "pickup" && form.country === "MY" && rate && rate.rate_cents === 0 && (
            <p className="les-review-note">{t("les.ship.freeMy")}</p>
          )}
          <p className="les-review-total les-review-grand"><span>{t("les.checkout.total")}</span><span>{formatLesPrice(total, currency)}</span></p>
        </fieldset>

        <fieldset className="les-form">
          <legend>{t("les.checkout.payment")}</legend>
          {rails.mixed && (
            <div className="les-mixedrail" role="alert">
              <strong>{t("les.cart.mixedRailTitle")}</strong>
              <p>{t("les.cart.mixedRailBody")}</p>
            </div>
          )}
          {rails.onlineAll && (
            <button type="button" className={method === "online" ? "les-paymethod on" : "les-paymethod"} onClick={() => setMethod("online")}>
              <span>{t("les.pay.hitpay")}</span>
              <span className="les-payhint">{t("les.pay.hitpayHint")}</span>
            </button>
          )}
          {rails.whatsappAll && (
            <button type="button" className={method === "whatsapp" ? "les-paymethod on" : "les-paymethod"} onClick={() => setMethod("whatsapp")}>
              {t("les.checkout.payWhatsApp")}
            </button>
          )}
          {method === "whatsapp" && rails.whatsappAll && (
            <button type="button" className="les-wa les-placeorder" disabled={!canSubmit || submitting} onClick={placeWhatsAppOrder}>
              {t("les.checkout.placeOrder")}
            </button>
          )}
          {method === "online" && rails.onlineAll && (
            <button type="button" className="les-buynow les-placeorder" disabled={!canSubmit || submitting} onClick={placeHitpayOrder}>
              {t("les.pay.payNow").replace("{amount}", formatLesPrice(total, currency))}
            </button>
          )}
          {!canSubmit && cart.length > 0 && (
            <p className="les-hint" role="status">
              Add your name, phone and email, and the full delivery address, to place the order.
            </p>
          )}
          {!rails.onlineAll && (
            <div className="les-paymethod les-paymethod-soon" aria-disabled="true">
              <span>{t("les.checkout.payHitPay")}</span>
              <span className="les-soon">{t("les.checkout.comingSoon")}</span>
            </div>
          )}
          {error && <p className="les-error" role="alert">{error}</p>}
        </fieldset>
      </section>
      <LesFooter />
    </div>
  );
}
