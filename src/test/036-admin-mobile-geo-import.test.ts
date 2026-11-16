import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APIFY_DATASET_AGENT_PROMPT } from "@/lib/apify-agent-prompt";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
const users = read("src/routes/admin.users.tsx");
const globe = read("src/components/admin/LiveViewGlobe.tsx");
const importPanel = read("src/routes/admin.store.products/-import-sources-panel.tsx");
const health = read("src/lib/store-health.server.ts");

describe("Spec 036 admin mobile/geo/data safety", () => {
  it("provides horizontally scrollable, labeled and keyboard accessible user directory", () => {
    expect(users).toContain('aria-label="Player directory table. Scroll horizontally for more columns."');
    expect(users).toContain('tabIndex={0}');
    expect(users).toContain('data-testid="admin-users-table"');
    expect(users).toContain("Swipe the directory sideways");
    expect(users).toContain("flex w-full min-w-0 flex-wrap items-end gap-2 sm:w-auto");
    expect(users).toContain('className="h-11 w-full min-w-0 pl-8 sm:w-64"');
  });
  it("provides scrollable mobile tabs without hiding the Atlas/Insights destinations", () => {
    expect(users).toContain('aria-label="Player Command Center sections"');
    expect(users).toContain("w-full max-w-full justify-start gap-1 overflow-x-auto");
    for (const tab of ["directory", "live", "atlas", "insights"]) {
      expect(users).toContain(`value="${tab}"`);
    }
  });
  it("does not generate fictional user locations when the atlas has zero mappable data", () => {
    expect(globe).toContain('data-testid="globe-empty-geodata"');
    expect(globe).toContain("cities.length === 0");
    expect(globe).toContain("missing or unrecognized city data");
    expect(globe).toContain("No player location is being guessed");
    expect(globe).toContain('href="/admin/users?tab=directory"');
    expect(globe).toContain("pointLat={(d: any) => d.lat}");
  });
  it("keeps the strict catalog privacy health check and does not call raw products HTTP 206 healthy", () => {
    expect(health).toContain('pass: rawTable.status === 401 || rawTable.status === 403');
    expect(health).toContain('products?select=id&limit=1');
    expect(health).not.toContain('pass: rawTable.status === 206');
  });
});

describe("Spec 036 structured product agent JSON and optional dataset guidance", () => {
  it("provides actionable structured output and forbids guesswork, scraping abuse and secret leakage", () => {
    expect(APIFY_DATASET_AGENT_PROMPT).toContain("ilwir.product-import.v1");
    expect(APIFY_DATASET_AGENT_PROMPT).toContain("store_import_marketplace_product");
    expect(APIFY_DATASET_AGENT_PROMPT).toContain("Do not evade CAPTCHA, login");
    expect(APIFY_DATASET_AGENT_PROMPT).toContain("Do not emit API keys");
    expect(APIFY_DATASET_AGENT_PROMPT).toMatch(/do not invent product facts/i);
    expect(APIFY_DATASET_AGENT_PROMPT).toContain("Apify is OPTIONAL");
    expect(APIFY_DATASET_AGENT_PROMPT).toContain('"publish": false');
  });
  it("exposes copy + local JSON fallback without silently scraping or publishing", () => {
    expect(importPanel).toContain('data-testid="apify-import-help"');
    expect(importPanel).toContain("copyTextWithFallback(APIFY_DATASET_AGENT_PROMPT)");
    expect(importPanel).toContain("Copy agent prompt");
    expect(importPanel).toContain("Agent JSON fallback");
    expect(importPanel).toContain("Review JSON as inactive drafts");
    expect(importPanel).toContain('className="order-1 rounded-2xl');
  });
});
