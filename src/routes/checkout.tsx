import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { getCart } from "@/lib/cart.functions";
import {
  createOrderFromCart,
  startHitpayCheckout,
  submitDuitNowProof,
  getReceiptUploadUrl,
  getDuitnowQrPublicUrl,
  validateRewardCode,
} from "@/lib/orders.functions";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Download, Upload, CheckCircle2, QrCode } from "lucide-react";
import { openWhatsAppShare } from "@/lib/external-open";
import { useOnceAction } from "@/hooks/use-once-action";

export const Route = createFileRoute("/checkout")({
  head: () => ({ meta: [{ title: "Checkout — ILWIR" }] }),
  component: CheckoutPage,
});

const ShippingSchema = z.object({
  shipping_name: z.string().trim().min(2).max(120),
  shipping_phone: z.string().trim().min(6).max(30),
  shipping_address: z.string().trim().min(5).max(500),
  shipping_city: z.string().trim().min(2).max(120),
  shipping_postcode: z.string().trim().min(3).max(20),
  shipping_country: z.string().trim().min(2).max(80),
  notes: z.string().max(500).optional(),
});

function fmt(cents: number, c = "MYR") {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: c }).format(cents / 100);
}

function CheckoutPage() {
  const nav = useNavigate();
  const fetchCart = useServerFn(getCart);
  const createOrder = useServerFn(createOrderFromCart);
  const startHitpay = useServerFn(startHitpayCheckout);
  const submitProof = useServerFn(submitDuitNowProof);
  const getQr = useServerFn(getDuitnowQrPublicUrl);
  const getUploadUrl = useServerFn(getReceiptUploadUrl);
  const validateReward = useServerFn(validateRewardCode);

  const cart = useQuery({ queryKey: ["cart"], queryFn: () => fetchCart() });
  const qr = useQuery({ queryKey: ["duitnow-qr"], queryFn: () => getQr() });

  const [step, setStep] = useState<"ship" | "pay">("ship");
  const [order, setOrder] = useState<any>(null);
  const [method, setMethod] = useState<"hitpay" | "duitnow">("hitpay");
  const [form, setForm] = useState({
    shipping_name: "",
    shipping_phone: "",
    shipping_address: "",
    shipping_city: "",
    shipping_postcode: "",
    shipping_country: "Malaysia",
    notes: "",
  });
  const [rewardInput, setRewardInput] = useState("");
  const [appliedReward, setAppliedReward] = useState<{ code: string; percent: number; label: string } | null>(null);
  const [rewardError, setRewardError] = useState<string | null>(null);
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const applyRewardMut = useMutation({
    mutationFn: (code: string) => validateReward({ data: { code } }),
    onSuccess: (res: any) => {
      if (res.valid) {
        setAppliedReward({ code: res.code, percent: res.percent, label: res.label });
        setRewardError(null);
        toast.success(`${res.code} applied — ${res.percent}% off subtotal`);
      } else {
        setAppliedReward(null);
        setRewardError(res.message);
      }
    },
    onError: (e: any) => {
      setAppliedReward(null);
      setRewardError(e?.message ?? "Could not validate code");
    },
  });

  const orderMut = useMutation({
    mutationFn: (data: any) => createOrder({ data }),
    onSuccess: (o) => {
      setOrder(o);
      setStep("pay");
    },
    onError: (e: any) => toast.error(e.message ?? "Failed to create order"),
  });

  const submitShipping = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = ShippingSchema.safeParse(form);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Please complete the form");
      return;
    }
    orderMut.mutate({ ...parsed.data, reward_code: appliedReward?.code ?? null });
  };


  const startHitpayMut = useMutation({
    mutationFn: () => startHitpay({ data: { order_id: order.id } }),
    onSuccess: ({ url }) => {
      window.location.href = url;
    },
    onError: (e: any) => toast.error(e.message ?? "Could not start payment"),
  });

  const onReceiptFile = async (file: File) => {
    if (!order) return;
    const lower = file.name.toLowerCase();
    const looksImage =
      ((file.type === "image/png" ||
        file.type === "image/jpeg" ||
        file.type === "image/jpg" ||
        file.type === "image/heic" ||
        file.type === "image/heif") ||
        /\.(png|jpe?g|heic|heif)$/.test(lower));
    if (!looksImage) {
      toast.error("Screenshots only — PNG, JPG, or HEIC");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("Receipt must be under 10 MB");
      return;
    }
    setUploading(true);
    try {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const { signedUrl, path } = await getUploadUrl({ data: { order_id: order.id, ext } });
      const res = await fetch(signedUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!res.ok) throw new Error("Upload failed");
      setReceiptPath(path);
      toast.success("Receipt uploaded");
    } catch (e: any) {
      toast.error(e.message ?? "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const submitProofMut = useMutation({
    mutationFn: () =>
      submitProof({ data: { order_id: order.id, receipt_path: receiptPath! } }),
    onSuccess: (res: any) => {
      const wa = res?.whatsapp_number;
      if (wa) {
        const msg =
          `Salam, I just submitted a DuitNow payment for order ${order.id.slice(0, 8)} (${fmt(
            order.total_cents,
            order.currency,
          )}). Receipt uploaded in app.`;
        openWhatsAppShare(msg, { context: "duitnow_proof" });
      }
      nav({ to: "/checkout/success", search: { order_id: order.id } as any });
    },
    onError: (e: any) => toast.error(e.message ?? "Could not submit"),
  });

  // Tap-lock the high-traffic mutation buttons so a rapid double-tap
  // can never fire the same RPC twice before isPending lands.
  const onStartHitpay = useOnceAction(() => startHitpayMut.mutate(), 900);
  const onSubmitProof = useOnceAction(() => submitProofMut.mutate(), 900);

  if (!cart.data || cart.data.items.length === 0) {
    return (
      <div className="p-8 text-center">
        <p className="text-mist">Your cart is empty.</p>
        <Link to="/store" className="mt-3 inline-block text-emerald-400">Browse store</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl p-5 pb-[calc(var(--bottom-nav-h)+3rem)]">
      <h1 className="font-display text-3xl font-bold text-pearl">Checkout</h1>
      <div className="mt-2 flex items-center gap-2 text-[11px] uppercase tracking-[0.2em] text-mist">
        <span className={step === "ship" ? "text-emerald-400" : ""}>1 · Ship</span>
        <span>·</span>
        <span className={step === "pay" ? "text-emerald-400" : ""}>2 · Pay</span>
      </div>

      {step === "ship" && (
        <form onSubmit={submitShipping} className="mt-6 space-y-4">
          <Field id="shipping_name" label="Full name" value={form.shipping_name}
            onChange={(v) => setForm({ ...form, shipping_name: v })} />
          <Field id="shipping_phone" label="Phone" value={form.shipping_phone}
            onChange={(v) => setForm({ ...form, shipping_phone: v })} />
          <div>
            <Label htmlFor="addr">Address</Label>
            <Textarea id="addr" value={form.shipping_address}
              onChange={(e) => setForm({ ...form, shipping_address: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field id="city" label="City" value={form.shipping_city}
              onChange={(v) => setForm({ ...form, shipping_city: v })} />
            <Field id="post" label="Postcode" value={form.shipping_postcode}
              onChange={(v) => setForm({ ...form, shipping_postcode: v })} />
          </div>
          <Field id="country" label="Country" value={form.shipping_country}
            onChange={(v) => setForm({ ...form, shipping_country: v })} />
          <div>
            <Label htmlFor="notes">Notes (optional)</Label>
            <Textarea id="notes" value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>

          <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <div>
              <Label htmlFor="reward">Reward code</Label>
              <div className="mt-1 flex gap-2">
                <Input
                  id="reward"
                  value={rewardInput}
                  placeholder="e.g. ILWIR10"
                  onChange={(e) => { setRewardInput(e.target.value.toUpperCase()); setRewardError(null); }}
                  disabled={!!appliedReward}
                  className="font-mono uppercase"
                />
                {appliedReward ? (
                  <Button type="button" variant="outline" onClick={() => { setAppliedReward(null); setRewardInput(""); setRewardError(null); }}>
                    Remove
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!rewardInput.trim() || applyRewardMut.isPending}
                    onClick={() => applyRewardMut.mutate(rewardInput.trim())}
                  >
                    {applyRewardMut.isPending ? "…" : "Apply"}
                  </Button>
                )}
              </div>
              {appliedReward && (
                <p className="mt-2 text-[11px] text-emerald-400">
                  {appliedReward.code} active · {appliedReward.percent}% off subtotal
                </p>
              )}
              {rewardError && (
                <p className="mt-2 text-[11px] text-rose-400">{rewardError}</p>
              )}
              <p className="mt-1 text-[10px] uppercase tracking-[0.18em] text-mist">
                One reward per order · not combinable
              </p>
            </div>

            <div className="space-y-1">
              <Row label="Subtotal" value={fmt(cart.data.subtotal)} />
              {appliedReward && (
                <Row
                  label={`Reward ${appliedReward.code} (-${appliedReward.percent}%)`}
                  value={`- ${fmt(Math.round((cart.data.subtotal * appliedReward.percent) / 100))}`}
                />
              )}
              <Row label="Shipping" value={cart.data.shipping ? fmt(cart.data.shipping) : "Free"} />
              <div className="my-2 h-px bg-border" />
              <Row
                label="Total"
                value={fmt(
                  Math.max(0, cart.data.subtotal - (appliedReward ? Math.round((cart.data.subtotal * appliedReward.percent) / 100) : 0)) + cart.data.shipping,
                )}
                bold
              />
            </div>
          </div>


          <Button type="submit" className="w-full" disabled={orderMut.isPending}>
            {orderMut.isPending ? "Creating order…" : "Continue to payment"}
          </Button>
        </form>
      )}

      {step === "pay" && order && (
        <div className="mt-6 space-y-5">
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="text-xs uppercase tracking-[0.2em] text-mist">Order</p>
            <p className="font-mono text-sm text-pearl">{order.id.slice(0, 8)}</p>
            <p className="mt-1 text-2xl font-bold text-pearl">
              {fmt(order.total_cents, order.currency)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <PayOpt
              active={method === "hitpay"}
              title="Card / FPX / e-wallet"
              sub="Powered by HitPay"
              onClick={() => setMethod("hitpay")}
            />
            <PayOpt
              active={method === "duitnow"}
              title="DuitNow QR"
              sub="Manual transfer"
              onClick={() => setMethod("duitnow")}
            />
          </div>

          {method === "hitpay" && (
            <Button
              className="w-full"
              onClick={onStartHitpay}
              disabled={startHitpayMut.isPending}
            >
              {startHitpayMut.isPending ? "Redirecting…" : "Pay securely"}
            </Button>
          )}

          {method === "duitnow" && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald-500/30 bg-card p-5 text-center">
                <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400">
                  <QrCode className="h-4 w-4" />
                </div>
                <p className="mt-2 text-xs uppercase tracking-[0.2em] text-mist">
                  Scan & pay {fmt(order.total_cents, order.currency)}
                </p>
                <div className="mx-auto mt-3 max-w-[260px] overflow-hidden rounded-2xl bg-white p-3">
                  <img
                    src={qr.data?.url ?? "/duitnow-qr.png"}
                    alt="DuitNow QR"
                    className="block w-full"
                  />
                </div>
                <a
                  href={qr.data?.url ?? "/duitnow-qr.png"}
                  download="duitnow-qr.png"
                  className="mt-3 inline-flex items-center gap-2 text-xs uppercase tracking-[0.2em] text-emerald-400"
                >
                  <Download className="h-3 w-3" /> Download QR
                </a>
                <p className="mt-3 text-xs text-mist">
                  Use the reference <span className="font-mono text-pearl">{order.id.slice(0, 8)}</span> in your transfer note.
                </p>
              </div>

              <div>
                <Label className="mb-2 block">Upload receipt</Label>
                <label className="flex cursor-pointer items-center justify-between rounded-2xl border border-dashed border-border bg-card p-4">
                  <div className="flex items-center gap-3">
                    {receiptPath ? (
                      <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                    ) : (
                      <Upload className="h-5 w-5 text-mist" />
                    )}
                    <span className="text-sm text-pearl">
                      {uploading
                        ? "Uploading…"
                        : receiptPath
                          ? "Receipt attached — tap to replace"
                          : "Tap to choose a screenshot (PNG, JPG, HEIC · max 10 MB)"}
                    </span>
                  </div>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/heic,image/heif"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onReceiptFile(f);
                    }}
                  />
                </label>
              </div>

              <Button
                className="w-full"
                disabled={!receiptPath || submitProofMut.isPending}
                onClick={onSubmitProof}
              >
                {submitProofMut.isPending ? "Submitting…" : "Submit for review"}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Field({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function PayOpt({
  active,
  title,
  sub,
  onClick,
}: {
  active: boolean;
  title: string;
  sub: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-2xl border p-3 text-left transition ${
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
