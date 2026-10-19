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

type Read = { file: string; line: number; table: string; receiver: string };

/**
 * Which VARIABLE performs the read, and what was that variable bound to.
 *
 * Two earlier versions of this scan were wrong in opposite directions. The
 * first only flagged a read when it could see `const { supabase } = context`
 * within a few hundred characters, and missed cartSubtotalCents(supabase,
 * userId) entirely — the credential arrives there as a function PARAMETER. The
 * second treated anything without a nearby service client as a violation, and
 * reported sixteen false positives inside long MCP handlers where
 * `supabaseServiceRole()` was simply further up the function.
 *
 * Neither distance nor absence is the question. The question is what the
 * receiver was bound to, so that is what this resolves.
 */
const APPROVED_CLIENT =
  /supabaseAdmin|supabaseServiceRole|getPublicStoreClient|createServiceClient|serverOfferClient/;

/** The identifier immediately left of `.from(`, through casts and parens. */
function receiverOf(source: string, at: number): string {
  let i = at - 1;
  for (;;) {
    while (i >= 0 && /\s/.test(source[i])) i -= 1;
    if (i >= 0 && source[i] === ")") {
      // `(x as any).from(` / `(await y()).from(` — step over the group.
      let depth = 0;
      while (i >= 0) {
        if (source[i] === ")") depth += 1;
        else if (source[i] === "(") {
          depth -= 1;
          if (depth === 0) break;
        }
        i -= 1;
      }
      const inner = source.slice(i + 1, at - 1);
      const named = inner.match(/([A-Za-z_$][\w$]*)\s*(?:as\s+\w+)?\s*$/) ?? inner.match(/([A-Za-z_$][\w$]*)/);
      return named?.[1] ?? "";
    }
    break;
  }
  const before = source.slice(Math.max(0, i - 80), i + 1);
  return before.match(/([A-Za-z_$][\w$]*)\s*$/)?.[1] ?? "";
}

/** Is this identifier bound to a service/public client anywhere in the file? */
function isApprovedBinding(source: string, name: string): boolean {
  if (!name) return false;
  if (APPROVED_CLIENT.test(name)) return true;
  const patterns = [
    new RegExp(`(?:const|let|var)\\s+${name}\\s*(?::[^=]+)?=\\s*[^;\\n]*(?:${APPROVED_CLIENT.source})`),
    new RegExp(`\\{[^}]*\\b(?:supabaseAdmin|supabaseServiceRole)\\s*:\\s*${name}\\b[^}]*\\}`),
    new RegExp(`${name}\\s*=\\s*[^;\\n]*(?:${APPROVED_CLIENT.source})`),
  ];
  return patterns.some((re) => re.test(source));
}

/**
 * Comments describe the bug that was fixed, and quote the code that caused it.
 * Scanning them finds the explanation and calls it the defect. (This is the
 * third assertion in this repository to trip over its own documentation.)
 */
function statementsOf(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "))
    .split("\n")
    .map((line) => (line.trim().startsWith("//") ? "" : line))
    .join("\n");
}

/**
 * Modules that take a client as a parameter cannot prove their credential
 * locally. They are exempt from the binding scan ONLY when a named covering
 * test proves every production call site injects an approved client. An
 * exemption that points at nothing is a hole; an exemption without the
 * covering evidence markers is also a hole.
 */
const COVERED_ELSEWHERE: Record<
  string,
  { coveringTest: string; requiredEvidence: string[] }
> = {
  "src/lib/commerce-quote.server.ts": {
    coveringTest: "src/test/one-monetary-authority.test.ts",
    requiredEvidence: [
      "resolveCommerceQuote(supabaseAdmin",
      "resolveCommerceQuote(client, input, userId)",
    ],
  },
  // import-draft.ts reads/writes products through an injected `admin` param.
  // The covering test proves every production call injects supabaseAdmin and
  // rejects a caller-credential injection with an explicit negative control.
  "src/lib/import-draft.server.ts": {
    coveringTest: "src/test/import-draft-injection-contract.test.ts",
    requiredEvidence: [
      "persistImportDraft(supabaseAdmin",
      "NEGATIVE_CONTROL_CALLER_CREDENTIAL",
      'admin.from("products")',
    ],
  },
  // WEAKER EVIDENCE (source-text, not a runtime check). store-preview-quote.server.ts takes `client` as a
  // parameter; every caller in store-preview.functions.ts passes supabaseAdmin. store-preview-boundary.test.ts
  // checks the call-site text: it requires `resolveStorePreviewQuote(supabaseAdmin` and rejects any other first
  // argument. A new caller that passes a different client in another file would not be caught here.
  "src/lib/store-preview-quote.server.ts": {
    coveringTest: "src/test/store-preview-boundary.test.ts",
    requiredEvidence: ["resolveStorePreviewQuote(supabaseAdmin"],
  },
  // WEAKER EVIDENCE (source-text, not a runtime check). store-order-ops.server.ts reads `sb` from guardStore,
  // which returns supabaseServiceRole(). The scan cannot follow a destructured guard. mcp-full-control-1008.test.ts
  // only checks that the guard's return line and the `const { sb } = g;` destructure are present, so a future
  // change to another client in the same file would not be caught here. Owner review requested.
  "src/lib/store-order-ops.server.ts": {
    coveringTest: "src/test/mcp-full-control-1008.test.ts",
    requiredEvidence: ["sb: supabaseServiceRole() as any"],
  },
};

