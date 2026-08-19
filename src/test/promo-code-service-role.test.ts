/**
 * Guard: promo codes MUST be resolved via `supabaseAdmin` (service_role), never
 * the user-scoped client. Migration 20260629152448 dropped the authenticated
 * SELECT policy on `discount_codes` (anti-enumeration), so a user client reads
 * null and EVERY promo returns "not recognised" (confirmed live on ilwirsports.app
 * via TestSprite: TSTBOT10 rejected despite being published). The server looks up
 * only the exact code the user typed and re-checks published/window/usage.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

describe("promo code resolution stays server-role", () => {
  it("every discount_codes read in orders.functions uses supabaseAdmin", () => {
    const src = readFileSync(
      join(process.cwd(), "src/lib/orders.functions.ts"),
      "utf8",
    );
    const re = /(\w+)\s*\n?\s*\.from\(\s*["']discount_codes["']\s*\)/g;
    const clients = [...src.matchAll(re)].map((m) => m[1]);
    expect(clients.length).toBeGreaterThan(0); // sanity: the read exists
    expect(clients.every((c) => c === "supabaseAdmin"), `found: ${clients.join(", ")}`).toBe(true);
  });
});
