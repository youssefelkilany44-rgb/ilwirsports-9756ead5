/**
 * Unit tests for isAuthError / extractStatus.
 * Confirms Supabase/Response shapes trigger the auth-lapse path and that
 * non-auth errors (network, validation, generic 500) are NOT misclassified.
 */
import { describe, expect, it } from "vitest";
import { extractStatus, isAuthError } from "@/lib/query-client";

describe("extractStatus", () => {
  it("reads .status from Response", () => {
    expect(extractStatus(new Response("nope", { status: 401 }))).toBe(401);
  });
  it("reads numeric .status / .statusCode / .code", () => {
    expect(extractStatus({ status: 403 })).toBe(403);
    expect(extractStatus({ statusCode: 401 })).toBe(401);
    expect(extractStatus({ code: 500 })).toBe(500);
  });
  it("reads from .response and .cause", () => {
    expect(extractStatus({ response: new Response("", { status: 403 }) })).toBe(403);
    expect(extractStatus({ cause: { status: 401 } })).toBe(401);
  });
  it("reads anchored 3-digit codes from messages", () => {
    expect(extractStatus(new Error("HTTP 401 Unauthorized"))).toBe(401);
    expect(extractStatus(new Error("status: 403"))).toBe(403);
    expect(extractStatus(new Error("403 Forbidden"))).toBe(403);
  });
  it("does NOT match arbitrary 3-digit numbers in arbitrary text", () => {
    expect(extractStatus(new Error("Loaded 404 items from cache"))).toBeUndefined();
    expect(extractStatus(new Error("user 500abc found"))).toBeUndefined();
  });
});

describe("isAuthError", () => {
  it("classifies 401/403 Response as auth", () => {
    expect(isAuthError(new Response("", { status: 401 }))).toBe(true);
    expect(isAuthError(new Response("", { status: 403 }))).toBe(true);
  });

  it("classifies '[object Response]' message as auth (TanStack wrap)", () => {
    expect(isAuthError(new Error(String(new Response("", { status: 401 }))))).toBe(true);
  });

  it("classifies Supabase AuthError shapes", () => {
    expect(isAuthError({ __isAuthError: true, message: "boom" })).toBe(true);
    expect(isAuthError({ name: "AuthApiError", message: "x" })).toBe(true);
    expect(isAuthError({ name: "AuthSessionMissingError", message: "x" })).toBe(true);
    expect(isAuthError({ name: "AuthRetryableFetchError", message: "x" })).toBe(true);
  });

  it("classifies known PostgREST / supabase auth codes", () => {
    expect(isAuthError({ code: "PGRST301", message: "JWT expired" })).toBe(true);
    expect(isAuthError({ code: "PGRST302", message: "" })).toBe(true);
    expect(isAuthError({ code: "42501", message: "rls denied" })).toBe(true);
    expect(isAuthError({ code: "invalid_grant", message: "" })).toBe(true);
    expect(isAuthError({ code: "bad_jwt", message: "" })).toBe(true);
  });

  it("classifies known auth phrases", () => {
    expect(isAuthError(new Error("Unauthorized"))).toBe(true);
    expect(isAuthError(new Error("Forbidden"))).toBe(true);
    expect(isAuthError(new Error("Auth session missing"))).toBe(true);
    expect(isAuthError(new Error("JWT expired"))).toBe(true);
    expect(isAuthError(new Error("Invalid refresh token"))).toBe(true);
  });

  it("does NOT misclassify generic 5xx / network / validation errors", () => {
    expect(isAuthError(new Response("", { status: 500 }))).toBe(false);
    expect(isAuthError(new Response("", { status: 404 }))).toBe(false);
    expect(isAuthError(new Error("Network request failed"))).toBe(false);
    expect(isAuthError(new Error("Cache expired, refetching"))).toBe(false);
    expect(isAuthError(new Error("Validation failed: name required"))).toBe(false);
    expect(isAuthError({ code: "PGRST116", message: "no rows" })).toBe(false);
    expect(isAuthError(null)).toBe(false);
    expect(isAuthError(undefined)).toBe(false);
    expect(isAuthError("Unauthorized" as unknown)).toBe(false); // strings are not classified
  });
});
