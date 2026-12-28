#!/usr/bin/env python3
"""One-off patch for perf/login-speed (deleted after the run)."""
import io
import os
from pathlib import Path

ROOT = Path(".")


def replace_once(path: str, old: str, new: str) -> None:
    p = ROOT / path
    text = p.read_text(encoding="utf-8")
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"PATCH FAILED: {path}: expected 1 match, found {count}\n---\n{old[:300]}")
    p.write_text(text.replace(old, new, 1), encoding="utf-8")
    print(f"patched {path}")


# auth-shell
replace_once(
    "src/components/auth/auth-shell.tsx",
    'import ilwirLogo from "@/assets/ilwir-sports-logo.png";',
    'import ilwirLogo from "@/assets/ilwir-sports-logo.png";\n'
    'import ilwirLogoWebp from "@/assets/ilwir-sports-logo.webp";\n'
    'import authStadiumWebp from "@/assets/auth-stadium.webp";',
)

replace_once(
    "src/components/auth/auth-shell.tsx",
    '        style={{ backgroundImage: `url(${authStadium})`, opacity: "var(--auth-stadium-opacity)" }}',
    '        style={{\n'
    '          backgroundImage: `image-set(url("${authStadiumWebp}") type("image/webp"), url("${authStadium}") type("image/jpeg"))`,\n'
    '          opacity: "var(--auth-stadium-opacity)",\n'
    '        }}',
)

old_logo = '''        <motion.img
          src={ilwirLogo}
          alt="ILWIR Sports"
          width={320}
          height={320}
          initial={{ scale: 0.88, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="h-40 w-40 shrink-0 rounded-3xl object-contain drop-shadow-[0_16px_36px_oklch(0.04_0.02_160/0.7)] drop-shadow-[0_0_28px_oklch(0.78_0.14_82/0.16)] sm:h-56 sm:w-56 md:h-64 md:w-64 lg:h-72 lg:w-72"
        />'''
new_logo = '''        <picture className="contents">
          <source srcSet={ilwirLogoWebp} type="image/webp" />
          <motion.img
            src={ilwirLogo}
            alt="ILWIR Sports"
            width={768}
            height={512}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            initial={{ scale: 0.88, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="h-40 w-40 shrink-0 rounded-3xl object-contain drop-shadow-[0_16px_36px_oklch(0.04_0.02_160/0.7)] drop-shadow-[0_0_28px_oklch(0.78_0.14_82/0.16)] sm:h-56 sm:w-56 md:h-64 md:w-64 lg:h-72 lg:w-72"
          />
        </picture>'''
replace_once("src/components/auth/auth-shell.tsx", old_logo, new_logo)

# TopBar tap targets
replace_once(
    "src/components/layout/TopBar.tsx",
    '<Link to="/" className="tap-44 flex min-w-0 items-center gap-2 shrink-0">',
    '<Link to="/" className="tap-44 -my-1 flex min-h-11 min-w-11 items-center gap-2 shrink-0">',
)
replace_once(
    "src/components/layout/TopBar.tsx",
    '"tap-44 cursor-pointer group flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] transition-colors sm:px-3 sm:py-1.5 sm:text-[11px] sm:tracking-[0.18em]",',
    '"tap-44 -my-1.5 cursor-pointer group flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] transition-colors sm:px-3 sm:py-1.5 sm:text-[11px] sm:tracking-[0.18em]",',
)

# footer links 44px
replace_once(
    "src/routes/__root.tsx",
    '<a href={link.href} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-gold">{link.label}</a>',
    '<a href={link.href} className="inline-flex min-h-11 min-w-11 items-center justify-center px-1 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-gold">{link.label}</a>',
)
replace_once(
    "src/routes/__root.tsx",
    'className="inline-flex min-h-11 items-center rounded-full border border-gold/20 bg-card/40 px-3 text-pearl transition hover:border-gold/40"',
    'className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-gold/20 bg-card/40 px-3 text-pearl transition hover:border-gold/40"',
)

# store SEO deadline + SWR
replace_once(
    "src/routes/_tabs.store.tsx",
    "const STORE_SEO_DEADLINE_MS = 900;",
    "const STORE_SEO_DEADLINE_MS = 1200;",
)
old_crawl = '''function crawlableProducts(): Promise<Array<Record<string, any>>> {
  const now = Date.now();
  if (seoListCache && now - seoListCache.startedAt < SEO_LIST_TTL_MS) return seoListCache.items;
  const items = getStorefrontSeoProducts().catch(() => [] as Array<Record<string, any>>);
  const entry = { startedAt: now, items };
  seoListCache = entry;
  items.then((rows) => {
    if (!rows.length && seoListCache === entry) seoListCache = null;
  });
  return items;
}'''
new_crawl = '''function refreshCrawlableProducts(): Promise<Array<Record<string, any>>> {
  const now = Date.now();
  if (seoListCache && now - seoListCache.startedAt < SEO_LIST_TTL_MS) return seoListCache.items;
  const items = getStorefrontSeoProducts()
    .then((rows) => {
      const list = Array.isArray(rows) ? rows : [];
      if (list.length) lastKnownCrawlableItems = list;
      return list;
    })
    .catch(() => [] as Array<Record<string, any>>);
  const entry = { startedAt: now, items };
  seoListCache = entry;
  items.then((rows) => {
    if (!rows.length && seoListCache === entry) seoListCache = null;
  });
  return items;
}

function crawlableProducts(): Promise<Array<Record<string, any>>> {
  // Stale-while-revalidate: once this isolate has published a list, answer
  // from it immediately and refresh in the background when the TTL lapses,
  // instead of making head() wait on a slow read after the loader deadline.
  if (lastKnownCrawlableItems.length) {
    if (!seoListCache || Date.now() - seoListCache.startedAt >= SEO_LIST_TTL_MS) {
      void refreshCrawlableProducts();
    }
    return Promise.resolve(lastKnownCrawlableItems);
  }
  return refreshCrawlableProducts();
}'''
replace_once("src/routes/_tabs.store.tsx", old_crawl, new_crawl)

