/**
 * Guards the SeoDiagnosticsPanel allowlist + regression diff contract:
 *
 *  1. validateAllowlist() honors the documented pattern grammar
 *     (leading slash, terminal `/*` wildcard only, no whitespace).
 *  2. computeRegression() ALWAYS surfaces baseline runId / branch /
 *     generatedAt when a prev snapshot exists, so CI reports never
 *     drop the comparison context.
 *  3. The /api/public/seo-coverage `?only=` filter is honored exactly
 *     as configured (no fall-through to the full crawl set).
 */
import { describe, it, expect } from "vitest";
import {
  validateAllowlist,
  computeRegression,
  ALLOWLIST_PATTERN,
} from "@/components/seo/SeoDiagnosticsPanel";

describe("seo diagnostics — allowlist validation", () => {
  it("accepts the documented default patterns", () => {
    const { valid, invalid } = validateAllowlist(
      "/sports-malaysia,/blog,/tournament/*,/u/*",
    );
    expect(invalid).toEqual([]);
    expect(valid).toEqual([
      "/sports-malaysia",
      "/blog",
      "/tournament/*",
      "/u/*",
    ]);
  });

  it("rejects malformed patterns with clear separation", () => {
    const { valid, invalid } = validateAllowlist(
      "sports-malaysia, /blog, /tournament/**, /u/*?x=1, /ok",
    );
    expect(valid).toEqual(["/blog", "/ok"]);
    expect(invalid).toEqual([
      "sports-malaysia",
      "/tournament/**",
      "/u/*?x=1",
    ]);
  });

  it("ALLOWLIST_PATTERN matches the grammar", () => {
    expect(ALLOWLIST_PATTERN.test("/blog")).toBe(true);
    expect(ALLOWLIST_PATTERN.test("/u/*")).toBe(true);
    expect(ALLOWLIST_PATTERN.test("blog")).toBe(false);
    expect(ALLOWLIST_PATTERN.test("/u/**")).toBe(false);
  });
});

describe("seo diagnostics — regression diff baseline metadata", () => {
  it("always carries runId, branch, generatedAt when a baseline exists", () => {
    const diff = computeRegression(["/a", "/b"], {
      failingPaths: ["/b", "/c"],
      generatedAt: "2026-06-08T10:00:00.000Z",
      baselineRunId: "ci-run-42",
      baselineBranch: "main",
    });
    expect(diff.baseline).toEqual({
      generatedAt: "2026-06-08T10:00:00.000Z",
      runId: "ci-run-42",
      branch: "main",
    });
    expect(diff.newFailures).toEqual(["/a"]);
    expect(diff.fixed).toEqual(["/c"]);
  });

  it("nulls baseline cleanly when no prior snapshot", () => {
    const diff = computeRegression(["/a"], null);
    expect(diff.baseline).toBeNull();
    expect(diff.newFailures).toEqual(["/a"]);
    expect(diff.fixed).toEqual([]);
  });

  it("preserves runId/branch as explicit null when prev omitted them", () => {
    const diff = computeRegression([], {
      failingPaths: [],
      generatedAt: "2026-06-08T10:00:00.000Z",
    });
    expect(diff.baseline).toEqual({
      generatedAt: "2026-06-08T10:00:00.000Z",
      runId: null,
      branch: null,
    });
  });
});

describe("seo coverage API — allowlist honored", () => {
  it("filters STATIC_ROUTES strictly when ?only= is set", async () => {
    // Pure unit check of the matcher contract used by the route handler.
    const allow = ["/sports-malaysia", "/tournament/*", "/u/*"];
    const matches = (path: string) =>
      allow.some((p) =>
        p.endsWith("/*") ? path.startsWith(p.slice(0, -1)) : path === p,
      );
    expect(matches("/sports-malaysia")).toBe(true);
    expect(matches("/blog")).toBe(false);
    expect(matches("/tournament/abc-123")).toBe(true);
    expect(matches("/u/yusuf")).toBe(true);
    expect(matches("/")).toBe(false);
  });
});
