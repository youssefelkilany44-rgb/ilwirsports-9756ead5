import { describe, expect, it } from "vitest";
import { stripOAuthCallbackNext } from "@/integrations/lovable/index";
import { readCallbackTokens } from "@/lib/oauth-callback-tokens";

const JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2ln";

describe("Google OAuth redirect URL", () => {
  it("keeps the allowlisted callback exact and carries next separately", () => {
    const { redirectTo, next } = stripOAuthCallbackNext(
      "https://ilwirsports.app/auth/callback?next=%2Fprofile",
      "https://ilwirsports.app",
    );
    expect(redirectTo).toBe("https://ilwirsports.app/auth/callback");
    expect(next).toBe("/profile");
  });

  it("leaves a bare callback untouched", () => {
    const { redirectTo, next } = stripOAuthCallbackNext(
      "https://ilwirsports.app/auth/callback",
      "https://ilwirsports.app",
    );
    expect(redirectTo).toBe("https://ilwirsports.app/auth/callback");
    expect(next).toBeNull();
  });
});

describe("implicit OAuth token parsing", () => {
  it("accepts an opaque refresh token next to a JWT access token", () => {
    expect(
      readCallbackTokens(`https://ilwirsports.app/auth/callback#access_token=${JWT}&refresh_token=v1.opaque-refresh`),
    ).toEqual({ access_token: JWT, refresh_token: "v1.opaque-refresh" });
  });
});
