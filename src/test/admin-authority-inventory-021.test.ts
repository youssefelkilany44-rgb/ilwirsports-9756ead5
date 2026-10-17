import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { inventory, sourceSites } from "./support/021-source-inventory";

const ROOT = join(__dirname, "..", "..");
const SITES = inventory(ROOT);
const classifications = new Map([
  ["src/lib/admin/session-edit-events.functions.ts", "gate"],
  ["src/lib/admin.functions.ts", "recipient"],
  ["src/lib/campaigns.functions.ts", "recipient"],
  ["src/lib/membership-billing.functions.ts", "recipient"],
  ["src/lib/orders.functions.ts", "recipient"],
  ["src/lib/organizer.functions.ts", "recipient"],
  ["src/lib/session-signal.functions.ts", "gate"],
  ["src/lib/visibility.functions.ts", "recipient"],
]);

describe("021 T005 admin authority inventory", () => {
  it("negative controls catch every named literal form and ignore comments", () => {
    const sites = sourceSites("fixture.ts", `
      roles.includes("admin");
      role === "admin";
      const rolesAllowed = ["admin"];
      query.eq("role", "admin");
      query.in("role", ["admin"]);
      // roles.includes("admin");
      const text = 'role === "admin"';
    `);
    expect(sites.filter((site) => site.kind === "includes-admin")).toHaveLength(1);
    expect(sites.filter((site) => site.kind === "admin-comparison")).toHaveLength(1);
    expect(sites.filter((site) => site.kind === "admin-array")).toHaveLength(2);
    expect(sites.filter((site) => site.kind === "role-eq-admin")).toHaveLength(1);
    expect(sites.filter((site) => site.kind === "role-in-admin")).toHaveLength(1);
  });

  it("every remaining exact admin query is explicitly classified", () => {
    const sites = SITES.filter((site) => site.kind === "role-eq-admin");
    expect(sites.length).toBeGreaterThan(0);
    expect(sites.filter((site) => !classifications.has(site.file))).toEqual([]);
    expect(new Set(sites.map((site) => classifications.get(site.file)))).toEqual(new Set(["gate", "recipient"]));
  });

  it("canonical server authority includes super_admin; club and badge meanings stay separate", () => {
    const authority = readFileSync(join(ROOT, "src/lib/require-admin.server.ts"), "utf8");
    expect(authority).toContain("super_admin");
    const sites = SITES;
    expect(sites.some((site) => site.file === "src/components/clubs/ClubMemberRow.tsx" && site.kind === "admin-comparison")).toBe(true);
    expect(sites.some((site) => site.file === "src/components/identity/VerifiedTick.tsx" && site.kind === "admin-comparison")).toBe(true);
  });
});
