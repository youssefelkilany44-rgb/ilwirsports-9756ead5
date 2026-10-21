/**
 * 022 / lane UX / T083 — two small console-error defects (PD D9-F2b, D8-F3).
 *
 * 1. The MCP consent route threw "Missing authorization_id" from `beforeLoad`.
 *    The page still rendered its graceful panel, but every visit by someone with
 *    a dead link wrote a client error — noise that makes the error log useless as
 *    a regression gate. A missing id is state, not an exception.
 *
 * 2. `nearest_mosque_retry` is registered with a required `attempt` prop; the
 *    emitter must send it or the analytics row is rejected/undercounted.
 *
 * Source-level on purpose: both assertions are about control flow that a render
 * test of the happy path cannot see.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const consent = readFileSync("src/routes/[.]lovable.oauth.consent.tsx", "utf8");
const prayer = readFileSync("src/components/sessions/PlayerPrayerCard.tsx", "utf8");
const registry = readFileSync("src/lib/analytics-registry.ts", "utf8");

describe("consent route: a dead link is not an exception", () => {
  it("does not throw for a missing authorization_id in beforeLoad", () => {
    const beforeLoad = consent.slice(consent.indexOf("beforeLoad:"), consent.indexOf("loader:"));
    expect(beforeLoad).toContain("if (!search.authorization_id) return;");
    expect(beforeLoad).not.toMatch(/throw new Error\(\s*["']Missing authorization_id/);
  });

  it("reports the missing id as loader state instead", () => {
    const loader = consent.slice(consent.indexOf("loader:"), consent.indexOf("component: Consent"));
    expect(loader).toMatch(/__missing: "Missing authorization_id"/);
    // The non-null assertion that hid the empty case is gone.
    expect(loader).not.toMatch(/get\("authorization_id"\)!/);
  });

  it("still renders the same panel for a dead link and a thrown loader error", () => {
    expect(consent).toMatch(/function ConsentFailure\(\{ message \}/);
    expect(consent.match(/<ConsentFailure /g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(consent).toContain("Connection request failed");
  });

  it("keeps the sign-in redirect for a real request from a signed-out visitor", () => {
    expect(consent).toMatch(/throw redirect\(\{ to: "\/login", search: \{ redirect: next \} \}\)/);
  });
});

describe("nearest_mosque_retry carries its required attempt", () => {
  it("declares attempt as a required prop in the registry", () => {
    const block = registry.slice(registry.indexOf("nearest_mosque_retry"), registry.indexOf("nearest_mosque_retry") + 400);
    expect(block).toMatch(/attempt:\s*number/);
    expect(registry).toMatch(/nearest_mosque_retry:\s*\{\s*required:\s*\[[^\]]*"attempt"/);
  });

  it("emits the attempt number on every retry", () => {
    const call = prayer.slice(prayer.indexOf('track("nearest_mosque_retry"'), prayer.indexOf('track("nearest_mosque_retry"') + 120);
    expect(call).toMatch(/attempt:/);
  });
});
