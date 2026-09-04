import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Static guard for the Deen source surface. This is not runtime proof: the
 * published route still needs browser verification with signed-out and
 * signed-in sessions. The negative control below proves this guard can catch
 * an introduced membership gate before it is trusted.
 */
function assertWorshipIsUngated(source: string, fileName: string): void {
  const forbidden = [
    /<FeatureGate\b/i,
    /<MembershipGate\b/i,
    /<PerkGate\b/i,
    /useMembership\s*\(/,
    /requiredTier\s*=/,
    /membershipTier\s*=/,
    /\b(?:tier|isMember|hasPerk|membership)\b/i,
  ];
  for (const pattern of forbidden) {
    expect(source, `${fileName} contains a membership/payment gate: ${pattern}`).not.toMatch(
      pattern,
    );
  }
}

const deenRoute = readFileSync("src/routes/_tabs.deen.tsx", "utf8");
const deenDir = "src/components/deen";
const deenComponents = readdirSync(deenDir)
  .filter((file) => /\.(tsx|ts)$/.test(file))
  .map((file) => ({ file, source: readFileSync(join(deenDir, file), "utf8") }));

describe("worship surfaces are never membership-gated", () => {
  it("has no paid or membership gate in the Deen route", () => {
    assertWorshipIsUngated(deenRoute, "src/routes/_tabs.deen.tsx");
  });

  it("has no paid or membership gate in Deen components", () => {
    for (const { file, source } of deenComponents) assertWorshipIsUngated(source, file);
  });

  it("fails when a membership gate is deliberately introduced", () => {
    const deliberatelyGated = `${deenRoute}\n<FeatureGate requiredTier="pro">Prayer</FeatureGate>`;
    expect(() => assertWorshipIsUngated(deliberatelyGated, "negative-control")).toThrow(
      /membership\/payment gate/,
    );
  });
});
