import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { resolveWebhookSalts, resolveHitpayCredentials } from "@/lib/hitpay-mode";

/**
 * THE CUTOVER TRAP.
 *
 * Checkout resolves credentials through resolveHitpayCredentials, which prefers
 * HITPAY_LIVE_SALT / HITPAY_SANDBOX_SALT over the shared HITPAY_SALT. The
 * webhook handler read `process.env.HITPAY_SALT` directly.
 *
 * So on the day the owner adds mode-specific variables and flips HITPAY_MODE to
 * live, exactly one of two things happens:
 *
 *   HITPAY_SALT still holds the sandbox value -> every live signature fails
 *                                                verification, 401
 *   HITPAY_SALT has been removed              -> every delivery answers 500
 *                                                "Not configured"
 *
 * In both cases HitPay records a delivery, the customer's money is taken, and
 * every order stays pending. That is the outage this app has already had once,
 * and the cutover is the moment it would happen again.
 *
 * These tests sign a payload the way HitPay does and check which salts verify
 * it. They are not source greps: a grep cannot tell you that the right secret
 * was chosen.
 */

const HITPAY_SORTED_KEY_HMAC = (payload: Record<string, string>, salt: string) => {
  const src = Object.keys(payload)
    .filter((key) => key !== "hmac")
    .sort()
    .map((key) => `${key}${payload[key]}`)
    .join("");
  return createHmac("sha256", salt).update(src).digest("hex");
};

/** Verify the way the handler does, against an ordered candidate list. */
function verifiesWith(
  payload: Record<string, string>,
  candidates: ReturnType<typeof resolveWebhookSalts>,
): string | null {
  for (const candidate of candidates) {
    if (payload.hmac === HITPAY_SORTED_KEY_HMAC(payload, candidate.value)) return candidate.name;
  }
  return null;
}

function signed(salt: string) {
  const payload: Record<string, string> = {
    reference_number: "order-1",
    status: "completed",
    amount: "212.63",
  };
  payload.hmac = HITPAY_SORTED_KEY_HMAC(payload, salt);
  return payload;
}

describe("the webhook resolves its salt the way checkout resolves its credentials", () => {
  const live = { HITPAY_LIVE_SALT: "live-secret", HITPAY_LIVE_API_KEY: "live-key" };
  const sandbox = { HITPAY_SANDBOX_SALT: "sandbox-secret", HITPAY_SANDBOX_API_KEY: "sandbox-key" };

  it("verifies a LIVE delivery after a cutover, with no shared HITPAY_SALT present", () => {
    // The failure this closes. Before the fix the handler read HITPAY_SALT,
    // which is absent here, and returned 500 for every delivery.
    const env = { ...live, ...sandbox };
    const candidates = resolveWebhookSalts("live", env);
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates[0].name).toBe("HITPAY_LIVE_SALT");
    expect(verifiesWith(signed("live-secret"), candidates)).toBe("HITPAY_LIVE_SALT");
  });

  it("still verifies a SANDBOX order's webhook that lands after the cutover", () => {
    // A payment created before the flip can settle after it. Both salts are the
    // same merchant's, so a signature valid under either is authentic; whether
    // the ORDER may transition is enforced separately by its payment_mode.
    const candidates = resolveWebhookSalts("live", { ...live, ...sandbox });
    expect(verifiesWith(signed("sandbox-secret"), candidates)).toBe("HITPAY_SANDBOX_SALT");
  });

  it("REJECTS a payload signed with a salt that is not the merchant's", () => {
    // NEGATIVE CONTROL. Trying several salts must not become "accept anything".
    const candidates = resolveWebhookSalts("live", { ...live, ...sandbox });
    expect(verifiesWith(signed("an-attackers-salt"), candidates)).toBeNull();
  });

  it("prefers the current mode's salt, so the common case is the first attempt", () => {
    expect(resolveWebhookSalts("live", { ...live, ...sandbox })[0].name).toBe("HITPAY_LIVE_SALT");
    expect(resolveWebhookSalts("sandbox", { ...live, ...sandbox })[0].name).toBe(
      "HITPAY_SANDBOX_SALT",
    );
  });

  it("keeps working for today's single shared salt", () => {
    // Nothing about the current deployment may change. HITPAY_SALT alone is
    // still a complete configuration.
    const env = { HITPAY_SALT: "shared-secret" };
    const candidates = resolveWebhookSalts("sandbox", env);
    expect(candidates.map((c) => c.name)).toEqual(["HITPAY_SALT"]);
    expect(verifiesWith(signed("shared-secret"), candidates)).toBe("HITPAY_SALT");
  });

  it("does not try the same secret twice under two names", () => {
    const candidates = resolveWebhookSalts("live", {
      HITPAY_SALT: "same",
      HITPAY_LIVE_SALT: "same",
      HITPAY_SANDBOX_SALT: "  ",
    });
    expect(candidates).toHaveLength(1);
  });

  it("returns nothing at all when nothing is configured, so the handler fails closed", () => {
    expect(resolveWebhookSalts("live", {})).toEqual([]);
    expect(resolveWebhookSalts("sandbox", { HITPAY_SALT: "   " })).toEqual([]);
  });

  it("agrees with the credential resolver checkout uses", () => {
    // The whole defect was these two disagreeing. If they ever diverge again,
    // this fails.
    for (const mode of ["live", "sandbox"] as const) {
      const env = { ...live, ...sandbox };
      const credentials = resolveHitpayCredentials(mode, env);
      expect(credentials.ok).toBe(true);
      expect(resolveWebhookSalts(mode, env)[0].value).toBe(credentials.salt);
    }
  });
});

describe("the handler wires that in, and never logs a secret", () => {
  const handler = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");
  const code = handler
    .split("\n")
    .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*"))
    .join("\n");

  it("no longer reads the shared salt straight out of the environment", () => {
    expect(code).not.toContain("process.env.HITPAY_SALT");
    expect(code).toContain("resolveWebhookSaltCandidates()");
  });

  it("logs the variable NAME that verified, never the value", () => {
    expect(code).toContain("verifiedWith = candidate.name");
    expect(code).not.toMatch(/candidate\.value[^)]*log/i);
    expect(code).toContain("signature_verified_with_secondary_salt");
  });

  it("fails closed, with a message that names the variables it looked for", () => {
    expect(code).toContain("if (salts.length === 0)");
    expect(code).toContain("HITPAY_SANDBOX_SALT / HITPAY_LIVE_SALT");
    expect(code).toContain('status: 500');
  });

  it("still rejects an unverified delivery with 401 and an audit row", () => {
    // NEGATIVE CONTROL for the loop: the rejection path must survive.
    expect(code).toContain("if (!signatureVerified)");
    expect(code).toContain('action: "webhook_rejected"');
    expect(code).toContain('status: 401');
  });
});
