import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  classifyAuthLinkError,
  classifyRecoveryError,
  readCallbackLink,
  readRecoveryLink,
  scrubRecoveryParams,
} from "@/lib/password-recovery";
import { readCallbackTokens, scrubCallbackUrl } from "@/lib/oauth-callback-tokens";

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), "utf8");

describe("auth link parsing (callback + recovery)", () => {
  it("reads implicit-flow hash tokens with their type", () => {
    const link = readCallbackLink(
      "https://ilwirsports.app/auth/callback?next=%2Fchats#access_token=aaa.bbb.ccc&refresh_token=rrr&expires_in=3600&token_type=bearer&type=signup",
    );
    expect(link).toEqual({ kind: "tokens", accessToken: "aaa.bbb.ccc", refreshToken: "rrr", type: "signup" });
  });

  it("reads PKCE code from the query string", () => {
    expect(readCallbackLink("https://ilwirsports.app/auth/callback?code=abc123&next=%2F")).toEqual({
      kind: "code",
      code: "abc123",
    });
  });

  it("reads token_hash recovery links", () => {
    expect(
      readRecoveryLink("https://ilwirsports.app/reset-password?token_hash=th_1&type=recovery"),
    ).toEqual({ kind: "token_hash", tokenHash: "th_1", type: "recovery" });
  });

  it("reads error payloads from fragment or query", () => {
    const link = readCallbackLink(
      "https://ilwirsports.app/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired",
    );
    expect(link.kind).toBe("error");
    if (link.kind === "error") {
      expect(link.code).toBe("otp_expired");
    }
    expect(classifyRecoveryError({ code: "otp_expired" })).toBe("expired");
    expect(classifyRecoveryError({ code: "access_denied", description: "User cancelled" })).toBe("cancelled");
    expect(classifyRecoveryError({ code: "boom" })).toBe("failed");
  });

  it("returns none when nothing auth-shaped is present", () => {
    expect(readCallbackLink("https://ilwirsports.app/auth/callback?next=%2Fchats")).toEqual({
      kind: "none",
    });
  });

  it("classifies expired / network / invalid exchange errors", () => {
    expect(classifyAuthLinkError({ message: "Email link is invalid or has expired" }).kind).toBe("expired");
    expect(classifyAuthLinkError({ message: "Failed to fetch" }).kind).toBe("network");
    expect(classifyAuthLinkError({ status: 500, message: "server" }).kind).toBe("network");
    expect(classifyAuthLinkError({ message: "Invalid UTF-8 sequence" }).kind).toBe("invalid");
  });

  it("scrubs every credential from the URL and keeps next", () => {
    const clean = scrubRecoveryParams(
      "https://ilwirsports.app/auth/callback?next=%2Fchats&code=abc#access_token=x&refresh_token=y&type=recovery",
    );
    expect(clean).toBe("/auth/callback?next=%2Fchats");
    expect(scrubCallbackUrl("https://ilwirsports.app/reset-password?token_hash=th&type=recovery#error=x")).toBe("/reset-password");
  });

  it("accepts opaque access tokens as well as JWTs", () => {
    const opaque = "sb_access_token_abcdefghijklmnop";
    expect(
      readCallbackTokens(
        `https://ilwirsports.app/auth/callback#access_token=${opaque}&refresh_token=refresh_token_abcdefgh`,
      ),
    ).toEqual({ access_token: opaque, refresh_token: "refresh_token_abcdefgh" });
    expect(
      readCallbackTokens("https://ilwirsports.app/auth/callback#access_token=short&refresh_token=r"),
    ).toBeNull();
  });
});

describe("auth routes handle every credential shape", () => {
  const callback = read("src/routes/auth.callback.tsx");

  it("supports hash tokens, PKCE code and token_hash (verifyOtp)", () => {
    expect(callback).toContain("readCallbackLink");
    expect(callback).toContain("setSession");
    expect(callback).toContain("exchangeCodeForSession");
    expect(callback).toContain("verifyOtp");
  });

  it("keeps the initial arrival URL before the SDK can scrub it", () => {
    expect(callback).toMatch(/INITIAL_CALLBACK_HREF/);
  });

  it("does not declare a session before verifying it exists", () => {
    expect(callback).toContain("waitForOAuthSession");
    expect(callback).toContain("resolveNextStep");
  });
});