function callerCredentialReads(): Read[] {
  const found: Read[] = [];
  for (const file of walk("src")) {
    if (file in COVERED_ELSEWHERE) continue;
    const source = statementsOf(readFileSync(file, "utf8"));
    for (const table of REVOKED) {
      const needle = `.from("${table}")`;
      let cursor = 0;
      for (;;) {
        const at = source.indexOf(needle, cursor);
        if (at === -1) break;
        cursor = at + 1;
        const receiver = receiverOf(source, at);
        if (isApprovedBinding(source, receiver)) continue;
        found.push({
          file,
          line: source.slice(0, at).split("\n").length,
          table,
          receiver,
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
      offenders.map((o) => `${o.file}:${o.line} reads ${o.table} via \`${o.receiver}\``),
      "these will return 42501 for every signed-in customer once migration 20260907040000 is applied",
    ).toEqual([]);
  });

  it("NEGATIVE CONTROL: it rejects a caller client, destructured", () => {
    const sample = `const { supabase, userId } = context as any;\nawait supabase.from("products")`;
    const at = sample.indexOf('.from("products")');
    expect(isApprovedBinding(sample, receiverOf(sample, at))).toBe(false);
  });

  it("NEGATIVE CONTROL: and one that arrives as a function PARAMETER", () => {
    // cartSubtotalCents(supabase, userId) — the case a proximity scan misses,
    // because the credential is never destructured near the query.
    const sample = `async function cartSubtotalCents(supabase: any, userId: string) {\n  await supabase.from("products").select("id");\n}`;
    const at = sample.indexOf('.from("products")');
    expect(receiverOf(sample, at)).toBe("supabase");
    expect(isApprovedBinding(sample, receiverOf(sample, at))).toBe(false);
  });

  it("POSITIVE CONTROL: it accepts a service client bound far from the query", () => {
    // The case a proximity scan gets wrong in the other direction — sixteen
    // false positives inside long MCP handlers.
    const filler = "// ...\n".repeat(120);
    const sample = `const sb = supabaseServiceRole();\n${filler}await sb.from("products").select("id");`;
    const at = sample.indexOf('.from("products")');
    expect(receiverOf(sample, at)).toBe("sb");
    expect(isApprovedBinding(sample, receiverOf(sample, at))).toBe(true);
  });

  it("POSITIVE CONTROL: it sees through a cast and a rename", () => {
    const cast = `await (supabaseAdmin as any).from("products").select("id")`;
    expect(isApprovedBinding(cast, receiverOf(cast, cast.indexOf('.from("products")')))).toBe(true);
    const renamed = `const { supabaseAdmin: catalogue } = await import("x");\nawait catalogue.from("products").select("id")`;
    expect(
      isApprovedBinding(renamed, receiverOf(renamed, renamed.indexOf('.from("products")'))),
    ).toBe(true);
  });

  it("every named factory in the allowlist really returns a service client", () => {
    // The scan trusts these names. If one of them ever stopped returning the
    // service client, the whole check would go quietly green.
    const offers = readFileSync("src/lib/store-offers.functions.ts", "utf8");
    const factory = offers.slice(
      offers.indexOf("async function serverOfferClient"),
      offers.indexOf("async function serverOfferClient") + 300,
    );
    expect(factory).toContain("return supabaseAdmin");
    expect(offers).not.toContain("SUPABASE_PUBLISHABLE_KEY");
  });

  it("every exemption is not a hole: each covering test really covers it", () => {
    const entries = Object.entries(COVERED_ELSEWHERE);
    expect(entries.length, "exemptions must be explicit and countable").toBeGreaterThanOrEqual(2);
    for (const [modulePath, contract] of entries) {
      const covering = readFileSync(contract.coveringTest, "utf8");
      for (const marker of contract.requiredEvidence) {
        expect(
          covering,
          `${modulePath} exemption missing covering evidence ${JSON.stringify(marker)} in ${contract.coveringTest}`,
        ).toContain(marker);
      }
    }
  });

  it("and it is still looking at a real number of reads", () => {
    // The scan must not be passing because it stopped matching anything.
    let reads = 0;
    for (const file of walk("src")) {
      const source = readFileSync(file, "utf8");
      for (const table of REVOKED) {
        let cursor = 0;
        for (;;) {
          const at = source.indexOf(`.from("${table}")`, cursor);
          if (at === -1) break;
          cursor = at + 1;
          reads += 1;
        }
      }
    }
    expect(reads).toBeGreaterThan(50);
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

  it("the reward-code subtotal no longer reads 0 when the cart cannot be read", () => {
    // Returning 0 on a failed read tells a customer their basket is too small
    // to use a code they have genuinely earned.
    const orders = readFileSync("src/lib/orders.functions.ts", "utf8");
    const helper = orders.slice(
      orders.indexOf("async function cartSubtotalCents"),
      orders.indexOf("async function cartSubtotalCents") + 1600,
    );
    expect(helper).toContain("CART_SUBTOTAL_UNAVAILABLE");
    expect(helper).toContain("if (cartError) throw");
    expect(helper).toContain("if (itemsError) throw");
    // An empty cart is still legitimately zero.
    expect(helper).toContain("if (!cart?.id) return 0;");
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
    expect(picker.slice(0, 700)).toContain('await assertStorePermission(supabase, userId, "view")');
    const page = readFileSync("src/routes/admin.store.bundles.tsx", "utf8");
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
