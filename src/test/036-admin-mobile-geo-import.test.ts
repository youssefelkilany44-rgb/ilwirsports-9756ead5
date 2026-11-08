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
    expect(health).not.toContain('rawTable.status === 206');
  });
});

describe("Spec 036 Apify import guidance is safe and executable by a human", () => {
  it("explains the exact items JSON endpoint, permitted extraction, and no guessed/secret data", () => {
    expect(APIFY_DATASET_AGENT_PROMPT).toContain("/v2/datasets/{DATASET_ID}/items?format=json");
    expect(APIFY_DATASET_AGENT_PROMPT).toContain("INACTIVE DRAFTS");
    expect(APIFY_DATASET_AGENT_PROMPT).toContain("Do NOT bypass login, CAPTCHA");
    expect(APIFY_DATASET_AGENT_PROMPT).toContain("Never expose an API token");
    expect(APIFY_DATASET_AGENT_PROMPT).toContain("Do not invent stock");
  });
  it("exposes an in-admin copy button without initiating a scrape or publication", () => {
    expect(importPanel).toContain('data-testid="apify-import-help"');
    expect(importPanel).toContain("copyTextWithFallback(APIFY_DATASET_AGENT_PROMPT)");
    expect(importPanel).toContain("Copy agent prompt");
    expect(importPanel).toContain("select products to save as inactive drafts");
  });
});
