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
import { useMemo, useState } from "react";
import { z } from "zod";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Lock, ShieldCheck } from "lucide-react";
import { BackButton } from "@/components/navigation/BackButton";
import { getProduct } from "@/lib/store.functions";
import { createGuestOrder, startHitpayGuestCheckout } from "@/lib/guest-checkout.functions";
import { HitPayEmbed } from "@/components/payments/HitPayEmbed";
import { toast } from "sonner";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/checkout/guest")({
  head: () => ({ meta: [{ title: "Secure checkout — ILWIR" }] }),
  validateSearch: (s) =>
    z
      .object({
        variant: z.string().uuid().optional(),
        qty: z.coerce.number().int().min(1).max(20).optional(),
        slug: z.string().optional(),
      })
      .parse(s),
  component: GuestCheckoutPage,
});

const CART_KEY = "ilwir_guest_cart";
type CartLine = { variant_id: string; quantity: number; title?: string; variant_label?: string };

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
  } catch {}
}

function GuestCheckoutPage() {
  const { variant, qty, slug } = Route.useSearch();
  const nav = useNavigate();
  const [email, setEmail] = useState("");
  const [shippingName, setShippingName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [postcode, setPostcode] = useState("");
  const [country, setCountry] = useState("Malaysia");
  const [cart, setCart] = useState<CartLine[]>(() => {
    if (variant) return [{ variant_id: variant, quantity: Math.max(1, qty ?? 1) }];
    return readLocalCart();
  });
  const [pay, setPay] = useState<{
    url: string;
    id: string;
    mode: "sandbox" | "live";
    order_id: string;
    guest_token: string;
  } | null>(null);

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
      })),
    [cart],
  );

  const updateQty = (variant_id: string, delta: number) => {
    setCart((prev) => {
      const next = prev
        .map((l) =>
          l.variant_id === variant_id ? { ...l, quantity: Math.max(0, l.quantity + delta) } : l,
        )
        .filter((l) => l.quantity > 0);
      if (!variant) writeLocalCart(next);
      return next;
    });
  };

  const create = useServerFn(createGuestOrder);
  const start = useServerFn(startHitpayGuestCheckout);

  const submit = useMutation({
    mutationFn: async () => {
      if (items.length === 0) throw new Error("Nothing to check out.");
      const order = await create({
        data: {
          email,
          shipping_name: shippingName,
          shipping_phone: phone,
          shipping_address: address,
          shipping_city: city,
          shipping_postcode: postcode,
          shipping_country: country,
          notes: null,
          items,
        },
      });
      const payReq = await start({
        data: { order_id: order.id, guest_token: order.guest_token },
      });
      return { ...payReq, guest_token: order.guest_token };
    },
    onSuccess: (res) => setPay(res),
    onError: (e: any) => toast.error(e?.message ?? "Could not start checkout"),
  });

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

  const productTitle = (productQ.data as any)?.product?.title ?? "ILWIR item";
  const isMulti = cart.length > 1;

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

      {isMulti && (
        <ul className="mt-4 divide-y divide-white/5 rounded-2xl border border-white/10 bg-black/30">
          {cart.map((l) => (
            <li
              key={l.variant_id}
              className="flex items-center justify-between gap-3 px-4 py-3 text-sm text-pearl/90"
            >
              <div className="min-w-0 flex-1 truncate">
                {l.title ?? "Item"}
                {l.variant_label ? ` · ${l.variant_label}` : ""}
                <span className="ml-2 text-[11px] text-pearl/40">{l.variant_id.slice(0, 8)}</span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => updateQty(l.variant_id, -1)}
                  aria-label={`Decrease ${l.title ?? "item"} quantity`}
                  className="h-7 w-7 rounded-full border border-white/10 text-pearl/70 hover:bg-white/5"
                >
                  −
                </button>
                <span className="w-8 text-center font-mono">{l.quantity}</span>
                <button
                  type="button"
                  onClick={() => updateQty(l.variant_id, +1)}
                  aria-label={`Increase ${l.title ?? "item"} quantity`}
                  className="h-7 w-7 rounded-full border border-white/10 text-pearl/70 hover:bg-white/5"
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
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" /> HitPay · DuitNow
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
          <DiamondIcon className="h-3.5 w-3.5 text-amber-300" /> Barakah portion funds free sessions
        </div>
      </div>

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
            onClose={() => setPay(null)}
            onError={(e) => toast.error(String((e as any)?.message ?? "Payment failed"))}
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
          <Field label="Email" value={email} onChange={setEmail} type="email" required />
          <Field label="Full name" value={shippingName} onChange={setShippingName} required />
          <Field label="Phone" value={phone} onChange={setPhone} required />
          <Field label="Address" value={address} onChange={setAddress} required />
          <div className="grid grid-cols-2 gap-3">
            <Field label="City" value={city} onChange={setCity} required />
            <Field label="Postcode" value={postcode} onChange={setPostcode} required />
          </div>
          <Field label="Country" value={country} onChange={setCountry} required />

          <button
            type="submit"
            disabled={submit.isPending}
            className="mt-4 w-full rounded-full bg-amber-400 px-6 py-3 text-sm font-semibold text-onyx shadow-[0_0_32px_rgba(212,175,55,0.35)] transition hover:bg-amber-300 disabled:opacity-50"
          >
            {submit.isPending ? "Preparing checkout…" : "Continue to secure payment"}
          </button>
          <p className="pt-2 text-center text-[11px] text-pearl/50">
            By continuing you agree to receive your receipt by email.
          </p>
        </form>
      )}
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-pearl/60">{label}</span>
      <input
        type={type}
        value={value}
        required={required}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-white/10 bg-black/40 px-4 py-2.5 text-sm text-pearl outline-none focus:border-amber-400/40"
      />
    </label>
  );
}
