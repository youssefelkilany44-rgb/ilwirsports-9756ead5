// 021 T020 / FR-009, FR-040 — recovery paths must never be hijacked.
// These are proofs of existing behaviour; source changes were not required.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

describe("021 T020 consent never blocks recovery", () => {
  it("exempts reset, forgot, login, onboarding and a bare callback", () => {
    const src = read("src/components/legal/LegalConsentGate.tsx");
    for (const route of [
      '"/login"',
      '"/onboarding"',
      '"/reset-password"',
      '"/forgot-password"',
      '"/auth/callback"',
    ]) {
      expect(src, route).toContain(route);
    }
    // The gate must early-return on an exempt route, not merely hide itself.
    expect(src).toMatch(/if \(!userId \|\| isAuthFlowPath\) return;/);
    expect(src).toMatch(/if \(isAuthFlowPath\) setPending\(null\);/);
  });

  it("the callback route exists and never waits on consent", () => {
    const src = read("src/routes/auth.callback.tsx");
    expect(src.length).toBeGreaterThan(200);
    expect(src).not.toContain("LegalConsentGate");
  });
});
