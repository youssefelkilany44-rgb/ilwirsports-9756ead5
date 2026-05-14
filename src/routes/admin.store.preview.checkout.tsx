import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  getPreviewCart,
  createPreviewCheckout,
  simulatePreviewPayment,
} from "@/lib/store-preview.functions";
import { CreditCard, QrCode, Loader2, CheckCircle2, XCircle } from "lucide-react";

export const Route = createFileRoute("/admin/store/preview/checkout")({ component: CheckoutPage });

const inputCls =
  "w-full rounded-xl border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-500/50";

function CheckoutPage() {
  const fetchCart = useServerFn(getPreviewCart);
  const checkout = useServerFn(createPreviewCheckout);
  const simulate = useServerFn(simulatePreviewPayment);
  const qc = useQueryClient();
  const navigate = useNavigate();

  const { data: cart } = useQuery({ queryKey: ["preview-cart"], queryFn: () => fetchCart() });

  const [form, setForm] = useState({
    shipping_name: "",
    shipping_phone: "",
    shipping_address: "",
    shipping_city: "",
    shipping_postcode: "",
    shipping_country: "MY",
    notes: "",
    payment_method: "hitpay_card" as "hitpay_card" | "hitpay_duitnow" | "manual",
  });

  const [terminal, setTerminal] = useState<{ orderId: string; total: number } | null>(null);
  const [terminalState, setTerminalState] = useState<"idle" | "processing" | "success" | "failed">(
    "idle",
  );

  const create = useMutation({
    mutationFn: () => checkout({ data: form }),
    onSuccess: (res: any) => {
      setTerminal({ orderId: res.order_id, total: res.total_cents });
      qc.invalidateQueries({ queryKey: ["preview-cart"] });
    },
  });

  const pay = useMutation({
    mutationFn: (outcome: "success" | "failure") =>
      simulate({ data: { order_id: terminal!.orderId, outcome } }),
    onMutate: () => setTerminalState("processing"),
    onSuccess: (res: any) => {
      setTimeout(() => {
        if (res.status === "paid") {
          setTerminalState("success");
          setTimeout(
            () => navigate({ to: "/admin/store/preview/order/$id" as any, params: { id: terminal!.orderId } as any }),
            900,
          );
        } else {
          setTerminalState("failed");
        }
      }, 1400);
    },
  });

  const subtotal = cart?.subtotal_cents ?? 0;
  const shipping = subtotal === 0 ? 0 : subtotal >= 25000 ? 0 : 1500;
  const total = subtotal + shipping;
  const valid =
    form.shipping_name &&
    form.shipping_phone &&
    form.shipping_address &&
    form.shipping_city &&
    form.shipping_postcode;

  return (
    <div className="px-4 pb-16 pt-6 md:px-10">
      <h1 className="font-display text-3xl font-black text-emerald-50">Checkout</h1>

      <div className="mt-8 grid gap-8 md:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <section className="rounded-2xl border border-emerald-900/40 bg-black/40 p-5">
            <h2 className="text-[11px] uppercase tracking-widest text-emerald-200/50">
              Shipping details
            </h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label="Full name">
                <input
                  value={form.shipping_name}
                  onChange={(e) => setForm({ ...form, shipping_name: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="Phone">
                <input
                  value={form.shipping_phone}
                  onChange={(e) => setForm({ ...form, shipping_phone: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="Address" full>
                <input
                  value={form.shipping_address}
                  onChange={(e) => setForm({ ...form, shipping_address: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="City">
                <input
                  value={form.shipping_city}
                  onChange={(e) => setForm({ ...form, shipping_city: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="Postcode">
                <input
                  value={form.shipping_postcode}
                  onChange={(e) => setForm({ ...form, shipping_postcode: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="Country">
                <input
                  value={form.shipping_country}
                  onChange={(e) => setForm({ ...form, shipping_country: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="Notes (optional)" full>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className={inputCls}
                />
              </Field>
            </div>
          </section>

          <section className="rounded-2xl border border-emerald-900/40 bg-black/40 p-5">
            <h2 className="text-[11px] uppercase tracking-widest text-emerald-200/50">
              Payment method
            </h2>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              {[
                { id: "hitpay_card", label: "HitPay Card", icon: CreditCard },
                { id: "hitpay_duitnow", label: "DuitNow QR", icon: QrCode },
                { id: "manual", label: "Manual", icon: CreditCard },
              ].map((m: any) => {
                const active = form.payment_method === m.id;
                return (
                  <button
                    key={m.id}
                    onClick={() => setForm({ ...form, payment_method: m.id })}
                    className={`flex items-center gap-2 rounded-xl border p-3 text-left text-sm transition ${
                      active
                        ? "border-emerald-400 bg-emerald-500/15 text-emerald-50"
                        : "border-emerald-900/40 text-emerald-200/70 hover:border-emerald-500/40"
                    }`}
                  >
                    <m.icon className="h-4 w-4" />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <aside className="h-fit rounded-2xl border border-emerald-900/40 bg-black/40 p-5">
          <h2 className="font-display text-sm uppercase tracking-widest text-emerald-200/60">
            Summary
          </h2>
          <div className="mt-3 space-y-1.5 text-sm">
            {(cart?.items ?? []).map((it: any) => (
              <div key={it.id} className="flex justify-between text-xs">
                <span className="truncate text-emerald-200/70">
                  {it.product.title} × {it.quantity}
                </span>
                <span className="text-emerald-100">MYR {(it.line_cents / 100).toFixed(2)}</span>
              </div>
            ))}
            <div className="my-3 h-px bg-emerald-900/40" />
            <Row label="Subtotal" value={`MYR ${(subtotal / 100).toFixed(2)}`} />
            <Row
              label="Shipping"
              value={shipping === 0 ? "Free" : `MYR ${(shipping / 100).toFixed(2)}`}
            />
            <Row label="Total" value={`MYR ${(total / 100).toFixed(2)}`} bold />
          </div>
          <button
            onClick={() => create.mutate()}
            disabled={!valid || create.isPending || (cart?.items ?? []).length === 0}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-emerald-500 px-5 py-3 text-sm font-semibold text-emerald-950 shadow-[0_0_28px_rgba(52,211,153,0.4)] hover:bg-emerald-400 disabled:opacity-50"
          >
            {create.isPending ? "Preparing…" : "Continue to terminal"}
          </button>
          {create.error && (
            <p className="mt-2 text-xs text-rose-400">{(create.error as any).message}</p>
          )}
          <p className="mt-3 text-[11px] text-amber-200/70">
            Simulated HitPay terminal · no real charges.
          </p>
        </aside>
      </div>

      {terminal && (
        <HitPayTerminal
          total={terminal.total}
          method={form.payment_method}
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
  method,
  state,
  onApprove,
  onDecline,
  onClose,
}: {
  total: number;
  method: string;
  state: "idle" | "processing" | "success" | "failed";
  onApprove: () => void;
  onDecline: () => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
      <div className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-emerald-900/50 bg-gradient-to-b from-[#02080a] to-[#04130f] p-6 shadow-[0_0_60px_rgba(52,211,153,0.2)]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-500/20 ring-1 ring-emerald-400/30">
              <CreditCard className="h-4 w-4 text-emerald-200" />
            </div>
            <div>
              <p className="font-display text-xs font-bold text-emerald-100">HitPay Terminal</p>
              <p className="text-[10px] uppercase tracking-widest text-amber-200/70">Sandbox</p>
            </div>
          </div>
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] uppercase tracking-widest text-emerald-200 ring-1 ring-emerald-400/30">
            {method.replace("hitpay_", "")}
          </span>
        </div>

        <div className="mt-6 text-center">
          <p className="text-[11px] uppercase tracking-widest text-emerald-200/50">Amount due</p>
          <p className="mt-1 font-display text-4xl font-black text-emerald-50">
            MYR {(total / 100).toFixed(2)}
          </p>
        </div>

        <div className="mt-6 grid h-32 place-items-center rounded-2xl border border-emerald-900/40 bg-black/60">
          {state === "idle" && (
            <p className="text-xs text-emerald-200/60">Tap, insert, or scan to pay…</p>
          )}
          {state === "processing" && (
            <div className="flex items-center gap-2 text-emerald-200">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">Authorising…</span>
            </div>
          )}
          {state === "success" && (
            <div className="flex flex-col items-center gap-2 text-emerald-200">
              <CheckCircle2 className="h-10 w-10 text-emerald-300" />
              <span className="text-sm font-semibold">Approved</span>
            </div>
          )}
          {state === "failed" && (
            <div className="flex flex-col items-center gap-2 text-rose-200">
              <XCircle className="h-10 w-10 text-rose-300" />
              <span className="text-sm font-semibold">Declined</span>
            </div>
          )}
        </div>

        {state === "idle" && (
          <div className="mt-5 grid grid-cols-2 gap-2">
            <button
              onClick={onApprove}
              className="rounded-full bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-400"
            >
              Simulate success
            </button>
            <button
              onClick={onDecline}
              className="rounded-full border border-rose-400/30 bg-rose-500/15 px-4 py-2.5 text-sm font-semibold text-rose-100 hover:bg-rose-500/25"
            >
              Simulate failure
            </button>
          </div>
        )}
        {state === "failed" && (
          <button
            onClick={onClose}
            className="mt-4 w-full rounded-full border border-emerald-900/40 px-4 py-2 text-sm text-emerald-100 hover:bg-emerald-500/10"
          >
            Try a different payment
          </button>
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  children,
  full,
}: {
  label: string;
  children: React.ReactNode;
  full?: boolean;
}) {
  return (
    <label className={`block ${full ? "sm:col-span-2" : ""}`}>
      <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">
        {label}
      </span>
      {children}
    </label>
  );
}

function Row({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className={bold ? "font-display text-emerald-100" : "text-emerald-200/60"}>{label}</span>
      <span className={bold ? "font-display text-emerald-50" : "text-emerald-100"}>{value}</span>
    </div>
  );
}
