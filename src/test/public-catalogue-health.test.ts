import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { probePublicCatalogue } from "@/lib/store-health.server";

/**
 * This is the check nobody had written.
 *
 * From migration 20260815072840 until 2026-09-07 the products SELECT policy was
 * `TO authenticated`, so every guest and every crawler was served an empty shop.
 * Nothing caught it: the build passed, the unit gates were green, `/store`
 * returned HTTP 200, and the sitemap — built with the service role — went on
 * advertising four product URLs. RLS filters silently, and an empty shop and a
 * working shop look identical from inside the application.
 *
 * The only question that would have caught it is the one this asks: what does
 * the publishable key see? The tests below drive the probe with a fake fetch,
 * so the exact production failure can be reproduced without waiting for it.
 */

const ENV = { SUPABASE_URL: "https://db.test", SUPABASE_PUBLISHABLE_KEY: "anon-key" };

type Reply = { status: number; count?: number | null; body?: string };

/** A fetch that answers per REST path, and records what was asked. */
function fakeFetch(replies: Record<string, Reply>) {
  const calls: { url: string; apikey: string | null; prefer: string | null }[] = [];
  const impl = vi.fn(async (input: any, init: any) => {
    const url = String(input);
    const table = url.split("/rest/v1/")[1]?.split("?")[0] ?? "";
    const reply = replies[table] ?? { status: 404 };
    calls.push({
      url,
      apikey: init?.headers?.apikey ?? null,
      prefer: init?.headers?.Prefer ?? null,
    });
    return {
      ok: reply.status >= 200 && reply.status < 300,
      status: reply.status,
      headers: {
        get: (name: string) =>
          name.toLowerCase() === "content-range"
            ? `0-0/${reply.count === null || reply.count === undefined ? "*" : reply.count}`
            : null,
      },
      text: async () => reply.body ?? "",
    } as any;
  });
  return { impl, calls };
}

afterEach(() => vi.unstubAllGlobals());

const HEALTHY = {
  store_public_products: { status: 200, count: 4 },
  store_public_product_variants: { status: 200, count: 12 },
  products: { status: 401, body: '{"code":"42501","message":"permission denied"}' },
};

