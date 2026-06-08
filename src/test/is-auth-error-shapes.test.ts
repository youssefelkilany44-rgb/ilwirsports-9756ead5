/**
 * isAuthError shape coverage — ensures every real-world 401/403 error
 * shape the app encounters (Supabase, PostgREST, fetch Response, plain
 * Error message variants) is classified as an auth error, so the query
 * client never silently retries on auth failures.
 */
import { describe, it, expect } from "vitest";
import { extractStatus, isAuthError } from "@/lib/query-client";

describe("isAuthError — every error shape", () => {
  describe("numeric .status / .statusCode / .code", () => {
    it.each([
      { status: 401 },
      { status: 403 },
      { statusCode: 401 },
      { statusCode: 403 },
      { code: 401 },
      { code: 403 },
    ])("auth-detects %o", (err) => {
      expect(isAuthError(err)).toBe(true);
    });

    it.each([{ status: 500 }, { status: 404 }, { status: 200 }, { statusCode: 502 }])(
      "non-auth %o",
      (err) => {
        expect(isAuthError(err)).toBe(false);
      },
    );
  });

  describe("nested Response / response / cause", () => {
    it("auth-detects e.response.status === 401", () => {
      expect(isAuthError({ response: { status: 401 } })).toBe(true);
    });
    it("auth-detects e.cause.status === 403", () => {
      expect(isAuthError({ cause: { status: 403 } })).toBe(true);
    });
    if (typeof Response !== "undefined") {
      it("auth-detects native Response 401", () => {
        const r = new Response(null, { status: 401 });
        expect(isAuthError(r)).toBe(true);
        expect(extractStatus(r)).toBe(401);
      });
      it("auth-detects wrapped { response: Response(403) }", () => {
        expect(isAuthError({ response: new Response(null, { status: 403 }) })).toBe(true);
      });
    }
  });

  describe("string code (PostgREST style)", () => {
    it.each(["401", "403"])("auth-detects code='%s'", (code) => {
      expect(isAuthError({ code })).toBe(true);
    });
    it("ignores non-3-digit string codes", () => {
      // PGRST301/302 go through the dedicated auth-code branch (not status).
      expect(isAuthError({ code: "ABC" })).toBe(false);
    });
  });

  describe("Supabase-specific shapes", () => {
    it("auth-detects __isAuthError flag", () => {
      expect(isAuthError({ __isAuthError: true })).toBe(true);
    });
    it.each(["AuthApiError", "AuthSessionMissingError", "AuthRetryableFetchError"])(
      "auth-detects name=%s",
      (name) => {
        expect(isAuthError({ name })).toBe(true);
      },
    );
    it.each(["PGRST301", "PGRST302", "42501", "invalid_grant", "bad_jwt"])(
      "auth-detects Supabase/PostgREST auth code %s",
      (code) => {
        expect(isAuthError({ code })).toBe(true);
      },
    );
  });

  describe("string-message bodies", () => {
    it.each([
      "Unauthorized",
      "401 Unauthorized",
      "Request failed with 401",
      "Request failed with status 403",
      "HTTP 401",
      "status: 401",
      "Server returned 403",
      "Auth call failed; responded 401",
    ])("auth-detects %o", (msg) => {
      expect(isAuthError(new Error(msg))).toBe(true);
    });

    it.each([
      "Loaded 401 items",
      "Cached 403 records last sync",
      "Something went wrong",
    ])("does NOT false-positive on %o", (msg) => {
      expect(isAuthError(new Error(msg))).toBe(false);
    });
  });

  describe("extractStatus message parsing extension", () => {
    it.each([
      ["Request failed with 500", 500],
      ["Request failed with status 502", 502],
      ["responded 503", 503],
      ["errored with 504", 504],
      ["status: 500", 500],
      ["HTTP 500", 500],
    ])("extracts %o -> %i", (msg, expected) => {
      expect(extractStatus(new Error(msg))).toBe(expected);
    });

    it("returns undefined for arbitrary 3-digit numbers in text", () => {
      expect(extractStatus(new Error("Loaded 404 items"))).toBeUndefined();
    });
  });
});
