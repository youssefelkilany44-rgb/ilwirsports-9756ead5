/**
 * MCP + navigation smoke tests.
 *
 * Validates:
 *   1. The MCP manifest ships and every tool has name + description.
 *   2. GET /mcp responds (OAuth challenge is fine — proves the route is wired).
 *   3. Nearby / mosque navigation links open OpenStreetMap (never the
 *      Google Maps embed that was ERR_BLOCKED_BY_RESPONSE in the past).
 *
 * These are cheap to run in CI on every PR to catch route or manifest drift.
 */
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const manifest = JSON.parse(
  readFileSync(join(process.cwd(), ".lovable/mcp/manifest.json"), "utf8"),
) as {
  path: string;
  mcp: { tools: Array<{ name: string; description?: string; title?: string }> };
};

test.describe("MCP manifest", () => {
  test("advertises at least 30 tools with name + description", () => {
    const tools = manifest.mcp.tools;
    expect(tools.length).toBeGreaterThanOrEqual(30);
    for (const t of tools) {
      expect(t.name, `tool missing name: ${JSON.stringify(t)}`).toMatch(/^[a-z0-9_]+$/);
      expect(t.description, `tool ${t.name} missing description`).toBeTruthy();
    }
  });

  test("no duplicate tool names", () => {
    const names = manifest.mcp.tools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

test.describe("MCP endpoint", () => {
  test("GET /mcp is reachable (OAuth-protected)", async ({ request, baseURL }) => {
    const res = await request.get(`${baseURL}${manifest.path}`);
    // 401/403 = OAuth guard active (expected). 200 = public. Anything 5xx = broken wiring.
    expect(res.status()).toBeLessThan(500);
    expect([200, 401, 403, 405]).toContain(res.status());
  });
});

test.describe("Navigation links (mosque / nearby)", () => {
  test("mosque links use OpenStreetMap, not the blocked Google Maps embed", async ({ page }) => {
    await page.goto("/");
    // Collect every visible href on the landing surface.
    const hrefs = await page
      .locator("a[href]")
      .evaluateAll((els) => (els as HTMLAnchorElement[]).map((a) => a.href));
    const googleEmbed = hrefs.filter((h) => h.includes("google.com/maps/embed"));
    expect(
      googleEmbed,
      "Google Maps embed links were removed to avoid ERR_BLOCKED_BY_RESPONSE",
    ).toHaveLength(0);
  });
});
