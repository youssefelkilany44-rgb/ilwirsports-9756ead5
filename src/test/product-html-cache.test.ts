// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  PRODUCT_HTML_FRESH_SECONDS,
  PRODUCT_HTML_STALE_SECONDS,
  productHtmlCacheKey,
  withProductHtmlCache,
} from "@/lib/product-html-cache.server";

function fakeCache() {
  const map = new Map<string, Response>();
  return {
    map,
    async match(req: Request) {
      const hit = map.get(req.url);
      return hit ? hit.clone() : undefined;
    },
    async put(req: Request, res: Response) {
      map.set(req.url, res);
    },
  };
}
function ctx() {
  const pending: Promise<unknown>[] = [];
  return { pending, waitUntil: (p: Promise<unknown>) => void pending.push(p) };
}
const html = (body = "<html>x</html>", extra: Record<string, string> = {}) =>
  new Response(body, { status: 200, headers: { "content-type": "text/html; charset=utf-8", ...extra } });
const get = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });
const P = "https://ilwirsports.app/product/duas";

describe("product html edge cache", () => {
  it("only keys anonymous GETs of /product/<slug> with tracking params", () => {
    expect(productHtmlCacheKey(get(P))?.url).toBe(P);
    expect(productHtmlCacheKey(get(P + "/?utm_source=wa&fbclid=1"))?.url).toBe(P);
    expect(productHtmlCacheKey(get(P + "?size=XL"))).toBeNull();
    expect(productHtmlCacheKey(get(P, { cookie: "a=b" }))).toBeNull();
    expect(productHtmlCacheKey(get(P, { authorization: "Bearer x" }))).toBeNull();
    expect(productHtmlCacheKey(get("https://ilwirsports.app/blog/x"))).toBeNull();
    expect(productHtmlCacheKey(get("https://ilwirsports.app/product/a/reviews"))).toBeNull();
    expect(productHtmlCacheKey(new Request(P, { method: "HEAD" }))).toBeNull();
  });

  it("misses, stores, then hits without rendering again", async () => {
    const cache = fakeCache();
    const c = ctx();
    let renders = 0;
    const produce = async () => (renders++, html());
    const first = await withProductHtmlCache(get(P + "?utm_source=wa"), c, produce, cache);
    expect(first.headers.get("x-ilwir-html-cache")).toBe("MISS");
    await Promise.all(c.pending);
    const second = await withProductHtmlCache(get(P), ctx(), produce, cache);
    expect(second.headers.get("x-ilwir-html-cache")).toBe("HIT");
    expect(await second.text()).toBe("<html>x</html>");
    expect(renders).toBe(1);
  });

  it("serves stale inside the window and refreshes once in the background", async () => {
    const cache = fakeCache();
    const c = ctx();
    let renders = 0;
    const produce = async () => (renders++, html("v" + renders));
    await withProductHtmlCache(get(P), c, produce, cache);
    await Promise.all(c.pending);
    const stored = cache.map.get(P)!;
    stored.headers.set("x-ilwir-cached-at", String(Date.now() - (PRODUCT_HTML_FRESH_SECONDS + 5) * 1000));
    const c2 = ctx();
    const stale = await withProductHtmlCache(get(P), c2, produce, cache);
    expect(stale.headers.get("x-ilwir-html-cache")).toBe("STALE");
    expect(await stale.text()).toBe("v1");
    await Promise.all(c2.pending);
    expect(renders).toBe(2);
    expect(await cache.map.get(P)!.text()).toBe("v2");
  });

  it("renders fresh once the stale window has passed", async () => {
    const cache = fakeCache();
    const c = ctx();
    let renders = 0;
    const produce = async () => (renders++, html("v" + renders));
    await withProductHtmlCache(get(P), c, produce, cache);
    await Promise.all(c.pending);
    cache.map.get(P)!.headers.set(
      "x-ilwir-cached-at",
      String(Date.now() - (PRODUCT_HTML_FRESH_SECONDS + PRODUCT_HTML_STALE_SECONDS + 5) * 1000),
    );
    const res = await withProductHtmlCache(get(P), ctx(), produce, cache);
    expect(res.headers.get("x-ilwir-html-cache")).toBe("MISS");
    expect(await res.text()).toBe("v2");
  });

  it("never stores errors, non-html or responses that set cookies", async () => {
    for (const make of [
      () => new Response("nope", { status: 500, headers: { "content-type": "text/html" } }),
      () => new Response("{}", { status: 200, headers: { "content-type": "application/json" } }),
      () => html("x", { "set-cookie": "s=1" }),
    ]) {
      const cache = fakeCache();
      const c = ctx();
      await withProductHtmlCache(get(P), c, async () => make(), cache);
      await Promise.all(c.pending);
      expect(cache.map.size).toBe(0);
    }
  });

  it("passes cookie and query requests straight through, and still caches when the runtime has no waitUntil", async () => {
    const cache = fakeCache();
    let renders = 0;
    const produce = async () => (renders++, html());
    const a = await withProductHtmlCache(get(P, { cookie: "a=b" }), ctx(), produce, cache);
    expect(a.headers.get("x-ilwir-html-cache")).toBeNull();
    const b = await withProductHtmlCache(get(P), null, produce, cache);
    expect(b.headers.get("x-ilwir-html-cache")).toBe("MISS");
    expect(b.headers.get("x-ilwir-html-cache-store")).toBe("edge");
    await new Promise((r) => setTimeout(r, 0));
    const c = await withProductHtmlCache(get(P), null, produce, cache);
    expect(c.headers.get("x-ilwir-html-cache")).toBe("HIT");
    expect(cache.map.size).toBe(1);
    expect(renders).toBe(2);
  });

  it("serves from the in-process store when the runtime exposes no edge cache", async () => {
    const saved = (globalThis as { caches?: unknown }).caches;
    delete (globalThis as { caches?: unknown }).caches;
    try {
      let renders = 0;
      const produce = async () => (renders++, html("local" + renders));
      const url = P + "?utm_source=local-" + Math.random().toString(36).slice(2);
      const first = await withProductHtmlCache(get(url), ctx(), produce);
      expect(first.headers.get("x-ilwir-html-cache")).toBe("MISS");
      expect(first.headers.get("x-ilwir-html-cache-store")).toBe("local");
      await new Promise((r) => setTimeout(r, 0));
      const second = await withProductHtmlCache(get(url), ctx(), produce);
      expect(second.headers.get("x-ilwir-html-cache")).toBe("HIT");
      expect(second.headers.get("x-ilwir-html-cache-store")).toBe("local");
      expect(await second.text()).toBe("local1");
      expect(renders).toBe(1);
    } finally {
      if (saved) (globalThis as { caches?: unknown }).caches = saved;
    }
  });
});
