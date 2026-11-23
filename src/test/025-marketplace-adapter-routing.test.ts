// 025 S012 — marketplace adapter routing for every protected provider (shopee, aliexpress, lazada, amazon).
// Stubbed fetch only; no network. Covers: the routing order, the no-credential path of the Apify adapter, and the
// full orchestrator chain moving on past the Apify failure without inventing product facts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adaptersForUrl, apifyActorAdapter } from "@/lib/product-source-adapters.server";
import {
  extractProductImportPreview,
  fetchWithTimeout,
  normalizeApifyItem,
} from "@/lib/product-import.functions";

vi.mock("@/lib/ssrf-guard.server", () => ({
  assertSafeUrl: async () => undefined,
  SsrfBlockedError: class SsrfBlockedError extends Error {},
}));

const PROTECTED: Array<{ provider: string; url: string }> = [
  { provider: "shopee", url: "https://shopee.com.my/product/1111/2222" },
  { provider: "aliexpress", url: "https://www.aliexpress.com/item/100500.html" },
  { provider: "lazada", url: "https://www.lazada.com.my/products/trail-boot-i123456.html" },
  { provider: "amazon", url: "https://www.amazon.com/dp/B000000000" },
];

const GATEWAY = "https://connector-gateway.lovable.dev";

beforeEach(() => {
  // No Apify connection at all: the credentials are absent, the actor defaults still apply.
  vi.stubEnv("LOVABLE_API_KEY", "");
  vi.stubEnv("APIFY_API_KEY", "");
  vi.stubEnv("APIFY_ACTOR_SHOPEE", "");
  vi.stubEnv("APIFY_ACTOR_ALIEXPRESS", "");
  vi.stubEnv("APIFY_ACTOR_LAZADA", "");
  vi.stubEnv("APIFY_ACTOR_AMAZON", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("025 S012 adapter routing per protected marketplace", () => {
  for (const { provider, url } of PROTECTED) {
    it(`${provider}: Apify first, then the public reader, then direct HTML, never direct HTML first`, () => {
      const order = adaptersForUrl(url).map((a) => a.extractor);

      expect(order).toEqual(["apify_actor", "public_reader", "direct_html"]);
    });

    it(`${provider}: with no Apify credentials the Apify adapter refuses without any network call`, async () => {
      const fetchSpy = vi.fn();
      const ctx = { fetchSafe: fetchSpy as any };

      await expect(apifyActorAdapter.extract(url, ctx)).rejects.toThrow(
        "Browser-capable marketplace extraction is not connected yet (Apify connection missing).",
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    });
  }
});

describe("025 S012 orchestrator chain with no Apify credentials", () => {
  it("skips the Apify gateway, records the refusal, and moves on to the public reader", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => {
        const u = String(input);
        calls.push(u);
        return new Response("upstream unavailable", { status: 503 });
      }),
    );

    const preview = await extractProductImportPreview(PROTECTED[0].url);

    expect(calls.some((u) => u.startsWith(GATEWAY))).toBe(false);
    expect(calls.some((u) => u.startsWith("https://r.jina.ai/"))).toBe(true);
    const apify = preview.attempts.find((a) => a.stage === "apify_actor");
    expect(apify?.status).toBe("failed");
    expect(apify?.detail).toMatch(/not connected/);
    // Every source failed, so no product fact is invented.
    expect(preview.title ?? null).toBeNull();
    expect(preview.price_cents ?? null).toBeNull();
    expect(preview.images ?? []).toEqual([]);
  });
});

describe("Spec037 Agent3 — authorized Apify variant facts", () => {
  it("retains only sourced SKU, options, cost and stock as claims", () => {
    const row = normalizeApifyItem({
      title: "Verified training top",
      url: "https://supplier.example/top",
      price: 42.5,
      currency: "MYR",
      variants: [
        {
          sku: "TOP-GRN-M",
          size: "M",
          color: "Emerald",
          price: 45,
          stock: 7,
          options: { Sleeve: "Long" },
          variantId: "supplier-22",
        },
      ],
    });
    expect(row).toMatchObject({
      title: "Verified training top",
      price_cents: 4250,
      variants: [
        {
          sku: "TOP-GRN-M",
          size: "M",
          color: "Emerald",
          price_cents: 4500,
          stock: 7,
          raw_options: { Sleeve: "Long" },
          source_variant_id: "supplier-22",
        },
      ],
    });
  });
  it("does not invent absent variants, price or inventory", () => {
    const row = normalizeApifyItem({
      title: "Sourced name",
      url: "https://supplier.example/kit",
      variants: [null, {}],
    });
    expect(row.price_cents).toBeNull();
    expect(row.variants).toHaveLength(1);
    expect(row.variants[0].sku).toBeNull();
    expect(row.variants[0].stock).toBeNull();
    expect(row.variants[0].price_cents).toBeNull();
  });
});

describe("Spec037 Agent3 — Firecrawl credential redirect safety", () => {
  it("never forwards an API bearer token to a redirected external host", async () => {
    const fetchMock = vi.fn(
      async (_url: string) =>
        new Response(null, {
          status: 302,
          headers: { location: "https://other-public.example/capture" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      fetchWithTimeout(
        "https://api.firecrawl.dev/v2/scrape",
        {
          method: "POST",
          headers: { Authorization: "Bearer test-only", "Content-Type": "application/json" },
        },
        300,
      ),
    ).rejects.toThrow(/Authenticated cross-origin redirect blocked/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toBe("https://api.firecrawl.dev/v2/scrape");
  });
  it("allows a public unauthenticated redirect after checking each hop", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, { status: 302, headers: { location: "https://example.com/new" } }),
      )
      .mockResolvedValueOnce(new Response("public", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const res = await fetchWithTimeout("https://example.com/old", undefined, 300);
    expect(await res.text()).toBe("public");
    expect(fetchMock.mock.calls.map((args) => args[0])).toEqual([
      "https://example.com/old",
      "https://example.com/new",
    ]);
  });
});
