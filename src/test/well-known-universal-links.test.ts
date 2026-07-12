/**
 * Universal Link / .well-known route checks.
 *
 * Validates that iOS (AASA) and Android (assetlinks.json) discovery
 * files return the right content-type, JSON shape, and allowlist
 * coverage for every premium ILWIR alias path.
 */
import { describe, it, expect } from "vitest";
import { Route as AasaRoute } from "@/routes/[.]well-known.apple-app-site-association";
import { Route as AssetLinksRoute } from "@/routes/[.]well-known.assetlinks[.]json";

function getHandler(route: any) {
  return route.options.server.handlers.GET;
}

describe("Universal Links / .well-known", () => {
  it("AASA returns 200 with application/json", async () => {
    const res: Response = await getHandler(AasaRoute)({} as any);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
  });

  it("AASA allowlists every premium ILWIR path", async () => {
    const res: Response = await getHandler(AasaRoute)({} as any);
    const body = (await res.json()) as { applinks: { details: { paths: string[] }[] } };
    const paths = body.applinks.details[0].paths;
    for (const must of ["/u/*", "/session/*", "/join/*", "/invite/*", "/clubs/*", "/ref/*"]) {
      expect(paths).toContain(must);
    }
    // Sensitive surfaces are explicitly excluded
    expect(paths).toContain("NOT /api/*");
    expect(paths).toContain("NOT /admin/*");
  });

  it("assetlinks.json returns 200 + JSON array with handle_all_urls relation", async () => {
    const res: Response = await getHandler(AssetLinksRoute)({} as any);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = (await res.json()) as Array<{
      relation: string[];
      target: { package_name: string };
    }>;
    expect(Array.isArray(body)).toBe(true);
    expect(body[0].relation).toContain("delegate_permission/common.handle_all_urls");
    expect(body[0].target.package_name).toMatch(/^[a-z][a-z0-9._]+$/);
  });
});
