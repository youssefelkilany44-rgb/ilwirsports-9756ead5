import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const PROJECT_ID = "889b0e3a-12c8-45c0-8df1-c92072318442";
const plans = [
  ["test-plan-club-lifecycle.json", ["Hub", "Join", "RSVP"]],
  ["test-plan-flex-ladder.json", ["QR", "score", "rating"]],
  ["test-plan-team-league-matchday.json", ["squad", "sign-off", "playoff"]],
  ["test-plan-store-checkout.json", ["sandbox", "webhook", "tracking"]],
] as const;

function plan(name: string) {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), ".testsprite", name), "utf8"),
  ) as { projectId: string; type: string; priority: string; description: string; planSteps: Array<{ type: string; description: string }> };
}

describe("TestSprite fixture plans", () => {
  it.each(plans)("%s targets the ILWIR project and has executable steps", (name) => {
    const fixture = plan(name);
    expect(fixture.projectId).toBe(PROJECT_ID);
    expect(fixture.type).toBe("frontend");
    expect(fixture.priority).toBe("p0");
    expect(fixture.planSteps.length).toBeGreaterThanOrEqual(4);
    expect(fixture.planSteps.some((step) => step.type === "assertion")).toBe(true);
  });

  it.each(plans)("%s declares fixture isolation rather than touching live customer data", (name) => {
    const fixture = plan(name);
    expect(fixture.planSteps.map((step) => step.description).join(" ")).toMatch(/fixture|disposable|sandbox/i);
  });

  it("keeps the checkout rail sandbox-only", () => {
    const checkout = plan("test-plan-store-checkout.json");
    const allText = `${checkout.description} ${checkout.planSteps.map((step) => step.description).join(" ")}`;
    expect(allText).toContain("HITPAY_MODE=sandbox");
    expect(allText).toMatch(/never run with live HitPay keys/i);
  });
});
