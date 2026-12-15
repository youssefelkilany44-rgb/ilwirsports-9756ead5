import { WishlistAlertPreferences } from "@/components/store/WishlistAlertPreferences";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listWishlist, toggleWishlist } from "@/lib/store.functions";
import { Heart, ShoppingBag, Trash2, RefreshCw, ImageOff } from "lucide-react";
import { toast } from "sonner";
import { productLinkProps } from "@/lib/product-urls";
import { sumAvailable } from "@/lib/store-availability";

export const Route = createFileRoute("/_authenticated/wishlist")({
  head: () => ({
    meta: [
      { title: "Your wishlist · ILWIR" },
      { name: "description", content: "Items you saved on ILWIR." },
    ],
  }),
  component: WishlistView,
  errorComponent: () => (
    <div role="alert" className="mx-auto max-w-2xl p-6 text-pearl">
      Couldn't open your wishlist. Please return to the store and try again.
      <Link to="/store" className="mt-3 block min-h-11 text-amber-300 underline">
        Browse the store
      </Link>
    </div>
  ),
  notFoundComponent: () => <div className="p-6 text-pearl">Wishlist unavailable.</div>,
});

export function wishlistPrice(priceCents: unknown, currency: unknown): string {
  if (
    typeof priceCents !== "number" ||
    !Number.isFinite(priceCents) ||
    priceCents < 0 ||
    typeof currency !== "string" ||
    !/^[A-Z]{3}$/.test(currency)
  )
    return "Price unavailable";
  try {
    return new Intl.NumberFormat("en-MY", { style: "currency", currency }).format(priceCents / 100);
  } catch {
    return "Price unavailable";
  }
}

/** This is a read-only indication, not checkout stock authority. */
export function wishlistAvailability(product: any): string {
  if (["digital_download", "power_up", "external_link"].includes(product.product_kind)) {
    return "Digital access · no shipping";
  }
  if (product.preorder === true) return "Preorder available";
  const sellable = sumAvailable(product.product_variants);
  if (sellable === null) return "Availability being checked";
  if (sellable === 0) return "Out of stock";
  return `${sellable} ${sellable === 1 ? "unit" : "units"} available`;
}

/**
 * A server function can answer a transient failure with a soft-fallback
 * envelope ({ fallback: true, ... }) and HTTP 200. That resolves as data, not
 * as an error, so isError stays false. Treat it as the failed read it is:
 * never render it as "this was deleted" or "you have none". Same standard as
 * the My Sessions list (see _tabs.sessions.tsx).
 */
function isSoftFallback(value: unknown): boolean {
  return (
    !!value && typeof value === "object" && (value as { fallback?: boolean }).fallback === true
  );
}

