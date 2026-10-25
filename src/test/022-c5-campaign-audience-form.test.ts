import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const route = readFileSync(join(process.cwd(), "src/routes/admin.notifications.campaigns.tsx"), "utf8");
const builder = route.match(/function buildAudience\([\s\S]*?\n}\n\nfunction audienceToRaw/)?.[0] ?? "";

describe("campaign form audience support", () => {
  it.each([
    ["sports", "Sport IDs"],
    ["tiers", "Membership tiers"],
    ["store_buyers", "Store buyers"],
  ])("offers and builds the %s audience", (type, label) => {
    expect(route).toContain(`value: "${type}"`);
    expect(route).toContain(label);
    expect(builder).toContain(`case "${type}":`);
  });
});
