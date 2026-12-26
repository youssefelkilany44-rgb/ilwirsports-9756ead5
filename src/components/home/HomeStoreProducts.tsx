import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, ShoppingBag } from "lucide-react";
import { SectionHeader } from "@/components/SectionHeader";
import { getHomeStoreProducts } from "@/lib/home-store-products.functions";
import type { HomeStoreProduct } from "@/lib/home-store-products";
import { imgProps } from "@/lib/img";
import { useI18n } from "@/lib/i18n";

function badgeClass(availability: HomeStoreProduct["availability"]): string {
  switch (availability) {
    case "preorder":
      return "border-amber-300/40 bg-black/70 text-amber-200";
    case "out_of_stock":
      return "border-border bg-black/70 text-mist";
    case "low_stock":
      return "border-gold/40 bg-black/70 text-gold";
    default:
      return "border-emerald-400/40 bg-black/70 text-emerald-200";
  }
}

/**
 * Store products on the home page, built in the existing home style.
 * Server-rendered products arrive through the route loader; the query keeps
 * them fresh and recovers when the SSR read hit its deadline.
 */
export function HomeStoreProducts({
  initialProducts,
}: {
  initialProducts: HomeStoreProduct[];
}) {
  const { t, locale } = useI18n();
  const fetchStoreProducts = useServerFn(getHomeStoreProducts);
  const { data } = useQuery({
    queryKey: ["home-store-products"],
    queryFn: () => fetchStoreProducts(),
    initialData: initialProducts.length > 0 ? initialProducts : undefined,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const products = data ?? initialProducts;
  if (!products || products.length === 0) return null;

  const formatMoney = (cents: number, currency: string) =>
    `${currency || "MYR"} ${new Intl.NumberFormat(locale).format(cents / 100)}`;

  const availabilityLabel = (product: HomeStoreProduct) => {
    if (product.availability === "preorder") return t("store.hero.preorder");
    if (product.availability === "out_of_stock") return t("store.quickAdd.soldOut");
    if (product.availability === "low_stock")
      return t("store.badge.onlyLeft", { count: product.units });
    return t("store.home.inStock");
  };

  return (
    <section data-testid="home-store-products">
      <SectionHeader
        eyebrow={t("store.eyebrow")}
        title={t("store.title")}
        action={
          <Link
            to="/store"
            className="inline-flex min-h-11 items-center text-[10.5px] font-bold uppercase tracking-[0.22em] text-gold transition hover:text-gold/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            {t("home.seeAll")}
          </Link>
        }
      />
      <div className="grid grid-cols-2 gap-3 px-5 sm:grid-cols-3 lg:grid-cols-4">
        {products.map((product) => {
          const compareAt = product.compareAtPriceCents;
          const showCompareAt =
            !product.isFree &&
            typeof compareAt === "number" &&
            compareAt > product.priceCents;
          return (
            <Link
              key={product.id}
              to="/product/$slug"
              params={{ slug: product.slug }}
              data-testid="home-store-product-card"
              className="group relative flex min-w-0 flex-col overflow-hidden rounded-3xl border border-border/60 bg-gradient-to-b from-card/80 to-card/40 shadow-depth-2 transition-all hover:border-gold/30 hover:shadow-[0_8px_32px_-8px_oklch(0.78_0.15_92_/_0.25)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold active:scale-[0.99]"
            >
              <div className="relative aspect-[4/5] w-full overflow-hidden bg-graphite">
                {product.imageUrl ? (
                  <img
                    {...imgProps(product.imageUrl, {
                      width: 480,
                      quality: 70,
                      sizes: "(max-width: 640px) 50vw, 240px",
                    })}
                    alt={product.title}
                    className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                  />
                ) : (
                  <div className="grid h-full w-full place-items-center text-mist">
                    <ShoppingBag className="h-8 w-8" />
                  </div>
                )}
                <span
                  data-testid="home-store-product-availability"
                  data-availability={product.availability}
                  className={`absolute left-2 top-2 max-w-[calc(100%-1rem)] truncate whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase leading-4 tracking-[0.08em] backdrop-blur-sm ${badgeClass(product.availability)}`}
                >
                  {availabilityLabel(product)}
                </span>
              </div>
              <div className="flex flex-1 flex-col gap-1 p-3">
                <p
                  className="line-clamp-3 min-h-[3.75rem] break-words font-display text-[13px] font-semibold leading-5 text-pearl"
                  title={product.title}
                >
                  {product.title}
                </p>
                {product.kindKey && (
                  <p className="text-[11px] font-medium leading-4 text-mist">
                    {t(product.kindKey)}
                  </p>
                )}
                <div className="mt-auto flex items-end justify-between gap-2 pt-1">
                  <div className="min-w-0">
                    <p className="break-words text-[12px] font-semibold text-pearl">
                      {product.isFree
                        ? t("store.price.free")
                        : formatMoney(product.priceCents, product.currency)}
                    </p>
                    {showCompareAt && (
                      <p className="text-[10px] text-mist line-through">
                        {formatMoney(compareAt as number, product.currency)}
                      </p>
                    )}
                  </div>
                  <span
                    aria-hidden="true"
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-gold to-gold/70 text-onyx shadow-[0_4px_12px_-4px_oklch(0.78_0.15_92_/_0.5)] transition-transform group-hover:translate-x-0.5"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
