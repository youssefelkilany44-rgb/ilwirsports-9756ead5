/**
 * 030 P0 hotfix — a TanStack Query v5 queryFn must NEVER resolve `undefined`.
 *
 * Reproduced production error (2026-11-05T11:26:42Z, route "/", source
 * "home-feed"):
 *   ["discovery-feed", uid, lat, lng, "Kuala Lumpur"] data is undefined
 *
 * `readForSessionActor` is a generic pass-through (`return data;`), so when a
 * server function resolves `undefined` through a serialization/Response edge,
 * the catch never runs and react-query throws before any boundary can help.
 * The fix hands Query a defined, shape-correct value at every actor-scoped
 * queryFn. This test also guards the sibling queryFns, not just the one that
 * happened to fail in the report.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { actorChangedQueryResult } from "@/lib/session-query-actor";

const ROUTE = (name: string) => `src/routes/${name}`;

describe("030 P0 — actor-scoped query functions always resolve a defined value", () => {
  it("the shared fallback turns an absent cached value into null", () => {
    expect(actorChangedQueryResult(undefined)).toBeNull();
    expect(actorChangedQueryResult({ ok: true })).toEqual({ ok: true });
  });

  it("a queryFn shaped like the fix resolves null, never undefined, when the read is undefined", async () => {
    // Same expression shape as DiscoveryFeed.queryFn, with the server read
    // replaced by a resolving-undefined promise.
    const queryFn = async () =>
      (await Promise.resolve(undefined as unknown as { sessions: unknown[] } | undefined)) ?? null;
    const value = await queryFn();
    expect(value).toBeNull();
    expect(value).not.toBeUndefined();
    // This is exactly the condition react-query v5 rejects.
    expect(Object.is(value, undefined)).toBe(false);
  });

  it("does not change readForSessionActor's generic signature", () => {
    const source = readFileSync("src/lib/session-query-actor.ts", "utf8");
    expect(source).toMatch(
      /export async function readForSessionActor<T>\(actorId: string \| null, read: \(\) => Promise<T>\): Promise<T>/,
    );
    expect(source).toContain("return data;");
  });

  it("discovery feed and discovery AI both normalise an undefined server result", () => {
    const source = readFileSync(ROUTE("_tabs.index.tsx"), "utf8");
    const normalisations = source.match(/\?\? null;/g) ?? [];
    expect(normalisations.length).toBeGreaterThanOrEqual(2);
    expect(source).not.toMatch(/return await readForSessionActor\(actor, \(\) => fetchFeed\(/);
    expect(source).not.toMatch(/return await readForSessionActor\(actor, \(\) => fetchAi\(/);
  });

  it("chat inbox queryFns keep their array/null shapes when a read is undefined", () => {
    const source = readFileSync(ROUTE("_tabs.chats.tsx"), "utf8");
    expect(source).toContain("?? []");
    expect(source).toContain("?? { players: [], clubs: [], sessions: [] }");
    expect(source).not.toContain("queryFn: () => readForActor(");
    expect(source).not.toContain("queryFn: ({ signal }) => readForActor(");
  });

  it("nearby/map queryFns keep their page and Set shapes", () => {
    const map = readFileSync(ROUTE("sessions.map.tsx"), "utf8");
    const list = readFileSync(ROUTE("_tabs.sessions.tsx"), "utf8");
    for (const source of [map, list]) {
      expect(source).toContain("?? { items: [], nextCursor: null }");
      expect(source).not.toContain("))) as any;");
    }
    expect(map).toContain("?? new Set<string>()");
    expect(list).toContain("?? null;");
  });

  it("session detail turns an undefined read into a truthful retryable error payload", () => {
    const source = readFileSync(ROUTE("sessions.$sessionId.tsx"), "utf8");
    expect(source).toContain(
      '?? { session: null, participants: [], host: null, error: "SERVICE_FAILED" }',
    );
    expect(source).toContain("actorChangedQueryResult(");
  });
});