describe("what a logged-out visitor sees", () => {
  it("passes when the shop is visible and the private table is not", async () => {
    const { impl } = fakeFetch(HEALTHY);
    vi.stubGlobal("fetch", impl);
    const health = await probePublicCatalogue(ENV);
    expect(health.ok).toBe(true);
    expect(health.checks.every((c) => c.pass)).toBe(true);
    expect(health.summary).toContain("can see the shop");
  });

  it("reports bounded HTTP 206 public reads with the exact catalogue counts", async () => {
    const { impl } = fakeFetch({
      ...HEALTHY,
      store_public_products: { status: 206, count: 6 },
      store_public_product_variants: { status: 206, count: 35 },
    });
    vi.stubGlobal("fetch", impl);
    const health = await probePublicCatalogue(ENV);
    expect(health.ok).toBe(true);
    expect(health.checks[0].actual).toContain("HTTP 206, 6 products");
    expect(health.checks[1].actual).toContain("HTTP 206, 35 variants");
    expect(health.checks[0].expected).toContain("200/206");
  });

  it("fails safely when public HTTP 206 lacks a reliable total count", async () => {
    const { impl } = fakeFetch({
      ...HEALTHY,
      store_public_products: { status: 206, count: null },
    });
    vi.stubGlobal("fetch", impl);
    const health = await probePublicCatalogue(ENV);
    expect(health.ok).toBe(false);
    expect(health.checks[0].actual).toContain("unknown products");
    expect(health.summary).not.toContain("EMPTY for guests");
  });

  it("identifies a raw-table HTTP 206 with rows as readable, not permission denied", async () => {
    const { impl } = fakeFetch({
      ...HEALTHY,
      products: { status: 206, count: 3 },
    });
    vi.stubGlobal("fetch", impl);
    const health = await probePublicCatalogue(ENV);
    expect(health.ok).toBe(false);
    const control = health.checks.find((c) => c.name.includes("denied"));
    expect(control?.actual).toContain("HTTP 206 and 3 rows");
    expect(control?.actual).toContain("READABLE");
  });

  it("REPRODUCES the outage: 200 with no rows", async () => {
    // The exact production shape, measured 2026-09-07:
    //   GET /rest/v1/products -> 200 []
    // Not an error. Not a 404. A successful response with nothing in it.
    const { impl } = fakeFetch({
      ...HEALTHY,
      store_public_products: { status: 200, count: 0 },
      store_public_product_variants: { status: 200, count: 0 },
    });
    vi.stubGlobal("fetch", impl);
    const health = await probePublicCatalogue(ENV);
    expect(health.ok).toBe(false);
    expect(health.summary).toContain("EMPTY");
    expect(health.summary).toContain("does not raise an error");
  });

  it("FAILS when the raw table is readable, even though the shop looks fine", async () => {
    // The control that makes the other two mean something. Without it, a
    // boundary that had been dropped entirely would report perfect health.
    const { impl } = fakeFetch({ ...HEALTHY, products: { status: 200, count: 12 } });
    vi.stubGlobal("fetch", impl);
    const health = await probePublicCatalogue(ENV);
    expect(health.ok).toBe(false);
    const control = health.checks.find((c) => c.name.includes("denied"));
    expect(control?.pass).toBe(false);
    expect(control?.actual).toContain("READABLE");
    expect(control?.actual).toContain("12 rows");
  });

  it("distinguishes a real leak from a grant that RLS happens to be hiding", async () => {
    // Measured live on 2026-09-07: GET /rest/v1/products -> 200 with 0 rows.
    // Both fail, and they fail for different reasons; saying "the raw table is
    // readable" about an empty response would be a claim the response does not
    // support.
    const { impl } = fakeFetch({ ...HEALTHY, products: { status: 200, count: 0 } });
    vi.stubGlobal("fetch", impl);
    const health = await probePublicCatalogue(ENV);
    const control = health.checks.find((c) => c.name.includes("denied"));
    expect(control?.pass).toBe(false);
    expect(control?.actual).toContain("the grant is still in place");
    expect(control?.actual).not.toContain("READABLE");
  });

  it("does not call a shop with visible products but no readable variants healthy", async () => {
    // A PDP with no variants has no price and no Buy button.
    const { impl } = fakeFetch({
      ...HEALTHY,
      store_public_product_variants: { status: 401, body: '{"code":"42501"}' },
    });
    vi.stubGlobal("fetch", impl);
    const health = await probePublicCatalogue(ENV);
    expect(health.ok).toBe(false);
  });

  it("asks with the publishable key and requests an exact count", async () => {
    // The count is what separates "200 with no rows" from "no rows exist".
    const { impl, calls } = fakeFetch(HEALTHY);
    vi.stubGlobal("fetch", impl);
    await probePublicCatalogue(ENV);
    expect(calls).toHaveLength(3);
    for (const call of calls) {
      expect(call.apikey).toBe("anon-key");
      expect(call.prefer).toBe("count=exact");
    }
  });

  it("says it could not check, rather than reporting health, when unconfigured", async () => {
    const health = await probePublicCatalogue({});
    expect(health.ok).toBe(false);
    expect(health.checks).toEqual([]);
    expect(health.summary).toContain("Cannot check");
  });

  it("survives a network failure without claiming the shop is fine", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("ECONNRESET");
      }),
    );
    const health = await probePublicCatalogue(ENV);
    expect(health.ok).toBe(false);
  });

  it("never returns the key it used", async () => {
    const { impl } = fakeFetch(HEALTHY);
    vi.stubGlobal("fetch", impl);
    const health = await probePublicCatalogue(ENV);
    expect(JSON.stringify(health)).not.toContain("anon-key");
  });
});

describe("it is on the page, and it is gated", () => {
  const server = readFileSync("src/lib/store-admin.functions.ts", "utf8");
  const shell = readFileSync("src/routes/admin.store.tsx", "utf8");

  it("requires an admin", () => {
    const fn = server.slice(
      server.indexOf("export const checkPublicCatalogueHealth"),
      server.indexOf("export const checkPublicCatalogueHealth") + 700,
    );
    expect(fn).toContain("requireSupabaseAuth");
    expect(fn).toContain("await assertAdmin(supabase, userId)");
  });

  it("sits under the money, which is what it explains", () => {
    expect(shell).toContain("<PublicCatalogueHealthCard />");
    expect(shell.indexOf("<StoreTodayStrip />")).toBeLessThan(
      shell.indexOf("<PublicCatalogueHealthCard />"),
    );
  });
});
