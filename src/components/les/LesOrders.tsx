// LES guest order lookup: token route (from checkout confirmation) or
// email + order ref. Lists saved guest orders and shows receipt detail.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n";
import { lookupLesGuestOrder, getLesGuestOrderReceipt, type LesOrderLookupItem } from "@/lib/les/orders.server";
import { readLesGuestOrders, type LesGuestOrderRef } from "@/lib/les/orders";
import { LesLogo } from "@/components/les/LesLogo";
import { LesFooter } from "@/components/les/LesFooter";
import { LesLangSelect } from "@/components/les/LesLangSelect";
import { formatLesPrice } from "@/components/les/LesStorefront";

function money(cents: number, currency: string) {
  return formatLesPrice(cents, currency);
}

// Map raw DB status/payment strings to translated labels (full BM/AR/etc.
// switch: no English status leaks). Unknown values fall back to the raw text.
function lesStatusText(t: (key: string) => string, status: string): string {
  const s = (status || "").toLowerCase();
  if (s === "pending" || s === "awaiting" || s === "awaiting_confirmation") return t("les.orders.awaiting");
  if (s === "confirmed") return t("les.orders.confirmed");
  if (s === "paid") return t("les.orders.paid");
  return status;
}

function Receipt({ orderId, token }: { orderId: string; token: string }) {
  const { t } = useI18n();
  const receipt = useQuery({
    queryKey: ["les-order-receipt", orderId],
    queryFn: () => getLesGuestOrderReceipt({ data: { order_id: orderId, guest_token: token } }) as Promise<{
      order: { id: string; ref: string; status: string; currency: string; subtotal_cents: number; shipping_cents: number; total_cents: number; created_at: string; payment_status: string; shipping_name: string; shipping_city: string };
      items: Array<{ id: string; product_title: string; variant_label: string | null; custom_label: string | null; quantity: number; unit_price_cents: number }>;
    }>,
    staleTime: 30_000,
  });

  if (receipt.isPending) return <p>{t("les.orders.loading")}</p>;
  if (receipt.isError) return <p className="les-error" role="alert">{t("les.orders.notFound")}</p>;
  const data = receipt.data as {
    order: { id: string; ref: string; status: string; currency: string; subtotal_cents: number; shipping_cents: number; total_cents: number; created_at: string; payment_status: string; shipping_name: string; shipping_city: string };
    items: Array<{ id: string; product_title: string; variant_label: string | null; custom_label: string | null; quantity: number; unit_price_cents: number }>;
  };

  return (
    <section className="les-receipt">
      <p className="les-orderref" dir="ltr">#{data.order.ref}</p>
      <p className="les-orderstatus">
        {t("les.orders.status")}: <strong>{lesStatusText(t, data.order.status)}</strong>
        {" · "}
        {t("les.orders.payment")}: <strong>{lesStatusText(t, data.order.payment_status)}</strong>
      </p>
      <p className="les-orderstatus">{new Date(data.order.created_at).toLocaleString()}</p>
      <ul className="les-review-lines">
        {data.items.map((it) => (
          <li key={it.id}>
            <span>
              {it.product_title}
              {it.variant_label ? ` · ${it.variant_label}` : ""}
              {it.custom_label ? ` · ${it.custom_label}` : ""}
              {` × ${it.quantity}`}
            </span>
            <span>{money(it.unit_price_cents * it.quantity, data.order.currency)}</span>
          </li>
        ))}
      </ul>
      <p className="les-review-total"><span>{t("les.checkout.subtotal")}</span><span>{money(data.order.subtotal_cents, data.order.currency)}</span></p>
      <p className="les-review-total"><span>{t("les.checkout.shipping")}</span><span>{money(data.order.shipping_cents, data.order.currency)}</span></p>
      <p className="les-review-total les-review-grand"><span>{t("les.checkout.total")}</span><span>{money(data.order.total_cents, data.order.currency)}</span></p>
    </section>
  );
}

export function LesOrders({ orderId, token }: { orderId?: string; token?: string }) {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [ref, setRef] = useState("");
  const [lookup, setLookup] = useState<{ email: string; ref: string } | null>(null);
  const [selected, setSelected] = useState<LesGuestOrderRef | null>(
    orderId && token ? { order_id: orderId, guest_token: token, ref: "", created_at: "" } : null,
  );
  const saved = readLesGuestOrders();

  const results = useQuery({
    queryKey: ["les-order-lookup", lookup?.email, lookup?.ref],
    queryFn: () => lookupLesGuestOrder({ data: { email: lookup!.email, order_ref: lookup!.ref } }) as Promise<LesOrderLookupItem[]>,
    enabled: lookup !== null,
    staleTime: 30_000,
  });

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

      <section className="les-orders" id="les-main">
        <h1>{t("les.orders.title")}</h1>

        {selected ? (
          <>
            <Receipt orderId={selected.order_id} token={selected.guest_token} />
            <button type="button" className="les-details" onClick={() => setSelected(null)}>← {t("les.orders.title")}</button>
          </>
        ) : (
          <>
            {saved.length > 0 && (
              <>
                <h2>{t("les.orders.saved")}</h2>
                <ul className="les-order-list">
                  {saved.map((o) => (
                    <li key={o.order_id}>
                      <button type="button" className="les-order-row" onClick={() => setSelected(o)}>
                        <span className="les-orderref" dir="ltr">#{o.ref}</span>
                        <span className="les-orderdate">{o.created_at ? new Date(o.created_at).toLocaleDateString() : ""}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}

            <h2>{t("les.orders.lookup")}</h2>
            <div className="les-form">
              <label>
                <span>{t("les.orders.contactLabel")}</span>
                <input type="text" inputMode="text" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              <label>
                <span>{t("les.orders.refLabel")}</span>
                <input value={ref} onChange={(e) => setRef(e.target.value)} dir="ltr" placeholder="LES-20261209-XXXX" />
              </label>
              <button
                type="button"
                className="les-addcart"
                disabled={!email.trim() || !ref.trim()}
                onClick={() => setLookup({ email: email.trim(), ref: ref.trim() })}
              >
                {t("les.orders.lookup")}
              </button>
            </div>

            {lookup && (
              <>
                {results.isPending && <p>{t("les.orders.loading")}</p>}
                {results.isError && <p className="les-error" role="alert">{t("les.orders.notFound")}</p>}
                {results.data && (results.data as LesOrderLookupItem[]).length === 0 && <p>{t("les.orders.none")}</p>}
                {results.data && (results.data as LesOrderLookupItem[]).length > 0 && (
                  <ul className="les-order-list">
                    {(results.data as LesOrderLookupItem[]).map((o) => (
                      <li key={o.order_id}>
                        <button type="button" className="les-order-row" onClick={() => setSelected({ order_id: o.order_id, guest_token: o.guest_token, ref: o.ref, created_at: o.created_at })}>
                          <span className="les-orderref" dir="ltr">#{o.ref}</span>
                          <span className="les-orderstatus">{lesStatusText(t, o.status)} · {money(o.total_cents, o.currency)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </>
        )}
      </section>
      <LesFooter />
    </div>
  );
}