# store SEO list edge cache
old_seo = '''export const getStorefrontSeoProducts = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
    const { PUBLIC_PRODUCTS_VIEW } = await import("@/lib/store-public-catalogue.server");
    const { isPublicCatalogueEligible } = await import("@/lib/store-public-catalogue-eligibility");
    const client = getPublicStoreClient();
    const { data, error } = await client
      .from(PUBLIC_PRODUCTS_VIEW)
      .select("slug, title, price_cents, currency, thumb_url, preorder")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) {
      console.warn("[store] seo product list failed:", error.message);
      return [];
    }
    return ((data ?? []) as Array<Record<string, any>>)
      .filter(isPublicCatalogueEligible)
      .filter((p) => typeof p?.slug === "string" && p.slug.length > 0);
  } catch (e) {
    console.warn("[store] seo product list threw:", (e as Error).message);
    return [];
  }
});'''
new_seo = '''export const getStorefrontSeoProducts = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { readEdgeCachedPublicSetting } = await import("@/lib/edge-public-settings.server");
    const { isPublicCatalogueEligible } = await import("@/lib/store-public-catalogue-eligibility");
    // caches.default is shared across isolates in a colo, so a fresh isolate
    // serves the crawlable list from the edge instead of paying a cold
    // Supabase round trip inside head()'s deadline.
    return await readEdgeCachedPublicSetting<Array<Record<string, any>>>(
      "store:seo-products:v1",
      async () => {
        const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
        const { PUBLIC_PRODUCTS_VIEW } = await import("@/lib/store-public-catalogue.server");
        const client = getPublicStoreClient();
        const { data, error } = await client
          .from(PUBLIC_PRODUCTS_VIEW)
          .select("slug, title, price_cents, currency, thumb_url, preorder")
          .order("created_at", { ascending: false })
          .limit(50);
        if (error) {
          console.warn("[store] seo product list failed:", error.message);
          // Throw so the edge cache stores nothing for a failed read.
          throw new Error(error.message);
        }
        return ((data ?? []) as Array<Record<string, any>>)
          .filter(isPublicCatalogueEligible)
          .filter((p) => typeof p?.slug === "string" && p.slug.length > 0);
      },
      [] as Array<Record<string, any>>,
    );
  } catch (e) {
    console.warn("[store] seo product list threw:", (e as Error).message);
    return [];
  }
});'''
replace_once("src/lib/store-public.functions.ts", old_seo, new_seo)

# singleton public client
old_client = '''import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Public catalogue reads must not depend on an administrative credential. */
export function getPublicStoreClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Public Store configuration is unavailable.");
  return createClient<Database>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}'''
new_client = '''import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

let cachedPublicClient: { key: string; client: SupabaseClient<Database> } | null = null;

/** Public catalogue reads must not depend on an administrative credential. */
export function getPublicStoreClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Public Store configuration is unavailable.");
  const cacheKey = `${url}|${key}`;
  // Reuse one client per isolate so SSR reads share its connection pool
  // instead of opening a fresh client (and TLS handshake) per call.
  if (!cachedPublicClient || cachedPublicClient.key !== cacheKey) {
    cachedPublicClient = {
      key: cacheKey,
      client: createClient<Database>(url, key, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      }),
    };
  }
  return cachedPublicClient.client;
}'''
replace_once("src/lib/store-public-client.server.ts", old_client, new_client)

# cache headers
headers_path = ROOT / "public/_headers"
headers_path.parent.mkdir(parents=True, exist_ok=True)
headers_path.write_text(
    "# Vite emits content-hashed files under /assets — safe to cache forever.\n"
    "/assets/*\n"
    "  Cache-Control: public, max-age=31536000, immutable\n",
    encoding="utf-8",
)
print("wrote public/_headers")

# optimize images
from PIL import Image

logo_path = ROOT / "src/assets/ilwir-sports-logo.png"
logo = Image.open(logo_path).convert("RGBA")
logo_small = logo.resize((768, 512), Image.LANCZOS)
logo_q = logo_small.quantize(colors=256, method=Image.FASTOCTREE, dither=Image.FLOYDSTEINBERG)
logo_q.save(logo_path, format="PNG", optimize=True)
logo_q.convert("RGBA").save(
    ROOT / "src/assets/ilwir-sports-logo.webp", format="WEBP", lossless=True, method=6
)
print("logo png bytes:", os.path.getsize(logo_path), "webp bytes:", os.path.getsize(ROOT / "src/assets/ilwir-sports-logo.webp"))
if os.path.getsize(logo_path) > 200_000:
    raise SystemExit("logo optimization did not shrink the PNG enough")

stadium_path = ROOT / "src/assets/auth-stadium.jpg"
stadium = Image.open(stadium_path).convert("RGB")
w = 720
h = round(stadium.height * w / stadium.width)
stadium_small = stadium.resize((w, h), Image.LANCZOS)
stadium_small.save(ROOT / "src/assets/auth-stadium.webp", format="WEBP", quality=70, method=6)
print("stadium webp bytes:", os.path.getsize(ROOT / "src/assets/auth-stadium.webp"))

print("ALL PATCHES APPLIED")
