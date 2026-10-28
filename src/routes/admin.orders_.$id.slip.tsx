/**
 * Printable packing slip / receipt for one order.
 *
 * Its own route rather than a modal so Ctrl-P prints the slip and nothing else —
 * no admin chrome, no nav, no dark theme burning a cartridge. The page is white
 * and black on purpose: this ends up on paper, in a box.
 *
 * Route id uses `admin.orders_` so it does NOT nest under `admin.orders.$id`.
 * Flat routing would otherwise make that leaf a parent, and without an <Outlet/>
 * the child renders the parent's body — the same trap that served the blog index
 * under sixteen article URLs.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { getOrderDetailAdmin } from "@/lib/admin.functions";
import { addressLines, buildPackingSlip, orderReference } from "@/lib/packing-slip";
import { orderPaymentMode, paymentModeBadge } from "@/lib/payment-mode";
import { summariseShipment } from "@/lib/shipping-carriers";

export const Route = createFileRoute("/admin/orders_/$id/slip")({
  head: () => ({ meta: [{ title: "Packing slip — ILWIR" }] }),
  component: PackingSlipPage,
});

function money(cents: number, currency = "MYR") {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency }).format(
    (cents ?? 0) / 100,
  );
}

function PackingSlipPage() {
  const { id } = Route.useParams() as { id: string };
  const fetchDetail = useServerFn(getOrderDetailAdmin);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-order-detail", id],
    queryFn: () => fetchDetail({ data: { order_id: id } }),
  });

  if (isLoading) return <p className="p-10 text-sm text-neutral-500">Loading…</p>;
  if (error) {
    return (
      <div className="p-10 text-sm text-red-600" role="alert">
        <p className="mb-3">Couldn't load this order's packing slip.</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="min-h-11 rounded border border-red-300 px-4 font-semibold hover:bg-red-50"
        >
          Retry
        </button>
      </div>
    );
  }
  const order = (data as any)?.order;
  if (!order) return <p className="p-10 text-sm text-red-600">Order not found</p>;

  const slip = buildPackingSlip(order.order_items ?? []);
  const address = addressLines(order);
  const shipment = summariseShipment(order);
  const mode = orderPaymentMode(order);
  const badge = paymentModeBadge(mode);

  return (
    <div className="min-h-screen bg-white text-neutral-900">
      {/* Screen-only controls. `print:hidden` keeps them off the paper. */}
      <div className="flex items-center justify-between border-b border-neutral-200 px-6 py-3 print:hidden">
        <Link
          to="/admin/orders/$id"
          params={{ id }}
          className="inline-flex items-center gap-1 text-xs text-neutral-600 hover:text-neutral-900"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to order
        </Link>
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-4 py-2 text-xs font-semibold uppercase tracking-widest text-white"
        >
          <Printer className="h-3.5 w-3.5" />
          Print
        </button>
      </div>

      <div className="mx-auto max-w-[720px] px-8 py-10">
        <header className="flex items-start justify-between border-b-2 border-neutral-900 pb-4">
          <div>
            <p className="font-display text-xl font-bold tracking-tight">ILWIR SPORTS</p>
            <p className="mt-0.5 text-[11px] uppercase tracking-[0.3em] text-neutral-500">
              Packing slip
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-lg font-bold">{orderReference(order.id)}</p>
            <p className="text-[11px] text-neutral-500">
              {new Date(order.created_at).toLocaleDateString("en-MY", {
                year: "numeric",
                month: "short",
                day: "numeric",
              })}
            </p>
          </div>
        </header>

        {/* A test order must never be mistaken for a real one on paper — the
            banner survives printing because it is ink, not a screen colour. */}
        {badge.prominent && (
          <p className="mt-4 border-2 border-neutral-900 px-4 py-2 text-center text-xs font-bold uppercase tracking-[0.3em]">
            {badge.label} — not a real customer order
          </p>
        )}

        <section className="mt-6 grid gap-6 sm:grid-cols-2">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-neutral-500">
              Ship to
            </p>
            {address.length ? (
              <address className="mt-2 space-y-0.5 not-italic text-sm leading-relaxed">
                {address.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </address>
            ) : (
              <p className="mt-2 text-sm text-neutral-500">
                No delivery address — nothing on this order ships.
              </p>
            )}
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-neutral-500">
              Shipment
            </p>
            <p className="mt-2 text-sm">
              {shipment.hasShipment ? shipment.label : "Not dispatched yet"}
            </p>
            <p className="mt-1 text-[11px] text-neutral-500">
              Units to pack: <span className="font-mono font-bold">{slip.unitsToPack}</span>
            </p>
          </div>
        </section>

        {slip.shipsNothing ? (
          <p className="mt-8 border border-neutral-300 bg-neutral-50 px-4 py-6 text-center text-sm">
            Everything on this order is digital. <strong>Do not pack anything.</strong> It
            activates in the customer&apos;s account.
          </p>
        ) : (
          <table className="mt-8 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-neutral-900 text-left">
                <th className="pb-2 text-[10px] font-bold uppercase tracking-[0.2em]">Item</th>
                <th className="pb-2 text-right text-[10px] font-bold uppercase tracking-[0.2em]">
                  Qty
                </th>
              </tr>
            </thead>
            <tbody>
              {slip.physical.map((it, i) => (
                <tr key={it.id ?? i} className="border-b border-neutral-200">
                  <td className="py-3">
                    <p className="font-medium">{it.product_title}</p>
                    {it.variant_label && (
                      <p className="text-[11px] text-neutral-500">{it.variant_label}</p>
                    )}
                    {it.customer_input_snapshot?.display?.map((part) => (
                      <p key={part.id} className="break-words text-[11px] font-semibold">
                        {part.label}: {part.value}
                      </p>
                    ))}
                    {it.customer_input_snapshot && (
                      <p className="text-[10px] text-neutral-600">
                        Printing: {it.printing_started_at ? "Started" : it.manufacturing_tracked ?
                          "Not confirmed started" : "History unknown - verify"}
                      </p>
                    )}
                  </td>
                  <td className="py-3 text-right font-mono text-base font-bold">{it.quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {/* Digital lines are shown, never silently dropped: a packer counting 1
            item against a 3-line order would otherwise think it was short. */}
        {slip.digital.length > 0 && (
          <section className="mt-6 border border-dashed border-neutral-300 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-neutral-500">
              Also on this order — activates in-app, do not pack
            </p>
            <ul className="mt-2 space-y-1 text-sm text-neutral-600">
              {slip.digital.map((it, i) => (
                <li key={it.id ?? i}>
                  {it.quantity}× {it.product_title}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-8 ml-auto w-full max-w-[280px] space-y-1 text-sm">
          <Row label="Subtotal" value={money(order.subtotal_cents, order.currency)} />
          <Row label="Shipping" value={money(order.shipping_cents, order.currency)} />
          {(order.member_discount_cents ?? 0) > 0 && (
            <Row
              label={`Member discount (${order.member_discount_pct}%)`}
              value={`−${money(order.member_discount_cents, order.currency)}`}
            />
          )}
          {(order.reward_amount_cents ?? 0) > 0 && (
            <Row
              label="Reward"
              value={`−${money(order.reward_amount_cents, order.currency)}`}
            />
          )}
          <div className="flex justify-between border-t-2 border-neutral-900 pt-2 text-base font-bold">
            <span>Total</span>
            <span className="font-mono">{money(order.total_cents, order.currency)}</span>
          </div>
        </section>

        <footer className="mt-12 border-t border-neutral-200 pt-4 text-center text-[10px] uppercase tracking-[0.3em] text-neutral-400">
          Iman · Leadership · Workrate · Ikhlas · Respect
        </footer>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-neutral-600">
      <span>{label}</span>
      <span className="font-mono">{value}</span>
    </div>
  );
}
