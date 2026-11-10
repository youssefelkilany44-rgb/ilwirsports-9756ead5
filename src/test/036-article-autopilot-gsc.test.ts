import { describe, expect, it, vi } from "vitest";
import { readSearchSignals, priorityForProduct, submitArticleSitemap } from "@/lib/article-autopilot-gsc.server";

const env = { LOVABLE_API_KEY: "test-in-memory", GOOGLE_SEARCH_CONSOLE_API_KEY: "test-connector" };

describe("Spec036 Article Autopilot Search Console", () => {
  it("never fabricates zero demand when connector is absent", async () => {
    const read = await readSearchSignals({});
    expect(read).toEqual({ state: "unavailable", reason: "connector_credentials_missing", keywords: [] });
    expect(await submitArticleSitemap({})).toBe("unavailable");
  });
  it("reads verified dated query impressions and uses them only for prioritization", async () => {
    const network = vi.fn(async (_url: string, init: RequestInit) => {
      const input = JSON.parse(String(init.body));
      expect(input.dimensions).toEqual(["query"]);
      expect(input.rowLimit).toBe(100);
      expect(input.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      return Response.json({ rows: [
        { keys: ["football jersey size guide"], clicks: 4, impressions: 170, ctr: 0.0235, position: 11.4 },
        { keys: ["running shoes"], clicks: 12, impressions: 500, ctr: 0.024, position: 8.2 },
        { keys: [], clicks: 0, impressions: 0, ctr: 0, position: 0 },
      ] });
    });
    const result = await readSearchSignals(env, network as typeof fetch);
    expect(result.state).toBe("available");
    if (result.state !== "available") throw new Error("no GSC data");
    expect(result.keywords.length).toBe(2);
    expect(priorityForProduct("Football jersey", result)).toBeGreaterThan(0);
    expect(priorityForProduct("Wireless charger", result)).toBe(0);
  });
  it("separates API failures from actual empty query sets", async () => {
    const bad = vi.fn(async () => new Response("rate limited", { status: 429 }));
    expect(await readSearchSignals(env, bad as typeof fetch)).toEqual({
      state: "unavailable", reason: "connector_http_429", keywords: [],
    });
    const empty = vi.fn(async () => Response.json({ rows: [] }));
    expect((await readSearchSignals(env, empty as typeof fetch)).state).toBe("available");
    // Google's official Search Analytics response allows rows to be omitted.
    const omitted = vi.fn(async () => Response.json({ responseAggregationType: "byProperty" }));
    const verifiedEmpty = await readSearchSignals(env, omitted as typeof fetch);
    expect(verifiedEmpty.state).toBe("available");
    if (verifiedEmpty.state !== "available") throw new Error("missing GSC empty response support");
    expect(verifiedEmpty.keywords).toEqual([]);
    const invalid = vi.fn(async () => Response.json({ rows: { bogus: true } }));
    expect(await readSearchSignals(env, invalid as typeof fetch)).toEqual({
      state: "unavailable", reason: "invalid_connector_payload", keywords: [],
    });
    const nullValue = vi.fn(async () => Response.json(null));
    expect((await readSearchSignals(env, nullValue as typeof fetch)).state).toBe("unavailable");
  });
  it("only uses the ordinary sitemap submission API, never Google's restricted indexing endpoint", async () => {
    const calls: string[] = [];
    const network = vi.fn(async (url: string, init: RequestInit) => {
      calls.push(url);
      expect(init.method).toBe("PUT");
      return new Response(null, { status: 204 });
    });
    expect(await submitArticleSitemap(env, network as typeof fetch)).toBe("submitted");
    expect(calls[0]).toContain("/sitemaps/");
    expect(calls[0]).not.toContain("urlNotifications");
    expect(calls[0]).not.toContain("indexing/v3");
  });
});