function WishlistView() {
  const list = useServerFn(listWishlist);
  const toggle = useServerFn(toggleWishlist);
  const qc = useQueryClient();
  const { data, isPending, isError, refetch, isFetching } = useQuery({
    queryKey: ["wishlist"],
    queryFn: () => list(),
  });
  // A soft fallback is a failed read that arrives as data: a saved list that
  // could not be read is not an empty list.
  const loadFailed = isError || isSoftFallback(data);
  const remove = useMutation({
    mutationFn: async (productId: string) => toggle({ data: { product_id: productId } }),
    onSuccess: (result) => {
      qc.invalidateQueries({ queryKey: ["wishlist"] });
      if (result?.wished === false) toast.success("Removed from wishlist");
      else toast.warning("Saved item changed on another device. Wishlist refreshed.");
    },
    onError: () => toast.error("Couldn't update wishlist. Your saved items have not been changed."),
  });

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 pb-[calc(var(--bottom-nav-h)+3rem)] sm:px-6">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold/90">
            ILWIR curated collection
          </p>
          <h1 className="mt-1 font-display text-2xl font-semibold text-pearl">Your wishlist</h1>
          <p className="mt-1 max-w-xl text-sm text-mist">
            Save meaningful finds. Prices and availability reflect the current public catalogue, not
            a reserved checkout quote.
          </p>
        </div>
        <Link
          to="/store"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gold/40 px-4 text-sm font-semibold text-gold hover:bg-gold/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
        >
          <ShoppingBag className="h-4 w-4" aria-hidden="true" /> Explore store
        </Link>
      </header>

      {isPending && (
        <div role="status" aria-label="Loading wishlist" className="grid gap-3 sm:grid-cols-2">
          {[0, 1].map((id) => (
            <div
              key={id}
              className="h-40 animate-pulse rounded-2xl border border-border bg-card motion-reduce:animate-none"
            />
          ))}
        </div>
      )}

      {loadFailed && (
        <div role="alert" className="rounded-2xl border border-rose-500/35 bg-card p-5">
          <p className="font-semibold text-pearl">Couldn't load your wishlist.</p>
          <p className="mt-1 text-sm text-mist">
            Your saved items have not been removed. Check the connection and retry.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 text-xs font-semibold text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" /> Try again
            </button>
            {/* A client on an older build retries into a function id the
                server no longer serves. Reloading is the only action that
                works then. */}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 text-xs font-semibold text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
            >
              Reload page
            </button>
          </div>
        </div>
      )}

      {!isPending && !loadFailed && (data?.length ?? 0) === 0 && (
        <section
          className="rounded-2xl border border-border bg-card p-8 text-center text-mist"
          aria-label="Empty wishlist"
        >
          <Heart className="mx-auto mb-3 h-9 w-9 text-gold" aria-hidden="true" />
          <p className="font-display text-lg text-pearl">You haven't saved anything yet.</p>
          <p className="mt-1 text-sm">Save products you want to compare or return to.</p>
          <Link
            to="/store"
            className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-emerald-500 px-5 text-sm font-semibold text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
          >
            Browse the store
          </Link>
        </section>
      )}

      {!isPending && !loadFailed && (data?.length ?? 0) > 0 && (
        <p role="status" className="mb-4 text-xs font-semibold text-mist">
          {data!.length} saved {data!.length === 1 ? "product" : "products"} · Products do not
          reserve stock
        </p>
      )}
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {!isPending &&
          !loadFailed &&
          (data ?? []).map((row: any) => {
            const p = row.products;
            const isRemoving = remove.isPending && remove.variables === row.product_id;
            if (!p || !p.slug) {
              return (
                <li
                  key={row.id}
                  className="flex flex-col rounded-2xl border border-border bg-card p-5"
                >
                  <ImageOff className="mb-3 h-8 w-8 text-mist" aria-hidden="true" />
                  <p className="font-semibold text-pearl">Item no longer available</p>
                  <p className="mt-1 text-sm text-mist">
                    This saved product is no longer in the public catalogue. It cannot be purchased
                    here, but you can remove your bookmark.
                  </p>
                  <button
                    type="button"
                    onClick={() => remove.mutate(row.product_id)}
                    disabled={remove.isPending}
                    aria-label="Remove unavailable item from wishlist"
                    className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border px-4 text-sm text-pearl disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />{" "}
                    {isRemoving ? "Removing…" : "Remove"}
                  </button>
                </li>
              );
            }
            const img = (p.product_images ?? [])
              .slice()
              .sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0))[0]?.url;
            const availability = wishlistAvailability(p);
            return (
              <li
                key={row.id}
                className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-4"
              >
                <div className="flex min-w-0 gap-4">
                  <Link
                    {...productLinkProps(p.slug)}
                    aria-label={`View ${p.title}`}
                    className="grid h-28 w-24 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-background focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
                  >
                    {img ? (
                      <img src={img} alt="" loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <ImageOff className="h-7 w-7 text-mist" aria-hidden="true" />
                    )}
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link
                      {...productLinkProps(p.slug)}
                      className="block break-words font-display text-base font-semibold text-pearl hover:text-amber-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
                    >
                      {p.title}
                    </Link>
                    <p className="mt-1 text-sm font-medium text-pearl">
                      {wishlistPrice(p.price_cents, p.currency)}
                    </p>
                    <p
                      className={`mt-2 text-xs ${availability === "Out of stock" ? "text-amber-300" : "text-mist"}`}
                    >
                      {availability}
                    </p>
                  </div>
                </div>
                <WishlistAlertPreferences key={row.id + ":" + JSON.stringify(row.alert_prefs)} id={row.id} prefs={row.alert_prefs} onSaved={()=>void qc.invalidateQueries({queryKey:["wishlist"]})}/>
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  <Link
                    {...productLinkProps(p.slug)}
                    className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-black hover:bg-emerald-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                  >
                    View options
                  </Link>
                  <button
                    type="button"
                    onClick={() => remove.mutate(row.product_id)}
                    disabled={remove.isPending}
                    aria-label={`Remove ${p.title} from wishlist`}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border px-4 text-sm text-mist hover:text-rose-300 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />{" "}
                    {isRemoving ? "Removing…" : "Remove"}
                  </button>
                </div>
              </li>
            );
          })}
      </ul>
    </div>
  );
}
