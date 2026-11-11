import { Link } from "@tanstack/react-router";
import { ArrowUpRight, ShoppingBag } from "lucide-react";
import type { ReviewStoreHighlight } from "@/lib/review-store-products";

/** A deliberately quiet product rail. The review/story remains the focus. */
export function ReviewStoreSpotlight({ products }: { products: readonly ReviewStoreHighlight[] }) {
  if (!products.length) return null;
  return (
    <aside aria-labelledby="review-store-heading"
      className="space-y-4 border-t border-gold/20 pt-6" data-testid="review-store-spotlight">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-gold/90">
            Official ILWIR collection
          </p>
          <h3 id="review-store-heading" className="mt-1 font-display text-lg font-bold text-pearl">
            Discover the store
          </h3>
          <p className="mt-1 text-xs leading-5 text-mist">
            A few essentials for your next match. The session story and review come first.
          </p>
        </div>
        <ShoppingBag className="mt-1 h-5 w-5 shrink-0 text-gold/70" aria-hidden="true" />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {products.map((p) => (
          <div key={p.id}
            className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-gold/20 bg-black/25 p-2.5 transition-colors hover:border-gold/50 motion-reduce:transition-none">
            <div className="flex h-24 items-center justify-center overflow-hidden rounded-xl border border-white/5 bg-gradient-to-br from-emerald-950/50 to-black/40 sm:h-28">
              {p.imageUrl ? (
                <img src={p.imageUrl} alt={p.title} loading="lazy" decoding="async"
                  className="h-full w-full object-contain p-1 transition-transform duration-300 motion-safe:group-hover:scale-105 motion-reduce:transition-none" />
              ) : (
                <span aria-hidden className="font-display text-xl font-black tracking-[0.18em] text-gold/50">ILWIR</span>
              )}
            </div>
            <div className="flex flex-1 flex-col gap-2 pt-2.5">
              <p className="text-[9px] font-semibold uppercase tracking-widest text-gold/80">
                {p.priceCents === 0 ? "Free product" : p.preorder ? "Pre-order" : p.kind === "digital_download" ? "Digital product" : p.kind === "external_link" ? "Online product" : "Physical product"}
              </p>
              <h4 className="line-clamp-2 min-h-10 break-words text-sm font-semibold leading-5 text-pearl">{p.title}</h4>
              <Link to="/product/$slug" params={{ slug: p.slug }}
                aria-label={`Explore ${p.title} in the ILWIR store`}
                className="mt-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#a88642] via-[#d4af59] to-[#a88642] px-3 py-2 text-center text-[11px] font-bold text-onyx shadow-sm transition-[filter,transform] hover:brightness-110 motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                Explore product <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ))}
      </div>
      <Link to="/store" className="inline-flex min-h-11 items-center gap-2 text-xs font-semibold text-gold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
        Browse the full collection <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </aside>
  );
}
