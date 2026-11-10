import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { assessLiveCoverage } from "@/lib/seo-live-coverage-check";

const item = (path: string, ok: boolean) => ({ path, ok });
const source = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("Spec036 R32 — honest scheduled public SEO scan acceptance", () => {
  it("accepts verified 27/27 only when every route is explicitly passing", () => {
    const results = Array.from({ length: 27 }, (_, i) => item("/example-" + i, true));
    expect(assessLiveCoverage({ count: 27, passing: 27, results, ok: true }))
      .toEqual({ ok: true, scanned: 27, passing: 27, failedPaths: [], error: null });
  });
  it("reports a real failed route with the original count", () => {
    const results = [item("/", true), item("/missing", false)];
    expect(assessLiveCoverage({ count: 2, passing: 1, results, ok: false }))
      .toEqual({ ok: false, scanned: 2, passing: 1, failedPaths: ["/missing"], error: "failed_public_pages" });
  });
  it("refuses false-green count, status, result set and empty responses", () => {
    expect(assessLiveCoverage({ count: 27, passing: 27, results: [item("/", true)], ok: true }).ok).toBe(false);
    expect(assessLiveCoverage({ count: 1, passing: 1, results: [item("/", false)], ok: true }).ok).toBe(false);
    expect(assessLiveCoverage({ count: 0, passing: 0, results: [], ok: true }).ok).toBe(false);
    expect(assessLiveCoverage({ count: 1, passing: 1, results: [item("/", true)], ok: false }).ok).toBe(false);
    expect(assessLiveCoverage(null).ok).toBe(false);
  });
  it("refuses unsafe or malformed individual rows", () => {
    expect(assessLiveCoverage({ count: 1, passing: 1, results: [{ path: "https://evil.test", ok: true }], ok: true }).ok).toBe(false);
    expect(assessLiveCoverage({ count: 1, passing: 1, results: [{}], ok: true }).ok).toBe(false);
    expect(assessLiveCoverage({ count: 1, passing: 1, results: [false], ok: true }).ok).toBe(false);
  });
  it("keeps live HTTP health gate on scheduled/manual only; never gates untrusted PR on production", () => {
    const workflow = source(".github/workflows/seo.yml");
    expect(workflow).toContain('schedule:');
    expect(workflow).toContain("github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'");
    expect(workflow).toContain("https://ilwirsports.app/api/public/seo-coverage");
    expect(workflow).toContain("bun scripts/check-live-seo-coverage.ts");
    expect(workflow).toContain("Upload SEO reports");
    expect(source("scripts/check-live-seo-coverage.ts")).toContain("assessLiveCoverage(raw)");
  });
});
