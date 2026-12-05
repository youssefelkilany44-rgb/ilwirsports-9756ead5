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
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Printer } from "lucide-react";
import QRCode from "qrcode";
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
  const [format, setFormat] = useState<"a4" | "thermal">("a4");
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const fetchDetail = useServerFn(getOrderDetailAdmin);
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-order-detail", id],
    queryFn: () => fetchDetail({ data: { order_id: id } }),
  });

  const order = (data as any)?.order;
  const orderNotes = (data as any)?.notes;

  useEffect(() => {
    if (qrCanvasRef.current && order?.id) {
      void QRCode.toCanvas(qrCanvasRef.current, order.id, {
        width: format === "thermal" ? 84 : 110,
        margin: 1,
        color: {
          dark: "#000000",
          light: "#ffffff",
        },
      });
    }
  }, [order?.id, format]);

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
  if (!order) return <p className="p-10 text-sm text-red-600">Order not found</p>;

  const slip = buildPackingSlip(order.order_items ?? []);
  const address = addressLines(order);
  const shipment = summariseShipment(order);
  const mode = orderPaymentMode(order);
  const badge = paymentModeBadge(mode);
  const noteText =
    order.customer_note ||
    order.notes ||
    (orderNotes && orderNotes.length > 0 ? orderNotes[0].body : null);

  const isThermal = format === "thermal";
  // No SKU on any packed line: hide the column rather than print a column of dashes.
  const showSkuColumn = slip.physical.some((it: any) => Boolean(it.sku || it.variant_sku));

  return (
    <div className={`min-h-screen bg-white text-neutral-900 ${isThermal ? "font-mono" : ""}`}>
      {/* Dynamic @page CSS for print */}
      <style>{`
        @media print {
          @page {
            size: ${isThermal ? "80mm auto" : "A4 portrait"};
            margin: ${isThermal ? "4mm" : "15mm"};
          }
          body {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>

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
        <div className="flex items-center gap-3">
          <div className="flex items-center rounded-lg border border-neutral-300 p-0.5 text-xs">
            <button
              onClick={() => setFormat("a4")}
              className={`rounded px-3 py-1 font-semibold transition ${
                !isThermal ? "bg-neutral-900 text-white" : "text-neutral-600 hover:text-neutral-900"
              }`}
            >
              A4 Standard
            </button>
            <button
              onClick={() => setFormat("thermal")}
              className={`rounded px-3 py-1 font-semibold transition ${
                isThermal ? "bg-neutral-900 text-white" : "text-neutral-600 hover:text-neutral-900"
              }`}
            >
              80mm Thermal
            </button>
          </div>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-4 py-2 text-xs font-semibold uppercase tracking-widest text-white hover:bg-neutral-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Print
          </button>
        </div>
      </div>

      <div
        className={`mx-auto ${
          isThermal ? "max-w-[76mm] px-2 py-4 text-xs" : "max-w-[720px] px-8 py-10 text-sm"
        }`}
      >
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3 border-b-2 border-neutral-900 pb-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/apple-touch-icon.png"
              alt="ILWIR"
              className={`${isThermal ? "h-7 w-7" : "h-10 w-10"} rounded object-contain border border-neutral-300`}
            />
            <div>
              <p
                className={`whitespace-nowrap font-display font-bold tracking-tight ${isThermal ? "text-base" : "text-xl"}`}
              >
                ILWIR SPORTS
              </p>
              <p
                className={`uppercase text-neutral-500 ${isThermal ? "text-[9px] tracking-wider" : "text-[11px] tracking-[0.3em]"}`}
              >
                Packing slip
              </p>
            </div>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-3 text-right">
            <div>
              <p className={`whitespace-nowrap font-mono font-bold ${isThermal ? "text-sm" : "text-lg"}`}>
                {orderReference(order.id)}
              </p>
              <p className={`text-neutral-500 ${isThermal ? "text-[10px]" : "text-[11px]"}`}>
                {new Date(order.created_at).toLocaleDateString("en-MY", {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                })}
              </p>
            </div>
            {/* Order QR Code */}
            <canvas
              ref={qrCanvasRef}
              className="rounded border border-neutral-300 shrink-0"
              aria-label={`Order QR Code for ${order.id}`}
            />
          </div>
        </header>

        {/* A test order must never be mistaken for a real one on paper — the
            banner survives printing because it is ink, not a screen colour. */}
        {badge.prominent && (
          <p className="mt-4 border-2 border-neutral-900 px-4 py-2 text-center text-xs font-bold uppercase tracking-[0.3em]">
            {badge.label} — not a real customer order
          </p>
        )}

        <section className={`mt-6 grid gap-4 ${isThermal ? "grid-cols-1" : "sm:grid-cols-2"}`}>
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
          <table className="mt-6 w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-neutral-900 text-left">
                {showSkuColumn && (
                  <th className="pb-2 text-[10px] font-bold uppercase tracking-[0.2em]">SKU</th>
                )}
                <th className="pb-2 text-[10px] font-bold uppercase tracking-[0.2em]">Item</th>
                <th className="pb-2 text-right text-[10px] font-bold uppercase tracking-[0.2em]">
                  Qty
                </th>
              </tr>
            </thead>
            <tbody>
              {slip.physical.map((it: any, i) => (
                <tr key={it.id ?? i} className="border-b border-neutral-200">
                  {showSkuColumn && (
                    <td className="py-2 font-mono text-[11px] text-neutral-600 align-top pr-2">
                      {it.sku || it.variant_sku || "—"}
                    </td>
                  )}
                  <td className="py-2 align-top">
                    <p className="font-medium">{it.product_title}</p>
                    {it.variant_label && (
                      <p className="text-[11px] text-neutral-500">{it.variant_label}</p>
                    )}
                    {it.customer_input_snapshot?.display?.map((part: any) => (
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
                  <td className="py-2 text-right font-mono text-base font-bold align-top">
                    {it.quantity}
                  </td>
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

        {/* Notes / Special Instructions */}
        {noteText && (
          <section className="mt-6 border border-neutral-200 bg-neutral-50 p-3 rounded text-xs">
            <p className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
              Notes & Delivery Instructions
            </p>
            <p className="mt-1 whitespace-pre-wrap text-neutral-800">{noteText}</p>
          </section>
        )}

        <section className={`mt-8 ml-auto w-full ${isThermal ? "max-w-full" : "max-w-[280px]"} space-y-1 text-sm`}>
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

        {/* Signature Lines */}
        <section className={`mt-8 pt-4 border-t border-neutral-300 grid ${isThermal ? "grid-cols-1 gap-4" : "grid-cols-2 gap-8"} text-xs`}>
          <div>
            <p className="font-semibold text-neutral-700">Packer Signature:</p>
            <div className="mt-8 border-b border-neutral-400 border-dashed" />
            <p className="mt-1 text-[10px] text-neutral-500">Sign & Date</p>
          </div>
          <div>
            <p className="font-semibold text-neutral-700">Customer Received:</p>
            <div className="mt-8 border-b border-neutral-400 border-dashed" />
            <p className="mt-1 text-[10px] text-neutral-500">Sign & Date</p>
          </div>
        </section>

        <footer className="mt-10 border-t border-neutral-200 pt-4 text-center text-[10px] uppercase tracking-[0.3em] text-neutral-400">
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
