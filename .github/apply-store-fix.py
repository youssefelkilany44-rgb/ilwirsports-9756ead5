import pathlib

def apply(s, reps):
    for old, new in reps:
        c = s.count(old)
        assert c == 1, (c, old[:80])
        s = s.replace(old, new)
    return s

p = pathlib.Path("src/components/store/Storefront.tsx")
s = p.read_text()
s = apply(s, [
    ('import { sortStorefrontDisplayItems, type StorefrontSort } from "./storefront-discovery";',
     'import { sortStorefrontDisplayItems, storefrontDropItems, type StorefrontSort } from "./storefront-discovery";'),
    ('  const dropProducts = physical.slice(0, 6);',
     '  // The fallback hero features one product in a full banner; repeating that\n  // same product as the first tile directly below read as a duplicate card in\n  // the 24 Dec mobile QA (7 tiles for 6 products). Keep the rail distinct from\n  // the hero; an authored hero picks its own product, so only the fallback\n  // hero product is skipped.\n  const fallbackHeroId = !hasAuthoredHero && heroProduct ? heroProduct.id : null;\n  const dropProducts = storefrontDropItems(physical, fallbackHeroId);'),
    ('      ) : (\n        <div className="mt-3 grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 px-5">\n          {dropProducts.map((p, i) => (',
     '      ) : dropProducts.length === 0 ? null : (\n        <div className="mt-3 grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 px-5">\n          {dropProducts.map((p, i) => ('),
    ('    await addVariant({\n      variantId: variant.id,\n      slug: p.slug,\n      fromRect,\n      imageUrl: img || null,\n      placement: "grid",\n      productId: p.id,\n    });',
     '    await addVariant({\n      variantId: variant.id,\n      slug: p.slug,\n      fromRect,\n      imageUrl: img || null,\n      placement: "grid",\n      productId: p.id,\n      // The grid quick-add used to pass no price/title, so a guest saved bag\n      // line showed RM 0.00 and a blank name until checkout re-read the\n      // variant. Send the same snapshot the PDP sends.\n      itemName: p.title,\n      price: (variant.price_cents ?? p.price_cents ?? 0) / 100,\n      currency: p.currency ?? "MYR",\n    });'),
])
p.write_text(s)

d = pathlib.Path("src/components/store/storefront-discovery.ts")
t = d.read_text()
assert "storefrontDropItems" not in t
t += '''

/**
 * Products for "The Drop" rail. The fallback hero banner already features one
 * product in full, so repeating it as the first tile directly below read as a
 * duplicate card in the 24 Dec mobile QA (7 tiles for 6 products). An authored
 * hero chooses its own product, so pass heroId null there.
 */
export function storefrontDropItems<T extends { id: string }>(
  items: readonly T[],
  heroId: string | null,
  limit = 6,
): T[] {
  return items.filter((item) => item.id !== heroId).slice(0, limit);
}
'''
d.write_text(t)

import os
os.remove(".github/apply-store-fix.py")
os.remove(".github/workflows/tmp-apply-store-fix.yml")
print("applied OK")
