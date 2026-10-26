import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Spec 023 session action route contract", () => {
  it("keeps review, check-in, and recap routes outside the detail route", () => {
    const tree = readFileSync("src/routeTree.gen.ts", "utf8");
    const routeNames = [
      "SessionsSessionIdCheckinRoute",
      "SessionsSessionIdRecapRoute",
      "SessionsSessionIdReviewRoute",
    ];
    for (const name of routeNames) {
      const marker = `const ${name} =`;
      const start = tree.indexOf(marker);
      expect(start, `${name} must exist in the generated route tree`).toBeGreaterThanOrEqual(0);
      const nextRoute = tree.indexOf("\nconst ", start + marker.length);
      const block = tree.slice(start, nextRoute === -1 ? undefined : nextRoute);
      expect(block).toMatch(/id:\s*'[^']*\/(?:review|checkin|recap)'/);
      expect(block).not.toContain("getParentRoute: () => SessionsSessionIdRoute");
    }
  });
});
