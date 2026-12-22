// PowerUpRail — premium storefront listing for digital XP Boost Power-Ups.
// Single source of truth; renders in live + preview via <Storefront>. Power-Ups
// are products with product_kind="power_up" (metadata.power_up.{multiplier,
// duration_hours}). Buying one fires the paid-order trigger that grants an
// ADDITIVE xp_boost — nothing here touches the core XP engine.
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Zap, Plus, Loader2, Check } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { MemberPrice } from "@/components/membership/MemberPrice";
import { getMyActiveBoost } from "@/lib/store-boosts.functions";
import { STORE_ACTIVE_BOOST_KEY_PREFIX } from "./BoostBanner";
import { useAddToCartFlow } from "./useAddToCartFlow";
import { isVariantPurchasable } from "@/lib/store-availability";
import type { StorefrontProduct, StorefrontSource, StorefrontMode } from "./types";

function durationLabel(hours: number | null | undefined): string {
  if (!hours || hours <= 0) return "";
  if (hours < 24) return `${hours} HOUR${hours === 1 ? "" : "S"}`;
  const days = Math.round((hours / 24) * 10) / 10;
  return `${days % 1 === 0 ? days : days.toFixed(1)} DAY${days === 1 ? "" : "S"}`;
}

function fmtRemaining(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function PowerUpRail({
  products,
  source,
  mode,
}: {
  products: StorefrontProduct[];
  source: StorefrontSource;
  mode: StorefrontMode;
}) {
  const { t } = useI18n();
  const { user } = useAuth();

  // Live active-boost strip (real data; only for signed-in shoppers on live).
  const boostFn = useServerFn(getMyActiveBoost);
  const { data: activeBoost } = useQuery({
    queryKey: [...STORE_ACTIVE_BOOST_KEY_PREFIX, source],
    queryFn: () => boostFn().catch(() => null),
    retry: false,
    enabled: source === "live" && !!user,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  if (!products || products.length === 0) return null;

  return (
    <section className="mx-5 mt-10">
      {/* header */}
      <div className="flex items-end justify-between">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.28em] text-amber-300/90">
            <Zap className="h-3 w-3" /> POWER-UPS
          </p>
          <h2 className="mt-1 font-display text-xl font-bold text-pearl">Boost Your XP</h2>
        </div>
        <p className="pb-1 text-[10px] uppercase tracking-[0.22em] text-mist">Additive · Digital</p>
      </div>

      {/* active boost strip */}
      {activeBoost && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-gradient-to-r from-amber-500/15 via-amber-500/5 to-transparent px-4 py-2.5">
          <span className="inline-flex items-center gap-2 text-sm font-semibold text-amber-100">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400/70 motion-reduce:hidden" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-400" />
            </span>
            {activeBoost.multiplier}× XP active
          </span>
          <span className="font-mono text-xs text-amber-200/80">
            {t("store.boost.timeLeft", { time: fmtRemaining(activeBoost.msRemaining) })}
          </span>
        </div>
      )}

      {/* cards */}
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {products.map((p) => (
          <PowerUpCard key={p.id} p={p} source={source} mode={mode} />
        ))}
      </div>
    </section>
  );
}

function PowerUpCard({
  p,
  source,
  mode,
}: {
  p: StorefrontProduct;
  source: StorefrontSource;
  mode: StorefrontMode;
}) {
  const { t } = useI18n();
  const { user, authConfirmed } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [added, setAdded] = useState(false);
  const { addVariant, isPending } = useAddToCartFlow({ source, mode, user, navigate, qc });

  const meta = (p.metadata ?? {}) as Record<string, any>;
  const pu = (meta.power_up ?? {}) as { multiplier?: number; duration_hours?: number };
  const multiplier = pu.multiplier ?? null;
  const duration = durationLabel(pu.duration_hours);
  const benefits: string[] = Array.isArray(meta.benefits) ? meta.benefits.slice(0, 3) : [];
  const variants = p.product_variants ?? [];
  // Sellable units, not on-hand `stock` — see src/lib/store-availability.ts.
  const buyable = variants.filter((v) => isVariantPurchasable(v, { preorder: p.preorder }));
  const soldOut = buyable.length === 0;

  useEffect(() => {
    if (!added) return;
    const to = window.setTimeout(() => setAdded(false), 1600);
    return () => window.clearTimeout(to);
  }, [added]);

  // XP boosts are account-bound (XP is granted to a user) and the guest
  // checkout can't resolve a non-Home-Kit slug (launch lock) — so a guest must
  // sign in first rather than being sent to guest checkout.
  //
  // A missing user is NOT a guest until the auth client has actually answered:
  // `loading` cannot carry this, because the 1200 ms watchdog turns "unknown"
  // into "not loading". On 22 Dec 2026 a signed-in customer saw these cards say
  // "Sign in to activate" for more than ten seconds for exactly that reason.
  // `authConfirmed` is the only signal that separates the two states.
  const authUnknown = !user && !authConfirmed;
  const isGuest = source === "live" && mode === "real" && !user && authConfirmed;

  const buy = async (rect?: DOMRect | null) => {
    if (soldOut) return;
    if (isGuest) {
      navigate({ to: "/login", search: { redirect: "/store" } as never });
      return;
    }
    await addVariant({
      variantId: buyable[0].id,
      slug: p.slug,
      fromRect: rect,
      imageUrl: (p.product_images ?? [])[0]?.url ?? null,
      placement: "power_up_rail",
      productId: p.id,
    });
    setAdded(true);
  };

  return (
    <div className="group relative overflow-hidden rounded-2xl border border-amber-400/25 bg-gradient-to-b from-gold/[0.08] via-card to-card p-4 shadow-[0_18px_45px_-30px_rgba(245,165,36,0.8)] transition hover:border-amber-400/50 hover:-translate-y-0.5">
      {/* glow accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-amber-400/20 blur-2xl transition group-hover:bg-amber-400/30"
      />
      <div className="relative flex items-start justify-between">
        <div className="flex items-baseline gap-1">
          <span className="font-display text-4xl font-black leading-none text-amber-200 drop-shadow-[0_0_18px_rgba(245,165,36,0.45)]">
            {multiplier ? `${multiplier}×` : "XP"}
          </span>
          <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300/70">
            XP
          </span>
        </div>
        {duration && (
          <span className="rounded-full border border-amber-400/40 bg-amber-500/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.18em] text-amber-200">
            {duration}
          </span>
        )}
      </div>

      <p className="relative mt-3 font-display text-sm font-bold text-pearl">{p.title}</p>

      {benefits.length > 0 && (
        <ul className="relative mt-2 space-y-1">
          {benefits.map((b, i) => (
            <li key={i} className="flex items-center gap-1.5 text-[11px] text-mist">
              <Check className="h-3 w-3 shrink-0 text-emerald-glow" />
              <span className="truncate">{b}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="relative mt-3 flex items-center justify-between gap-2">
        <MemberPrice priceCents={p.price_cents} currency={p.currency} compact />
        {soldOut ? (
          <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-mist">
            {t("store.quickAdd.soldOut")}
          </span>
        ) : (
          <button
            ref={btnRef}
            type="button"
            disabled={isPending || authUnknown}
            // PHD5-006 — no aria-label: the visible text (Boost / Sign in to
            // activate / Added) is the accessible name (WCAG 2.5.3).
            aria-busy={isPending || authUnknown}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              void buy(e.currentTarget.getBoundingClientRect());
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-300 to-amber-500 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.16em] text-onyx shadow-[0_0_18px_rgba(245,165,36,0.35)] transition hover:scale-[1.03] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : added ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Plus className="h-3.5 w-3.5 stroke-[2.5]" />
            )}
            {added ? "Added" : authUnknown ? "" : isGuest ? "Sign in to activate" : "Boost"}
          </button>
        )}
      </div>
    </div>
  );
}
