import { EntityTemplateLayout } from "@/components/store/EntityTemplateLayout";
import { loadEntityTemplate } from "@/lib/store/visual-template.loader";
import { loadStoreNavigation } from "@/lib/store/store-navigation.loader";
import { StoreNavigation } from "@/components/store/StoreNavigation";
import { isVisualConfigurationSlug } from "@/lib/store/visual-template-input";
import { getVisualCollectionsFn } from "@/lib/store/collection-release.functions";
import { visualSourceRequest } from "@/lib/store/visual-sources";
import { entitySocialMeta, entitySocialImage } from "@/lib/store/entity-social-meta";
import { createFileRoute, notFound } from "@tanstack/react-router";
import {
  readLiveVisualPageFn,
  getVisualCatalogFn,
  getVisualArticlesFn,
} from "@/lib/store/visual-page.functions";
import { VisualPageRenderer } from "@/components/store/VisualPageRenderer";
import { pageSlug } from "@/lib/store/visual-page";
import { brandedUrl, APP_BRAND } from "@/lib/routes";
export const Route = createFileRoute("/pages/$slug")({
  loader: async ({ params }) => {
    if (isVisualConfigurationSlug(params.slug) || !pageSlug.safeParse(params.slug).success)
      throw notFound();
    const navigationRead = loadStoreNavigation();
    const templateRead = loadEntityTemplate({ kind: "landing", slug: params.slug });
    const page = await readLiveVisualPageFn({ data: { slug: params.slug } });
    if (!page) throw notFound();
    const product = visualSourceRequest(page.document, "product"),
      article = visualSourceRequest(page.document, "article"),
      collection = visualSourceRequest(page.document, "collection");
    const [products, articles, collections, navigation] = await Promise.all([
      product.enabled
        ? getVisualCatalogFn({ data: { slugs: product.slugs, latest: product.latest } })
        : Promise.resolve([]),
      article.enabled
        ? getVisualArticlesFn({ data: { slugs: article.slugs, latest: article.latest } })
        : Promise.resolve([]),
      collection.enabled
        ? getVisualCollectionsFn({ data: { slugs: collection.slugs, latest: collection.latest } })
        : Promise.resolve([]),
      navigationRead,
    ]);
    return { page, products, articles, collections, navigation, template: await templateRead };
  },
  head: ({ loaderData }) => {
    if (!loaderData) return { meta: [{ name: "robots", content: "noindex,nofollow" }] };
    const { page } = loaderData,
      doc = page.document;
    const canonical = brandedUrl("/pages/" + page.slug);
    const image = entitySocialImage(doc.ogImage);
    const title = doc.title + " | " + APP_BRAND;
    return {
      meta: [
        { title },
        { name: "description", content: doc.description },
        { name: "robots", content: "index,follow" },
        { property: "og:title", content: title },
        { property: "og:description", content: doc.description },
        { property: "og:url", content: canonical },
        { property: "og:type", content: "website" },
        ...entitySocialMeta({ title, description: doc.description, image }),
      ],
      links: [{ rel: "canonical", href: canonical }],
    };
  },
  component: function PublicVisualPage() {
    const { page, products, articles, collections, navigation, template } = Route.useLoaderData();
    return (
      <section className="mx-auto max-w-7xl px-2 py-4 sm:px-6">
        <StoreNavigation initialNavigation={navigation} placement="header" />
        <nav aria-label="Store navigation" className="mb-4 flex items-center justify-between px-2">
          <a href="/store" className="min-h-11 py-3 text-sm font-semibold">
            ILWIR SPORTS · Store
          </a>
        </nav>
        <EntityTemplateLayout entity={{ kind: "landing", slug: page.slug }} template={template}>
          <VisualPageRenderer
            document={page.document}
            products={products}
            articles={articles}
            collections={collections}
          />
        </EntityTemplateLayout>
        <StoreNavigation initialNavigation={navigation} placement="footer" />
      </section>
    );
  },
});
