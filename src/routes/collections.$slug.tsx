import { EntityTemplateLayout } from "@/components/store/EntityTemplateLayout";
import { loadEntityTemplate } from "@/lib/store/visual-template.loader";
import { loadStoreNavigation } from "@/lib/store/store-navigation.loader";
import { StoreNavigation } from "@/components/store/StoreNavigation";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { z } from "zod";
import { getReleasedCollectionFn } from "@/lib/store/collection-release.functions";
import { collectionSlugSchema } from "@/lib/store/collection-release";
import { entitySocialImage, entitySocialMeta } from "@/lib/store/entity-social-meta";
import { brandedUrl, APP_BRAND } from "@/lib/routes";
const search = z.object({ page: z.coerce.number().int().min(1).max(400).catch(1) }).strip();
export const Route = createFileRoute("/collections/$slug")({
  validateSearch: (s) => search.parse(s),
  loaderDeps: ({ search }) => ({ page: search.page }),
  loader: async ({ params, deps }) => {
    if (!collectionSlugSchema.safeParse(params.slug).success) throw notFound();
    const [result, navigation, template] = await Promise.all([
      getReleasedCollectionFn({ data: { slug: params.slug, offset: (deps.page - 1) * 24 } }),
      loadStoreNavigation(),
      loadEntityTemplate({ kind: "collection", slug: params.slug }),
    ]);
    if (!result || (deps.page > 1 && result.products.length === 0)) throw notFound();
    return { ...result, page: deps.page, navigation, template };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ name: "robots", content: "noindex,nofollow" }] };
    const { collection: c, page } = loaderData;
    const canonical = brandedUrl("/collections/" + c.slug) + (page > 1 ? "?page=" + page : "");
    const title = c.title + " | " + APP_BRAND,
      description = c.subtitle || "Explore this ILWIR SPORTS collection.";
    const image = entitySocialImage(c.image);
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { name: "robots", content: "index,follow" },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:url", content: canonical },
        { property: "og:type", content: "website" },
        ...entitySocialMeta({ title, description, image }),
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: CollectionPage,
});
function CollectionPage() {
  const { collection: c, products, nextOffset, page, navigation, template } = Route.useLoaderData();
  return (
    <section className="mx-auto max-w-6xl min-w-0 space-y-6 px-4 py-6 sm:px-6">
      <StoreNavigation initialNavigation={navigation} placement="header" />
      <EntityTemplateLayout entity={{ kind: "collection", slug: c.slug }} template={template}>
        <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm">
          <Link to="/store" className="min-h-11 py-3 font-medium underline">
            ILWIR Store
          </Link>
          <span aria-hidden="true">/</span>
          <span>{c.title}</span>
        </nav>
        <header className="grid min-w-0 items-center gap-6 rounded-2xl border border-border p-4 sm:p-8 md:grid-cols-2">
          <div className="min-w-0 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Collection
            </p>
            <h1 className="break-words font-display text-3xl font-bold sm:text-5xl">{c.title}</h1>
            {c.subtitle && (
              <p className="break-words text-base leading-relaxed text-muted-foreground">
                {c.subtitle}
              </p>
            )}
          </div>
          {c.image && (
            <img
              src={c.image}
              alt={c.title + " collection artwork"}
              className="max-h-96 w-full rounded-xl object-contain"
              fetchPriority="high"
            />
          )}
        </header>
        <section aria-labelledby="collection-products">
          <h2 id="collection-products" className="mb-4 font-display text-xl font-semibold">
            Discover the collection
          </h2>
          {products.length === 0 ? (
            <p className="rounded-xl border p-4 text-sm">
              No public products are currently available in this collection.
            </p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {products.map((p) => (
                <Link
                  key={p.slug}
                  to="/product/$slug"
                  params={{ slug: p.slug }}
                  className="min-w-0 rounded-xl border border-border p-2 hover:border-emerald-500 focus-visible:outline"
                >
                  <div className="aspect-square overflow-hidden rounded-lg bg-muted/40">
                    {p.image ? (
                      <img
                        loading="lazy"
                        src={p.image}
                        alt=""
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <div className="grid h-full place-items-center text-xs text-muted-foreground">
                        Artwork unavailable
                      </div>
                    )}
                  </div>
                  <p className="mt-3 break-words text-sm font-semibold">{p.title}</p>
                  <span className="mt-2 block text-xs text-muted-foreground">View product</span>
                </Link>
              ))}
            </div>
          )}
        </section>
        <nav aria-label="Collection pagination" className="flex flex-wrap items-center gap-3">
          {page > 1 && (
            <Link
              to="/collections/$slug"
              params={{ slug: c.slug }}
              search={{ page: page - 1 }}
              className="min-h-11 rounded-lg border px-3 py-2"
            >
              Previous
            </Link>
          )}
          <span className="text-sm">Page {page}</span>
          {nextOffset !== null && (
            <Link
              to="/collections/$slug"
              params={{ slug: c.slug }}
              search={{ page: page + 1 }}
              className="min-h-11 rounded-lg border px-3 py-2"
            >
              Next
            </Link>
          )}
        </nav>
      </EntityTemplateLayout>
      <StoreNavigation initialNavigation={navigation} placement="footer" />
    </section>
  );
}
