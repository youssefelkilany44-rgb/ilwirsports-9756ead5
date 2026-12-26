import sys

ROOT = "."


def patch_home():
    path = f"{ROOT}/src/routes/_tabs.index.tsx"
    src = open(path, encoding="utf-8").read()
    if "HomeStoreProducts" in src:
        print("home page already patched")
        return

    old = 'import { useFeatureFlag } from "@/lib/feature-flags";\n'
    assert src.count(old) == 1, "feature-flag import anchor"
    src = src.replace(old, "")

    anchor = 'import { SectionHeader } from "@/components/SectionHeader";\n'
    assert src.count(anchor) == 1, "SectionHeader import anchor"
    src = src.replace(
        anchor,
        anchor + 'import { HomeStoreProducts } from "@/components/home/HomeStoreProducts";\n',
    )

    anchor2 = 'import { getRecentPublishedArticles } from "@/lib/recent-articles.functions";\n'
    assert src.count(anchor2) == 1, "recent articles import anchor"
    src = src.replace(
        anchor2,
        anchor2
        + 'import { getHomeStoreProducts } from "@/lib/home-store-products.functions";\n'
        + 'import type { HomeStoreProduct } from "@/lib/home-store-products";\n',
    )

    old_loader = '''  loader: async () => {
    // SSR-latest guides for the signed-out rail; a slow DB must never hang the
    // homepage, so a timeout degrades to an empty rail (the rest of the page
    // renders unchanged).
    const latestGuides = await withDeadline(
      getRecentPublishedArticles({ data: { limit: 6 } }),
      SSR_LOADER_DEADLINE_MS,
      [],
      "home latest-guides",
    );
    return { latestGuides };
  },'''
    assert src.count(old_loader) == 1, "loader anchor"
    new_loader = '''  loader: async () => {
    // SSR-latest guides for the signed-out rail + the real public store
    // products for the home store section. A slow DB must never hang the
    // homepage, so each read has the same deadline and degrades to an empty
    // list (the rest of the page renders unchanged).
    const [latestGuides, storeProducts] = await Promise.all([
      withDeadline(
        getRecentPublishedArticles({ data: { limit: 6 } }),
        SSR_LOADER_DEADLINE_MS,
        [],
        "home latest-guides",
      ),
      withDeadline(
        getHomeStoreProducts(),
        SSR_LOADER_DEADLINE_MS,
        [] as HomeStoreProduct[],
        "home store-products",
      ),
    ]);
    return { latestGuides, storeProducts };
  },'''
    src = src.replace(old_loader, new_loader)

    old_head = '''function HomePage() {
  const { t, locale } = useI18n();
  const { latestGuides } = Route.useLoaderData();
  const fetchFeed = useServerFn(getHomeFeed);
  const homeStoreFlagEnabled = useFeatureFlag("home_store_drops").enabled;'''
    assert src.count(old_head) == 1, "HomePage head anchor"
    src = src.replace(
        old_head,
        '''function HomePage() {
  const { t, locale } = useI18n();
  const { latestGuides, storeProducts } = Route.useLoaderData();
  const fetchFeed = useServerFn(getHomeFeed);''',
    )

    old_destructure = '''    clubs,
    products,
    whatsapp,'''
    assert src.count(old_destructure) == 1, "destructure anchor"
    src = src.replace(old_destructure, '''    clubs,
    whatsapp,''')

    start = src.index("      {/* Jersey drops */}")
    end = src.index("      {/* Explore clubs — compact module */}")
    old_block = src[start:end]
    assert "homeStoreFlagEnabled" in old_block and "home.noDrops" in old_block, "old block anchor"
    new_block = '''      {/* Store products — real public store data (names, photos, prices, availability) */}
      <HomeStoreProducts initialProducts={storeProducts} />

'''
    src = src[:start] + new_block + src[end:]

    old_lucide = "  Loader2,\n  ShoppingBag,\n  AlertTriangle,"
    assert src.count(old_lucide) == 1, "lucide anchor"
    src = src.replace(old_lucide, "  Loader2,\n  AlertTriangle,")

    open(path, "w", encoding="utf-8").write(src)
    print("home page patched")


def patch_i18n():
    path = f"{ROOT}/src/lib/i18n/domains/store.ts"
    lines = open(path, encoding="utf-8").read().split("\n")
    if any('"store.home.inStock"' in line for line in lines):
        print("i18n already patched")
        return
    values = [
        "In stock",
        "Ada stok",
        "متوفر",
        "Tersedia",
        "Stokta",
        "دستیاب",
        "En stock",
    ]
    out = []
    idx = 0
    for line in lines:
        out.append(line)
        if line.strip().startswith('"store.refreshing":'):
            assert idx < len(values), "too many store.refreshing lines"
            out.append(f'    "store.home.inStock": "{values[idx]}",')
            idx += 1
    assert idx == len(values), f"expected 7 store.refreshing lines, found {idx}"
    open(path, "w", encoding="utf-8").write("\n".join(out))
    print("i18n patched")


patch_home()
patch_i18n()
sys.exit(0)
