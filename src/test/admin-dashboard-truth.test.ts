import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const feed = readFileSync("src/lib/admin-user-activity.functions.ts", "utf8");
const home = readFileSync("src/routes/admin.index.tsx", "utf8");

describe("Mission Control tells the truth", () => {
  it("hides admin-console traffic from Recent user activity by default", () => {
    expect(feed).toContain("includeAdminTraffic: z.boolean().default(false)");
    expect(feed).toContain('path.is.null,path.not.like./admin*');
  });
  it("labels the sessions tile for what it counts (created, not held)", () => {
    expect(home).toContain('label: "Sessions created"');
    expect(home).toContain('hint: "Created in last 7 days"');
  });
});
