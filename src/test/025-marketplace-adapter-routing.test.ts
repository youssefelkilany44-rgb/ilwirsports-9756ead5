// 025 S012 — marketplace adapter routing for every protected provider (shopee, aliexpress, lazada, amazon).
// Stubbed fetch only; no network. Covers: the routing order, the no-credential path of the Apify adapter, and the
// full orchestrator chain moving on past the Apify failure without inventing product facts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adaptersForUrl, apifyActorAdapter } from "@/lib/product-source-adapters.server";
import { extractProductImportPreview } from "@/lib/product-import.functions";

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
