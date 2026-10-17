// 021 T056 / FR-034 — the env secret scanner. Runs against temporary fixture
// directories only; the repository's real .env is never read by this test.
import { describe, expect, it, afterAll } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { scanDir, isAllowed } = require("../../scripts/env-secret-scan.cjs");

const dirs: string[] = [];
function fixture(name: string, body: string): string {
  const dir = mkdtempSync(join(tmpdir(), "env-scan-"));
  dirs.push(dir);
  writeFileSync(join(dir, name), body);
  return dir;
}

afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

describe("021 T056 env secret scan", () => {
  it("a publishable key and public identifiers pass", () => {
    const dir = fixture(".env", [
      "VITE_SUPABASE_PUBLISHABLE_KEY=pk_fixture_public_value",
      "VITE_SUPABASE_URL=https://fixture.invalid",
      "SUPABASE_PROJECT_ID=fixture-project",
      "VITE_LOVABLE_CONNECTOR_MAPBOX_PUBLIC_TOKEN=pk.fixture",
    ].join("\n"));
    const [result] = scanDir(dir);
    expect(result.violations).toEqual([]);
  });

  it("a service-role key fails and is named, but its value is never returned", () => {
    const dir = fixture(".env.production", "SUPABASE_SERVICE_ROLE_KEY=do-not-leak-me\n");
    const [result] = scanDir(dir);
    expect(result.violations).toEqual(["SUPABASE_SERVICE_ROLE_KEY"]);
    expect(JSON.stringify(result)).not.toContain("do-not-leak-me");
  });

  it("the example file is excluded from the scan", () => {
    const dir = fixture(".env.example", "SUPABASE_SERVICE_ROLE_KEY=placeholder\n");
    expect(scanDir(dir)).toEqual([]);
  });

  it("the owner pattern *_PUBLISHABLE_KEY admits other vendors' publishable keys", () => {
    expect(isAllowed("STRIPE_PUBLISHABLE_KEY")).toBe(true);
    expect(isAllowed("VITE_SUPABASE_PUBLISHABLE_KEY")).toBe(true);
  });

  it("negative control: a lookalike name is not allow-listed by substring", () => {
    expect(isAllowed("SUPABASE_URL")).toBe(true);
    expect(isAllowed("NOT_SUPABASE_URL_SECRET")).toBe(false);
    expect(isAllowed("SUPABASE_SERVICE_ROLE_KEY")).toBe(false);
  });

  it("comments and blank lines are ignored, and export prefixes are recognised", () => {
    const dir = fixture(".env", "# SUPABASE_SERVICE_ROLE_KEY=commented\n\nexport STRIPE_SECRET=x\n");
    const [result] = scanDir(dir);
    expect(result.violations).toEqual(["STRIPE_SECRET"]);
  });
});
