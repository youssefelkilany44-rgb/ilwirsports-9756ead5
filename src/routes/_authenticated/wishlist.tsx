import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { listWishlist, toggleWishlist } from "@/lib/store.functions";
import { Link } from "@tanstack/react-router";
import { Heart } from "lucide-react";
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
  errorComponent: ({ error: rawError }) => { const error = rawError instanceof Error ? rawError : new Error(String(rawError)); return (
    <div className="mx-auto max-w-2xl p-6 text-pearl">Could not load wishlist: {error.message}</div>
  ); },
  notFoundComponent: () => <div className="p-6 text-pearl">Not found.</div>,
});

function fmt(cents?: number | null, currency = "MYR") {
  if (cents == null) return "";
  return `${currency.toUpperCase()} ${(cents / 100).toFixed(2)}`;
}

function WishlistView() {
  const list = useServerFn(listWishlist);
  const toggle = useServerFn(toggleWishlist);
  const qc = useQueryClient();
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["wishlist"],
    queryFn: () => list(),
  });
  const remove = useMutation({
    mutationFn: async (productId: string) => toggle({ data: { product_id: productId } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wishlist"] }),
  });

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="mb-6 font-display text-2xl font-semibold text-pearl">Your wishlist</h1>
      {isPending && <p className="text-mist">Loading…</p>}
      {/* A failed read is not an empty wishlist. Saying "you haven't saved
          anything yet" to a shopper whose request failed is a lie. */}
      {isError && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card/60 p-4 text-sm text-mist"
        >
          <span>Couldn't load your wishlist.</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="min-h-9 rounded-lg border border-border px-3 text-xs font-semibold text-pearl"
          >
            Try again
          </button>
        </div>
      )}
      {!isPending && !isError && (data?.length ?? 0) === 0 && (
        <div className="rounded-2xl border border-border bg-card/60 p-8 text-center text-mist">
          <Heart className="mx-auto mb-3 h-6 w-6 text-amber-300" />
          <p>You haven't saved anything yet.</p>
          <Link to="/store" className="mt-3 inline-block text-amber-300 hover:underline">
            Browse the store
          </Link>
        </div>
      )}
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {(data ?? []).map((row: any) => {
          const p = row.products;
          if (!p) {
            return (
              <li key={row.id} className="rounded-xl border border-border bg-card/60 p-4">
                <p className="font-medium text-pearl">Item no longer available</p>
                <p className="mt-1 text-sm text-mist">
                  This product is no longer in the public catalogue. Your wishlist entry is still
                  here until you remove it.
                </p>
                <button
                  type="button"
                  onClick={() => remove.mutate(row.product_id)}
                  className="mt-3 rounded-full border border-border px-3 py-1.5 text-xs text-mist hover:text-red-300"
                >
                  Remove
                </button>
              </li>
            );
          }
          // SELLABLE units. Summing on-hand `stock` printed "3 in stock" for
          // units already reserved by other shoppers' pending orders.
          const totalStock = sumAvailable(p.product_variants) ?? 0;
          const img = (p.product_images ?? []).sort(
            (a: any, b: any) => (a.position ?? 0) - (b.position ?? 0),
          )[0]?.url;
          return (
            <li key={row.id} className="flex gap-3 rounded-xl border border-border bg-card/60 p-3">
              {img && (
                <img src={img} alt="" className="h-24 w-20 flex-none rounded-lg object-cover" />
              )}
              <div className="flex min-w-0 flex-1 flex-col">
                <Link
                  {...productLinkProps(p.slug)}
                  className="truncate font-medium text-pearl hover:text-amber-300"
                >
                  {p.title}
                </Link>
                <p className="text-sm text-mist">{fmt(p.price_cents, p.currency)}</p>
                <p
                  className={`mt-1 text-xs ${totalStock > 0 ? "text-emerald-300" : "text-red-300"}`}
                >
                  {totalStock > 0 ? `${totalStock} in stock` : "Out of stock"}
                </p>
                <div className="mt-auto flex items-center gap-2 pt-2">
                  <Link
                    {...productLinkProps(p.slug)}
                    className="rounded-full bg-amber-400 px-3 py-1.5 text-xs font-semibold text-onyx hover:bg-amber-300"
                  >
                    Shop
                  </Link>
                  <button
                    type="button"
                    onClick={() => remove.mutate(p.id)}
                    className="rounded-full border border-border px-3 py-1.5 text-xs text-mist hover:text-red-300"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
