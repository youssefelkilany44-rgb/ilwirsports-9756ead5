/**
 * Regression — password reset must not be completable before the email is
 * verified. The gate lives in src/routes/reset-password.tsx: after a
 * successful updateUser(), we check email_confirmed_at; if missing, we
 * sign the user out and show the "verify your email" panel instead of
 * routing into the app.
 *
 * This test fails if a future edit removes the gate or stops signing the
 * user out, which is the only mechanism preventing an unverified user
 * from gaining a live session via a recovery link.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const SRC = fs.readFileSync(
  path.join(process.cwd(), "src", "routes", "reset-password.tsx"),
  "utf8",
);

describe("password reset email-verify gate", () => {
  it("checks email_confirmed_at after updateUser", () => {
    expect(SRC).toMatch(/email_confirmed_at/);
  });

  it("signs the user out when verification is missing", () => {
    // The gate must invalidate the session so the unverified user does not
    // remain authenticated after the password update.
    const updateBlock = SRC.split("updateUser")[1] ?? "";
    expect(updateBlock).toMatch(/signOut\s*\(/);
  });

  it("does NOT navigate into the app before verification is confirmed", () => {
    // The navigate({ to: "/" | "/onboarding" }) must come AFTER the
    // verified check, never before.
    const idx = SRC.indexOf("if (!verified)");
    const navIdx = SRC.indexOf('navigate({ to: profileRow?.onboarded ? "/"');
    expect(idx).toBeGreaterThan(0);
    expect(navIdx).toBeGreaterThan(idx);
  });
});
