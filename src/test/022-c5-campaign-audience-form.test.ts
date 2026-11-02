import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const route = readFileSync(join(process.cwd(), "src/routes/admin.notifications.campaigns.tsx"), "utf8");
const builder = route.match(/function buildAudience\([\s\S]*?\n}\n\nfunction audienceToRaw/)?.[0] ?? "";
const productsRoute = readFileSync(join(process.cwd(), "src/routes/admin.store.products.tsx"), "utf8");

describe("campaign form audience support", () => {
  it.each([
    ["sports", "Sport IDs"],
    ["tiers", "Membership tiers"],
    ["store_buyers", "Store buyers"],
    ["club_members", "All club members"],
  ])("offers and builds the %s audience", (type, label) => {
    expect(route).toContain(`value: "${type}"`);
    expect(route).toContain(label);
    expect(builder).toContain(`case "${type}":`);
  });

  it("opens the campaign editor with a live product link and store-buyer audience prefilled", () => {
    expect(productsRoute).toContain("Create promo campaign");
    expect(productsRoute).toContain('to="/admin/notifications/campaigns"');
    expect(productsRoute).toContain("productSlug: p.slug");
    expect(route).toContain("validateSearch");
    expect(route).toContain("productSlug");
    expect(route).toContain('setDeepLinkType("store")');
    expect(route).toContain('setAudienceType("store_buyers")');
  });
});
