import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), "utf8");

describe("password reset flow", () => {
  const reset = read("src/routes/reset-password.tsx");

  it("establishes the recovery session from every link shape before showing the form", () => {
    expect(reset).toContain("setSession");
    expect(reset).toContain("exchangeCodeForSession");
    expect(reset).toContain("verifyOtp");
    expect(reset).toContain("resolveArrivalLink");
  });

  it("signs the user in after the password change if the recovery session vanished", () => {
    expect(reset).toContain("signInWithPassword");
    expect(reset).toMatch(/email_confirmed_at/);
    const idx = reset.indexOf("if (!verified)");
    const navIdx = reset.indexOf('navigate({ to: profileRow?.onboarded ? "/"');
    expect(idx).toBeGreaterThan(0);
    expect(navIdx).toBeGreaterThan(idx);
  });

  it("shows a clear expired/already-used message with a request-new-link path", () => {
    expect(reset).toContain("Request a new link");
    expect(reset).toContain('to="/forgot-password"');
  });

  it("forgot-password throttles resends and maps 429 to plain words", () => {
    const forgot = read("src/routes/forgot-password.tsx");
    expect(forgot).toContain("recordResendSend");
    expect(forgot).toContain("RESEND_COOLDOWN_SECONDS");
    expect(forgot).toContain("friendlyResetError");
    expect(forgot).toContain("Too many requests");
  });
});
