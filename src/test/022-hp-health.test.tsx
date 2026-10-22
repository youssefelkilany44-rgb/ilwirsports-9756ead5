/**
 * 022 / lane HP / T112 — `/admin/payments-health` shows credential PRESENCE, never values.
 *
 * The page is the owner's pre-flight before a live flip: it must answer "which
 * environment am I in, and are the live secrets present?" without ever printing a
 * secret, and it must not be able to change anything (a mode toggle button here
 * would be a one-click way to spend real money).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const src = readFileSync("src/routes/admin.payments-health.tsx", "utf8");

describe("payments health is a read-only presence report", () => {
  it("shows the current mode", () => {
    expect(src).toMatch(/railHealth\?\.mode/);
  });

  it("reports present/absent per environment", () => {
    expect(src).toMatch(/payments\.health\.present/);
    expect(src).toMatch(/payments\.health\.absent/);
  });

  it("warns when the same value is shared across environments", () => {
    expect(src).toMatch(/shared-var|shared var|sharedVar/i);
  });

  it("has no mutation: no insert, update, delete or mutating rpc", () => {
    expect(src).not.toMatch(/\.(insert|update|upsert|delete)\s*\(/);
    expect(src).not.toMatch(/setHitpayMode|hitpay_mode\s*=|HITPAY_MODE\s*=/);
  });

  it("never renders a secret value — only names and booleans", () => {
    // A key/salt value would have to come from a variable that holds one; the
    // page only ever renders the credential NAME and a present/absent flag.
    expect(src).not.toMatch(/apiKeyValue|saltValue|secretValue|\.value\s*}\s*<\/code>/);
    expect(src).not.toMatch(/sk_live_|sk_test_|whsec_/);
  });
});
