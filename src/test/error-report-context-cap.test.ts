import { describe, expect, it } from "vitest";
import {
  capContextForTransport,
  buildDedupeKey,
  normalizeStack,
} from "@/lib/error-reporter";

/**
 * P2 — the public error endpoint caps strings at 500 chars and skips
 * objects, but the guest reporter shipped the context unbounded: a large
 * or nested context made the whole useful report oversized. The transport
 * now mirrors the endpoint's caps client-side so reports arrive
 * ingestible and truncated, not rejected.
 */
describe("P2 · error report context is capped for transport", () => {
  it("long strings are truncated to 500 chars with an ellipsis marker", () => {
    const out = capContextForTransport({ big: "x".repeat(4000) });
    expect((out.big as string).length).toBe(501);
    expect((out.big as string).endsWith("…")).toBe(true);
  });

  it("objects/arrays collapse to a marker the endpoint accepts", () => {
    const out = capContextForTransport({ nested: { a: 1, deep: [1, 2, 3] } });
    expect(out.nested).toBe("[object]");
  });

  it("null/undefined values drop; small scalars pass through", () => {
    const out = capContextForTransport({ a: null, b: undefined, c: 7, d: "ok" });
    expect("a" in out).toBe(false);
    expect("b" in out).toBe(false);
    expect(out.c).toBe(7);
    expect(out.d).toBe("ok");
  });

  it("undefined context yields an empty object (never throws)", () => {
    expect(capContextForTransport(undefined)).toEqual({});
  });

  it("reporter helpers keep their contracts", () => {
    expect(buildDedupeKey("s", "m".repeat(400)).length).toBeLessThan(300);
    expect(normalizeStack(null)).toBe("");
  });
});
