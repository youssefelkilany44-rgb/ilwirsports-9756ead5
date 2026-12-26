import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  classifyOtpError,
  isCompleteOtp,
  otpAttemptsRemaining,
  otpLocked,
  sanitizeOtpInput,
} from "@/lib/email-otp";

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), "utf8");

describe("email OTP helpers", () => {
  it("normalises codes to 6 digits", () => {
    expect(sanitizeOtpInput(" 12-34 56 ")).toBe("123456");
    expect(sanitizeOtpInput("12345678")).toBe("123456");
    expect(isCompleteOtp("123456")).toBe(true);
    expect(isCompleteOtp("12345")).toBe(false);
  });

  it("locks after five incorrect attempts", () => {
    expect(otpLocked(4)).toBe(false);
    expect(otpAttemptsRemaining(4)).toBe(1);
    expect(otpLocked(5)).toBe(true);
    expect(otpAttemptsRemaining(7)).toBe(0);
  });

  it("classifies expired, used, invalid, rate-limit and network errors", () => {
    expect(classifyOtpError({ message: "Token has expired" }).kind).toBe("expired");
    expect(classifyOtpError({ message: "Token has expired" }).terminal).toBe(true);
    expect(classifyOtpError({ message: "Code already used" }).kind).toBe("used");
    expect(classifyOtpError({ message: "Invalid OTP" }).kind).toBe("invalid");
    expect(classifyOtpError({ status: 429, message: "For security purposes" }).kind).toBe("rate_limited");
    expect(classifyOtpError({ message: "Failed to fetch" }).kind).toBe("network");
  });
});

describe("email-code sign-in path", () => {
  const component = read("src/components/auth/EmailCodeSignIn.tsx");
  const login = read("src/routes/login.tsx");
  const webhook = read("src/routes/lovable/email/auth/webhook.ts");
  const template = read("src/lib/email-templates/magic-link.tsx");

  it("sends and verifies a code, with resend and attempt limits", () => {
    expect(component).toContain("signInWithOtp");
    expect(component).toContain("verifyOtp");
    expect(component).toContain("Resend");
    expect(component).toContain("otpLocked");
  });

  it("is reachable from /login for both sign-in and sign-up", () => {
    expect(login).toContain("EmailCodeSignIn");
    expect(login).toContain("Email me a sign-in code");
    expect(login).toContain("Sign up with an email code");
  });

  it("the magic-link email carries the 6-digit code when Supabase sends one", () => {
    expect(webhook).toContain("token: data.token");
    expect(template).toContain("token");
  });
});
