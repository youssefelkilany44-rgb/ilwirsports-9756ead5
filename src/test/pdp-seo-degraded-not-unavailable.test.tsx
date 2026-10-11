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

import { Route, SEO_DEGRADED, isSeoDegraded } from "@/routes/_tabs.product.$slug";

const loader = (Route as unknown as { options: { loader: (a: unknown) => Promise<unknown> } }).options.loader;
const head = (Route as unknown as { options: { head: (a: unknown) => { meta: Array<Record<string, string>> } } }).options.head;
const run = () => loader({ params: { slug: "qa-ramadan-training-plan" } });

describe("PDP: a failed SEO read is not 'product unavailable'", () => {
  beforeEach(() => vi.clearAllMocks());

  it("a backend error degrades to the DEGRADED sentinel, not null", async () => {
    seo.impl = async () => { throw new Error("backend unavailable"); };
    const out = await run();
    expect(out).not.toBeNull();
    expect(isSeoDegraded(out)).toBe(true);
  });

  it("a degraded read does not emit noindex or the 'Unavailable' title", () => {
    const h = head({ params: { slug: "qa-ramadan-training-plan" }, loaderData: SEO_DEGRADED });
    const flat = JSON.stringify(h.meta);
    expect(flat).not.toMatch(/noindex/);
    expect(flat).not.toMatch(/Unavailable/);
  });

  // NEGATIVE CONTROL: a product that truly does not exist still resolves to
  // null -> "unavailable" + noindex.
  it("a real not-found (no row) still returns null and noindex", async () => {
    seo.impl = async () => null;
    const out = await run();
    expect(out).toBeNull();
    const h = head({ params: { slug: "nope" }, loaderData: null });
    expect(JSON.stringify(h.meta)).toMatch(/noindex/);
  });
});
