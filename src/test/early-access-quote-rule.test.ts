/**
 * The commerce quote must gate early access through the same rule the storefront
 * shows. Before 2026-12-17 it refused only tier "free", so a paid tier could buy
 * from the moment the window was set and the countdown on the page contradicted
 * what the quote would accept.
 *
 * Source assertion on purpose: the quote is a server function bound to Supabase,
 * so the thing worth pinning is that it calls the shared helper rather than
 * re-deriving the rule inline.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(resolve(process.cwd(), "src/lib/commerce-quote.server.ts"), "utf8");

describe("commerce quote early-access gate", () => {
  it("imports the shared window helper", () => {
    expect(src).toContain('import { earlyAccessOpensAt } from "@/lib/membership-perks"');
  });

  it("refuses a line until the caller's own window opens", () => {
    expect(src).toMatch(/earlyAccessOpensAt\(product\.early_access_until, tier\)/);
    expect(src).toContain("QUOTE_MEMBERSHIP_REQUIRED");
  });

  it("no longer gates on the free tier alone", () => {
    expect(src).not.toContain('tier === "free" && product.early_access_until');
  });
});
