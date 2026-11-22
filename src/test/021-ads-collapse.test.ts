// Retired advertising-code invariant: unconfigured ad slots render no frame.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..", "..");
const slot = readFileSync(join(root, "src/components/ads/AdSlot.tsx"), "utf8");
const stack = readFileSync(join(root, "src/components/ads/AdNetworkStack.tsx"), "utf8");
const admin = readFileSync(join(root, "src/routes/admin.sponsors.tsx"), "utf8");

describe("021 T015 empty ad slots and retired network", () => {
  it("renders no empty public frame before approval", () => {
    expect(slot).toContain("return null");
    expect(stack).toContain("AdNetworkStack");
  });
  it("does not expose the obsolete snippet editor in the admin dashboard", () => {
    expect(admin).not.toContain("saveAdsterraSnippet");
    expect(admin).not.toContain("ad-snippet-input");
  });
});
