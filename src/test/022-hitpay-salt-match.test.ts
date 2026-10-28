import { describe, expect, it } from "vitest";
import { saltCandidateReport, saltFingerprint } from "@/lib/hitpay-mode";

/**
 * T250 / S-Z22 — `HITPAY_SALT` must equal the endpoint's salt.
 *
 * A wrong salt fails from the customer's side in exactly the same way a missing
 * one does: every delivery 401s, the money is taken, the order stays pending.
 * Presence was already reported; these tests pin the half that was missing —
 * a way to prove *match* without copying the secret out of the server.
 */
describe("022 T250 — salt match is provable without printing the salt", () => {
  // Deliberately not shaped like a provider key. An earlier draft used a
  // key-shaped fixture and the pre-push review flagged it as a committed
  // credential — correctly, in the sense that a string which looks like a secret
  // in source is a smell even when it is a fixture. Nothing here depends on the
  // value looking real.
  const SANDBOX_SALT = "fixture-salt-alpha-do-not-use";

  it("fingerprints a salt to six hex characters", async () => {
    const fp = await saltFingerprint(SANDBOX_SALT);
    expect(fp).toMatch(/^[0-9a-f]{6}$/);
  });

  it("reports name, fingerprint and length — and nothing else", async () => {
    const report = await saltCandidateReport("event", "sandbox", {
      HITPAY_SANDBOX_WEBHOOK_SALT: SANDBOX_SALT,
    });
    expect(report).toHaveLength(1);
    expect(report[0].name).toBe("HITPAY_SANDBOX_WEBHOOK_SALT");
    expect(report[0].fingerprint).toBe(await saltFingerprint(SANDBOX_SALT));
    expect(report[0].length).toBe(SANDBOX_SALT.length);
    expect(Object.keys(report[0]).sort()).toEqual(["fingerprint", "length", "name"]);
  });

  // Negative control: if the salt leaks into the serialised report, the whole
  // point of the fingerprint is defeated and this test must fail.
  it("never puts the salt, or a fragment of it, in the report", async () => {
    const report = await saltCandidateReport("event", "sandbox", {
      HITPAY_SANDBOX_WEBHOOK_SALT: SANDBOX_SALT,
    });
    const serialised = JSON.stringify(report);
    expect(serialised).not.toContain(SANDBOX_SALT);
    // Any 8-character run of the salt would also be a leak.
    for (let i = 0; i + 8 <= SANDBOX_SALT.length; i += 1) {
      expect(serialised).not.toContain(SANDBOX_SALT.slice(i, i + 8));
    }
  });

  it("gives different salts different fingerprints", async () => {
    const a = await saltCandidateReport("event", "sandbox", { HITPAY_SANDBOX_WEBHOOK_SALT: "salt-one-aaaaaaaa" });
    const b = await saltCandidateReport("event", "sandbox", { HITPAY_SANDBOX_WEBHOOK_SALT: "salt-two-bbbbbbbb" });
    expect(a[0].fingerprint).not.toBe(b[0].fingerprint);
  });

  it("collapses one salt stored under two names into one candidate", async () => {
    const report = await saltCandidateReport("event", "sandbox", {
      HITPAY_SANDBOX_WEBHOOK_SALT: SANDBOX_SALT,
      HITPAY_WEBHOOK_SALT: SANDBOX_SALT,
    });
    expect(report).toHaveLength(1);
    // The mode-specific name wins, so a delivery is credited to the right mode.
    expect(report[0].name).toBe("HITPAY_SANDBOX_WEBHOOK_SALT");
  });

  it("expands a comma-separated webhook salt into numbered candidates", async () => {
    const report = await saltCandidateReport("event", "sandbox", {
      HITPAY_SANDBOX_WEBHOOK_SALT: "first-salt-11111111, second-salt-22222222",
    });
    expect(report.map((r) => r.name)).toEqual([
      "HITPAY_SANDBOX_WEBHOOK_SALT#1",
      "HITPAY_SANDBOX_WEBHOOK_SALT#2",
    ]);
  });

  // The mode must come from the injected env. Reading process.env while the
  // salts come from an argument would label sandbox salts as live and send the
  // owner to compare against the wrong dashboard.
  it("takes the mode from the injected environment", async () => {
    const report = await saltCandidateReport("api", undefined, {
      HITPAY_MODE: "live",
      HITPAY_LIVE_SALT: "live-salt-33333333",
    });
    expect(report.map((r) => r.name)).toContain("HITPAY_LIVE_SALT");
  });

  it("reports nothing when no salt is configured", async () => {
    expect(await saltCandidateReport("event", "sandbox", {})).toEqual([]);
  });
});
