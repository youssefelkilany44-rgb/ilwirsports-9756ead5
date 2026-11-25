import { readLiveVisualPage } from "./visual-page.server";
import { getPublicStoreClient } from "@/lib/store-public-client.server";
import { PUBLIC_PRODUCTS_VIEW, readPublicProductRows } from "@/lib/store-public-catalogue.server";
import { assertStaff, STORE_WRITE_ROLES } from "@/lib/staff-guard.server";
import { readVisualArticles } from "./visual-articles.server";
import { readVisualCollections } from "./collection-release.server";
import {
  emptyNavigation,
  filterStoreNavigation,
  navigationLinks,
  navigationTarget,
  projectStoreNavigation,
  STORE_NAVIGATION_SLUG,
  type ReleasedStoreNavigation,
  type StoreNavigationSnapshot,
} from "./store-navigation";

/** Draft and public reads use the same current public-destination projection.
 * No process/CDN cache: target publication can change without a menu revision. */
async function eligibleNavigation(document: unknown) {
  const nav = projectStoreNavigation(document);
  const targets = navigationLinks(nav).flatMap((link) => {
    const target = navigationTarget(link.href);
    return target ? [{ ...target, href: link.href }] : [];
  });
  const eligible = new Set<string>();
  const slugs = (kind: string) => [
    ...new Set(targets.filter((t) => t.kind === kind).map((t) => t.slug)),
  ];
  for (const target of targets) if (target.kind === "static") eligible.add(target.href);
  const productSlugs = slugs("product"),
    articleSlugs = slugs("blog"),
    collectionSlugs = slugs("collections");
  const [products, articles, collections, pages] = await Promise.all([
    productSlugs.length
      ? Promise.resolve()
          .then(() =>
            readPublicProductRows<{ slug: string }>((cols) =>
              getPublicStoreClient()
                .from(PUBLIC_PRODUCTS_VIEW)
                .select(cols)
                .in("slug", productSlugs)
                .overrideTypes<Array<{ slug: string }>, { merge: false }>(),
            ),
          )
          .catch(() => [])
      : Promise.resolve([]),
    articleSlugs.length
      ? readVisualArticles(articleSlugs, false).catch(() => [])
      : Promise.resolve([]),
    collectionSlugs.length
      ? readVisualCollections({ slugs: collectionSlugs, latest: false }).catch(() => [])
      : Promise.resolve([]),
    Promise.all(slugs("pages").map((slug) => readLiveVisualPage(slug).catch(() => null))),
  ]);
  products.forEach((p) => eligible.add("/product/" + p.slug));
  articles.forEach((p) => eligible.add("/blog/" + p.slug));
  collections.forEach((p) => eligible.add("/collections/" + p.slug));
  pages.forEach((p) => {
    if (p && p.kind !== "template") eligible.add("/pages/" + p.slug);
  });
  return filterStoreNavigation(nav, eligible);
}

export async function readReleasedStoreNavigation(): Promise<ReleasedStoreNavigation> {
  try {
    const page = await readLiveVisualPage(STORE_NAVIGATION_SLUG);
    if (!page || page.kind !== "landing") return { revision: null, navigation: emptyNavigation() };
    const navigation = await eligibleNavigation(page.document);
    // Publication, scheduled release and rollback all change the release pin.
    const current = await readLiveVisualPage(STORE_NAVIGATION_SLUG);
    if (!current || current.kind !== "landing" || current.revision !== page.revision) {
      return { revision: null, navigation: emptyNavigation() };
    }
    return { revision: page.revision, navigation };
  } catch {
    return { revision: null, navigation: emptyNavigation() };
  }
}

/** Timestamp belongs to this eligibility check, not merely the saved revision. */
export async function readStoreNavigationSnapshot(): Promise<StoreNavigationSnapshot> {
  const release = await readReleasedStoreNavigation();
  return { ...release, checkedAt: Date.now() };
}

export async function previewStoreNavigation(actor: string, document: unknown) {
  await assertStaff(actor, STORE_WRITE_ROLES);
  return { navigation: await eligibleNavigation(document) };
}
