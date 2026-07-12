/**
 * Unit tests focused on extractStatus correctly handling non-auth HTTP
 * statuses (3xx redirects, 429 rate-limit, 5xx) WITHOUT letting them slip
 * into isAuthError as auth lapses.
 */
import { describe, expect, it } from "vitest";
import { extractStatus, isAuthError } from "@/lib/query-client";

describe("extractStatus — non-auth status codes", () => {
  for (const status of [
    301, 302, 304, 307, 308, 400, 404, 408, 409, 422, 429, 500, 502, 503, 504,
  ]) {
    it(`reads ${status} from a Response and isAuthError === false`, () => {
      const res = new Response("", { status });
      expect(extractStatus(res)).toBe(status);
      expect(isAuthError(res)).toBe(false);
    });

    it(`reads ${status} from { status } object and isAuthError === false`, () => {
      const err = { status, message: `HTTP ${status}` };
      expect(extractStatus(err)).toBe(status);
      expect(isAuthError(err)).toBe(false);
    });

    it(`reads ${status} from .response.status and isAuthError === false`, () => {
      const err = { response: { status }, message: "boom" };
      expect(extractStatus(err)).toBe(status);
      expect(isAuthError(err)).toBe(false);
    });
  }

  it("429 rate-limit error from fetch is not an auth lapse", () => {
    const err = Object.assign(new Error("status: 429 Too Many Requests"), {
      statusCode: 429,
    });
    expect(extractStatus(err)).toBe(429);
    expect(isAuthError(err)).toBe(false);
  });

  it("redirect-shaped errors are never classified as auth", () => {
    expect(isAuthError(new Error("HTTP 301 Moved Permanently"))).toBe(false);
    expect(isAuthError(new Error("HTTP 302 Found"))).toBe(false);
    expect(isAuthError(new Error("HTTP 308 Permanent Redirect"))).toBe(false);
  });

  it("undefined / non-object / empty inputs return undefined", () => {
    expect(extractStatus(undefined)).toBeUndefined();
    expect(extractStatus(null)).toBeUndefined();
    expect(extractStatus("nope")).toBeUndefined();
    expect(extractStatus(42)).toBeUndefined();
    expect(extractStatus({})).toBeUndefined();
  });

  it("does not pull random 3-digit numbers from messages", () => {
    expect(extractStatus(new Error("Found 429 results in 200 ms"))).toBeUndefined();
    expect(extractStatus(new Error("user id 401abc"))).toBeUndefined();
  });
});
