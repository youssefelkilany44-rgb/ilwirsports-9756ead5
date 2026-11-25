vi.mock("@/lib/store/visual-template.loader", () => ({
  loadEntityTemplate: async () => null,
  loadProductTemplate: async () => null,
}));
vi.mock("@/lib/store/store-navigation.loader", () => ({
  loadStoreNavigation: async () => ({
    revision: null,
    navigation: { header: [], footer: [] },
    checkedAt: 0,
  }),
}));
/**
 * Phase D v5 (2026-10-11, reproduced live in a signed-in Chrome): arriving on
 * /product/qa-ramadan-training-plan from the store showed "Piece unavailable —
 * This piece is no longer available" for a LIVE, purchasable product, with no
 * buy button. The console showed "[error-reporter] backend unavailable".
 *
 * Root cause: the route's SEO loader turned ANY failure (6 s deadline, backend
 * hiccup) into `null`, and `null` rendered ProductUnavailable + noindex. A
 * failed read was shown as absence (the recurring ILWIR bug class). Only a
 * product that really does not exist may render "unavailable"; a degraded SEO
 * read must still mount the PDP, whose own query has retry + an error state.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";

const seo = vi.hoisted(() => ({ impl: (async () => null) as () => Promise<unknown> }));

vi.mock("@/lib/store-public.functions", () => ({
  getProductSeo: vi.fn(() => seo.impl()),
}));
const prod = vi.hoisted(() => ({
  getProduct: vi.fn(async () => ({
    product: { id: "p1", slug: "qa-ramadan-training-plan" },
    reviews: [],
    related: [],
  })),
}));
vi.mock("@/lib/store.functions", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getProduct: prod.getProduct,
}));

import { Route, SEO_DEGRADED, isSeoDegraded } from "@/routes/_tabs.product.$slug";

const loader = (Route as unknown as { options: { loader: (a: unknown) => Promise<unknown> } })
  .options.loader;
const head = (
  Route as unknown as { options: { head: (a: unknown) => { meta: Array<Record<string, string>> } } }
).options.head;
const run = () => loader({ params: { slug: "qa-ramadan-training-plan" } });

describe("PDP: a failed SEO read is not 'product unavailable'", () => {
  beforeEach(() => vi.clearAllMocks());

  it("a backend error degrades to the DEGRADED sentinel, not null", async () => {
    seo.impl = async () => {
      throw new Error("backend unavailable");
    };
    const out = (await run()) as { seo: unknown };
    expect(out).not.toBeNull();
    expect(isSeoDegraded(out.seo)).toBe(true);
  });

  it("a degraded read does not emit noindex or the 'Unavailable' title", () => {
    const h = head({
      params: { slug: "qa-ramadan-training-plan" },
      loaderData: { seo: SEO_DEGRADED },
    });
    const flat = JSON.stringify(h.meta);
    expect(flat).not.toMatch(/noindex/);
    expect(flat).not.toMatch(/Unavailable/);
  });

  it.each([
    ["degraded", SEO_DEGRADED],
    ["not found", null],
  ])("retains a complete safe branded social image when SEO is %s", (_name, value) => {
    const { meta } = head({
      params: { slug: "fixture-product" },
      loaderData: { seo: value },
    });
    const content = (key: string) =>
      meta.find((entry) => entry.property === key || entry.name === key)?.content;
    expect(content("og:image")).toBe("https://ilwirsports.app/og-default.jpg");
    expect(content("og:image:secure_url")).toBe(content("og:image"));
    expect(content("twitter:image")).toBe(content("og:image"));
    expect(content("og:image:type")).toBe("image/jpeg");
    expect(content("og:image:alt")).toBe("ILWIR SPORTS");
    expect(content("twitter:card")).toBe("summary_large_image");
    expect(content("og:image:width")).toBeUndefined();
    expect(content("og:image:height")).toBeUndefined();
  });

  // Live 2026-10-11: tapping a product left the store screen up 3.9-5.6 s
  // because in-app navigation waited on this SEO-only read (6 s deadline). In
  // the browser the read is capped short; the PDP loads the product itself.
  it("in the browser a slow SEO read degrades within ~1 s, not 6 s", async () => {
    seo.impl = () => new Promise((r) => setTimeout(() => r({ title: "late" }), 3000));
    const t0 = Date.now();
    const out = (await run()) as { seo: unknown };
    expect(isSeoDegraded(out.seo)).toBe(true);
    expect(Date.now() - t0).toBeLessThan(1500);
  });

  // Live 2026-10-12: after the 800 ms cap the product read only STARTED when
  // the PDP mounted (+1.9 s server) -> buy button at ~3.1 s. In the browser the
  // loader starts the product read in parallel with the SEO read.
  it("in the browser the product read starts immediately, in parallel with SEO", async () => {
    seo.impl = () => new Promise((r) => setTimeout(() => r({ title: "late" }), 3000));
    const prefetchQuery = vi.fn(async () => {});
    const p = loader({
      params: { slug: "qa-ramadan-training-plan" },
      context: { queryClient: { prefetchQuery } },
    });
    expect(prefetchQuery).toHaveBeenCalledTimes(1);
    const opts = (prefetchQuery.mock.calls[0] as unknown[])[0] as {
      queryKey: unknown[];
      queryFn: () => Promise<unknown>;
    };
    expect(opts.queryKey).toEqual(["storefront", "live", "product", "qa-ramadan-training-plan"]);
    await opts.queryFn();
    expect(prod.getProduct).toHaveBeenCalledWith({ data: { slug: "qa-ramadan-training-plan" } });
    await p;
  });

  // NEGATIVE CONTROL: a product that truly does not exist still resolves to
  // null -> "unavailable" + noindex.
  it("a real not-found (no row) still returns null and noindex", async () => {
    seo.impl = async () => null;
    const out = (await run()) as { seo: unknown };
    expect(out.seo).toBeNull();
    const h = head({ params: { slug: "nope" }, loaderData: { seo: null } });
    expect(JSON.stringify(h.meta)).toMatch(/noindex/);
  });
});
