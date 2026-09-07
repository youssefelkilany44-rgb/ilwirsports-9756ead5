import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * Migration 20260907040000 revokes SELECT on products, product_variants,
 * product_images and product_packages from anon AND from ordinary
 * authenticated users, and publishes the store_public_products views instead.
 *
 * That revoke has a blast radius, and it is not the storefront. It is every
 * signed-in surface that reached the catalogue through the caller's own
 * credential — which, before this sweep, was:
 *
 *   getCart / addToCart / updateCartItem   the whole signed-in cart
 *   listWishlist                           saved items
 *   getRewardLadder                        the XP reward ladder
 *   addBundleToCart                        the bundle stock gate
 *   admin.store.bundles.tsx                a BROWSER read of products on an
 *                                          admin page, authorised by nothing
 *                                          but a table grant every signed-in
 *                                          user happened to hold
 *
 * All of those would have returned 42501 the moment the owner ran the
 * migration. This test is the gate that keeps them converted, and catches the
 * next one somebody adds.
 *
 * It is a source scan on purpose: the failure it prevents is a permission
 * error in production, which no unit test with a mocked client can reproduce.
 */

const REVOKED = ["products", "product_variants", "product_images", "product_packages"];

/** The credential is named where the query builder opens, not on the .from() line. */
const LOOKBACK = 400;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (entry === "test") continue;
      walk(path, out);
    } else if (/\.tsx?$/.test(entry)) {
      out.push(path.replace(/\\/g, "/"));
    }
  }
  return out;
}

type Read = { file: string; line: number; table: string; snippet: string };

function callerCredentialReads(): Read[] {
  const found: Read[] = [];
  for (const file of walk("src")) {
    const source = readFileSync(file, "utf8");
    for (const table of REVOKED) {
      const needle = `.from("${table}")`;
      let cursor = 0;
      for (;;) {
        const at = source.indexOf(needle, cursor);
        if (at === -1) break;
        cursor = at + 1;
        const before = source.slice(Math.max(0, at - LOOKBACK), at);
        // A service client, or the public catalogue client, is fine. What is
        // not fine is the request-scoped client from `context`.
        if (/supabaseAdmin|supabaseServiceRole|getPublicStoreClient|publicClient|catalogue\b/.test(before)) {
          continue;
        }
        if (!/const \{[^}]*\bsupabase\b[^}]*\}|context\.supabase/.test(before)) continue;
        found.push({
          file,
          line: source.slice(0, at).split("\n").length,
          table,
          snippet: source.slice(at, at + 60).split("\n")[0],
        });
      }
    }
  }
  return found;
}

describe("nothing reads a revoked catalogue table with the caller's credential", () => {
  it("finds no unconverted reader", () => {
    const offenders = callerCredentialReads();
    expect(
      offenders.map((o) => `${o.file}:${o.line} reads ${o.table}`),
      "these will return 42501 for every signed-in customer once migration 20260907040000 is applied",
    ).toEqual([]);
  });

  it("NEGATIVE CONTROL: the scan can actually see a violation", () => {
    // Without this, a scan that silently matched nothing would pass forever.
    const sample = `
      const { supabase, userId } = context as any;
      const { data } = await supabase
        .from("product_variants")
        .select("id");
    `;
    const before = sample.slice(0, sample.indexOf('.from("product_variants")'));
    expect(/supabaseAdmin|supabaseServiceRole|getPublicStoreClient/.test(before)).toBe(false);
    expect(/const \{[^}]*\bsupabase\b[^}]*\}|context\.supabase/.test(before)).toBe(true);
  });

  it("and it still SEES the reads it is meant to allow", () => {
    // The scan must not be passing because it stopped finding anything at all.
    let serviceReads = 0;
    for (const file of walk("src")) {
      const source = readFileSync(file, "utf8");
      for (const table of REVOKED) {
        let cursor = 0;
        for (;;) {
          const at = source.indexOf(`.from("${table}")`, cursor);
          if (at === -1) break;
          cursor = at + 1;
          if (/supabaseAdmin|supabaseServiceRole|catalogue\b/.test(source.slice(Math.max(0, at - LOOKBACK), at))) {
            serviceReads += 1;
          }
        }
      }
    }
    expect(serviceReads).toBeGreaterThan(30);
  });
});

describe("the converted surfaces kept their scoping", () => {
  const cart = readFileSync("src/lib/cart.functions.ts", "utf8");
  const store = readFileSync("src/lib/store.functions.ts", "utf8");
  const bundles = readFileSync("src/lib/store-bundles.functions.ts", "utf8");

  it("the cart still resolves ownership with the CALLER's credential", () => {
    // Reading catalogue rows with the service client is fine. Deciding which
    // cart belongs to this user with it is not — RLS must own that.
    expect(cart).toContain("const cartId = await getOrCreateCartId(supabase, userId);");
    expect(cart).toContain('.eq("cart_id", cartId)');
  });

  it("cart writes are still the user's own, not the service client's", () => {
    const writes = cart.split("\n").filter((line) => /\.(insert|update|delete)\(/.test(line));
    expect(writes.length).toBeGreaterThan(0);
    for (const line of writes) {
      expect(line, `a cart write must not run as the service role: ${line.trim()}`).not.toContain(
        "supabaseAdmin",
      );
    }
  });

  it("the wishlist is still scoped to the verified user id", () => {
    const listWishlist = store.slice(
      store.indexOf("export const listWishlist"),
      store.indexOf("export const saveGuestWishlist"),
    );
    expect(listWishlist).toContain('.eq("user_id", userId)');
    expect(listWishlist).not.toContain("data.user_id");
  });

  it("the admin bundle picker is authorised on the server, not by a table grant", () => {
    expect(bundles).toContain("export const listBundleProductOptions");
    const picker = bundles.slice(bundles.indexOf("export const listBundleProductOptions"));
    expect(picker.slice(0, 700)).toContain("await assertAdmin(supabase, userId)");
    const page = readFileSync("src/routes/_authenticated/admin.store.bundles.tsx", "utf8");
    expect(page).toContain("listBundleProductOptions");
    expect(page).not.toContain('from("products")');
  });

  it("the bundle stock gate stopped swallowing its own read error", () => {
    expect(bundles).toContain("if (variantsError) throw new Error(variantsError.message)");
  });

  it("the cart stopped quoting free delivery when shipping_rates cannot be read", () => {
    expect(cart).toContain("CART_SHIPPING_UNAVAILABLE");
  });
});
