import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

/**
 * ONE MONETARY AUTHORITY.
 *
 *   PDP price = cart quote = checkout quote = order snapshot
 *             = provider request = ledger = refund basis
 *
 * The arithmetic itself is proven in commerce-quote.test.ts, down to the exact
 * RM212.63 basket. What is proven here is that nothing computes money in
 * PARALLEL with that engine — because a second calculator does not announce
 * itself; it just disagrees, quietly, later.
 *
 * Two real ones were found on 2026-09-07:
 *
 *  1. The quote PREVIEW read the catalogue with the caller's own credential
 *     while createQuotedOrder re-resolved the same quote with the service role
 *     and rejected any hash mismatch. Two different views of the catalogue
 *     feeding one hash comparison. The guest half could not work at all: anon
 *     has returned zero rows from products/product_variants in production since
 *     migration 20260815072840, and shipping_rates is not granted to anon
 *     (measured: 401, 42501), so a guest quote could only raise
 *     QUOTE_ITEMS_UNAVAILABLE or QUOTE_READ_FAILED:shipping.
 *
 *  2. The preview cart computed shipping in the browser as
 *     `subtotal >= 25000 ? 0 : 1000` — the RM10 / free-over-RM250 policy frozen
 *     into a component, where no change to shipping_rates could ever reach it.
 */

/**
 * Comments explain the bug they replaced, so an assertion against raw file text
 * matches its own explanation. Strip comments before asserting absence.
 */
function code(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"))
    .join("\n");
}

const quoteFunctions = readFileSync("src/lib/commerce-quote.functions.ts", "utf8");
const orderWriter = readFileSync("src/lib/commerce-order.server.ts", "utf8");
const previewFunctions = readFileSync("src/lib/store-preview.functions.ts", "utf8");
const cart = code("src/components/store/Cart.tsx");
const cartRaw = readFileSync("src/components/store/Cart.tsx", "utf8");

describe("the preview quote and the order quote read the same data", () => {
  it("both quote entry points resolve with the service client", () => {
    const entries = quoteFunctions.split("export const").filter((block) => block.includes("resolveCommerceQuote("));
    expect(entries.length, "expected a signed-in and a guest quote entry point").toBe(2);
    for (const entry of entries) {
      expect(entry).toContain("resolveCommerceQuote(supabaseAdmin");
    }
  });

  it("the order writer resolves the same way, which is what makes the hash check meaningful", () => {
    expect(orderWriter).toContain("supabaseAdmin: client");
    expect(orderWriter).toContain("resolveCommerceQuote(client, input, userId)");
    // The comparison that only means something if both sides saw the same rows.
    expect(orderWriter).toContain("quote.quote_hash !== input.expected_quote_hash");
  });

  it("no quote path reads the catalogue through the caller's own credential", () => {
    expect(quoteFunctions).not.toContain("getPublicStoreClient");
    expect(quoteFunctions).not.toMatch(/resolveCommerceQuote\(\s*supabase\s*,/);
  });

  it("still takes the customer's identity from verified auth, never from the body", () => {
    // The service client bypasses RLS, so the userId it is handed has to be the
    // one the middleware verified — never a field in the request.
    expect(quoteFunctions).toContain("requireSupabaseAuth");
    expect(quoteFunctions).toContain("const { userId } = context");
    expect(quoteFunctions).toMatch(/resolveCommerceQuote\(supabaseAdmin, data, null\)/);
    const schema = quoteFunctions.slice(
      quoteFunctions.indexOf("CommerceQuoteRequestSchema"),
      quoteFunctions.indexOf("export const getCommerceQuote"),
    );
    expect(schema).not.toContain("user_id");
  });
});

describe("shipping has one source, and it is the database", () => {
  it("the preview cart no longer carries its own shipping policy", () => {
    expect(cart).not.toContain("subtotal >= 25000 ? 0 : 1000");
    // NEGATIVE CONTROL: any hardcoded free-shipping threshold in the cart.
    expect(cart).not.toMatch(/>=\s*25000/);
    expect(cartRaw).toContain("raw?.shipping_cents");
  });

  it("the preview server reads shipping_rates, the same row the quote engine reads", () => {
    const previewCart = previewFunctions.slice(
      previewFunctions.indexOf("export const getPreviewCart"),
      previewFunctions.indexOf("export const addPreviewCartItem"),
    );
    expect(previewCart).toContain('.from("shipping_rates")');
    expect(previewCart).toContain("free_above_cents");
    const engine = readFileSync("src/lib/commerce-quote.server.ts", "utf8");
    expect(engine).toContain('.from("shipping_rates")');
  });

  it("a missing shipping rate fails loudly instead of quoting RM0 delivery", () => {
    const previewCart = previewFunctions.slice(
      previewFunctions.indexOf("export const getPreviewCart"),
      previewFunctions.indexOf("export const addPreviewCartItem"),
    );
    expect(previewCart).toContain("PREVIEW_SHIPPING_UNAVAILABLE");
    expect(previewCart).toMatch(/if \(rateError\) throw/);
    expect(previewCart).toMatch(/if \(!rate\) throw/);
  });

  it("a digital-only preview basket is not charged delivery", () => {
    const previewCart = previewFunctions.slice(
      previewFunctions.indexOf("export const getPreviewCart"),
      previewFunctions.indexOf("export const addPreviewCartItem"),
    );
    // product_kind was projected but never mapped, so every preview line looked
    // physical to the caller.
    expect(previewCart).toContain('kind: (product?.product_kind as "physical" | "power_up"');
    expect(previewCart).toMatch(/const physical = items\.some\([\s\S]{0,60}kind !== "power_up"\)/);
    expect(previewCart).toContain("if (physical && subtotal > 0)");
  });
});
