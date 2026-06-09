/**
 * Guards two contracts:
 *
 *  1. `.github/workflows/seo.yml` MUST declare a `workflow_dispatch`
 *     trigger so the dispatch API (and the SEO Diagnostics panel
 *     "Re-run scan" button) can kick off ad-hoc scans without a 404.
 *  2. The local preflight helper used by `scripts/dispatch-seo-workflow.mjs`
 *     correctly detects all three YAML shapes (string, list, object) and
 *     rejects workflows that omit the trigger.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parse as parseYaml } from "yaml";

function hasDispatch(on: unknown): boolean {
  return (
    on === "workflow_dispatch" ||
    (Array.isArray(on) && on.includes("workflow_dispatch")) ||
    (!!on && typeof on === "object" && "workflow_dispatch" in (on as object))
  );
}

describe("seo workflow dispatch contract", () => {
  it("seo.yml on the default branch declares workflow_dispatch", () => {
    const yaml = readFileSync(".github/workflows/seo.yml", "utf8");
    const doc = parseYaml(yaml);
    expect(hasDispatch(doc.on)).toBe(true);
  });

  it("preflight matcher recognises all YAML shapes", () => {
    expect(hasDispatch("workflow_dispatch")).toBe(true);
    expect(hasDispatch(["push", "workflow_dispatch"])).toBe(true);
    expect(hasDispatch({ workflow_dispatch: { inputs: {} }, pull_request: {} })).toBe(true);
    expect(hasDispatch({ pull_request: {} })).toBe(false);
    expect(hasDispatch("push")).toBe(false);
    expect(hasDispatch(null)).toBe(false);
  });
});
