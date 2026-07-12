/**
 * Unit tests for `withAdminErrorReporting`:
 *  - sanitizeArgs strips/redacts sensitive fields and truncates long strings
 *  - critical handlers throw `[CRITICAL] ...` (so client toast fires)
 *  - non-critical handlers throw plain message (no toast)
 *  - reportServerError payload includes action, sanitized args, critical flag
 *  - reportServerError dedupes identical failures within 30s window
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the server reporter BEFORE importing the wrapper.
const reportSpy = vi.fn().mockResolvedValue(undefined);
vi.mock("@/lib/error-reporter.server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/error-reporter.server")>(
    "@/lib/error-reporter.server",
  );
  return {
    ...actual,
    reportServerError: (p: unknown) => reportSpy(p),
  };
});

import { sanitizeArgs, withAdminErrorReporting } from "@/lib/admin/_report";
import { handleAdminRpcError } from "@/lib/admin/handle-rpc-error";

const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }));

beforeEach(() => {
  reportSpy.mockClear();
  toastError.mockClear();
});

describe("sanitizeArgs", () => {
  it("redacts sensitive keys and truncates long strings", () => {
    const long = "x".repeat(800);
    const out = sanitizeArgs({
      userId: "abc",
      password: "secret",
      access_token: "tok",
      apiKey: "k",
      note: long,
      nested: { refresh_token: "r", ok: 1 },
    }) as Record<string, any>;
    expect(out.password).toBe("[redacted]");
    expect(out.access_token).toBe("[redacted]");
    expect(out.apiKey).toBe("[redacted]");
    expect(out.userId).toBe("abc");
    expect(out.note.endsWith("…")).toBe(true);
    expect(out.note.length).toBeLessThanOrEqual(501);
    expect(out.nested.refresh_token).toBe("[redacted]");
    expect(out.nested.ok).toBe(1);
  });
});

describe("withAdminErrorReporting", () => {
  it("returns value on success without reporting", async () => {
    const v = await withAdminErrorReporting({ action: "ok" }, async () => 42);
    expect(v).toBe(42);
    expect(reportSpy).not.toHaveBeenCalled();
  });

  it("critical: throws [CRITICAL] and reports sanitized payload", async () => {
    await expect(
      withAdminErrorReporting(
        { action: "backfillMissionXp", args: { token: "t", userId: "u1" }, critical: true },
        async () => {
          throw new Error("boom");
        },
      ),
    ).rejects.toThrow(/^\[CRITICAL\] backfillMissionXp: boom$/);

    expect(reportSpy).toHaveBeenCalledTimes(1);
    const payload = reportSpy.mock.calls[0][0];
    expect(payload.source).toBe("admin-rpc");
    expect(payload.message).toBe("backfillMissionXp: boom");
    expect(payload.context.action).toBe("backfillMissionXp");
    expect(payload.context.critical).toBe(true);
    expect(payload.context.args.token).toBe("[redacted]");
    expect(payload.context.args.userId).toBe("u1");
  });

  it("non-critical: throws plain message, critical flag false in payload", async () => {
    await expect(
      withAdminErrorReporting({ action: "listX", args: { q: "hi" } }, async () => {
        throw new Error("nope");
      }),
    ).rejects.toThrow(/^listX: nope$/);
    const payload = reportSpy.mock.calls[0][0];
    expect(payload.context.critical).toBe(false);
  });

  it("handleAdminRpcError toasts ONLY for [CRITICAL]", () => {
    // critical → toast
    expect(() => handleAdminRpcError(new Error("[CRITICAL] doThing: nope"))).toThrow();
    expect(toastError).toHaveBeenCalledTimes(1);
    // non-critical → no toast
    expect(() => handleAdminRpcError(new Error("doThing: nope"))).toThrow();
    expect(toastError).toHaveBeenCalledTimes(1);
  });
});

describe("reportServerError dedupe (30s window)", () => {
  it("collapses identical failures within window, then re-fires after", async () => {
    vi.useFakeTimers();
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    // The real reporter logs structured `[server-error]` once per non-deduped
    // call before attempting the admin RPC. Counting those logs is a robust
    // proxy for "did dedupe collapse the call?" without needing to mock
    // the admin client (which is hard to intercept post-import).
    const { reportServerError } = await vi.importActual<
      typeof import("@/lib/error-reporter.server")
    >("@/lib/error-reporter.server");
    const p = { source: "admin-rpc", message: `dedupe-${Date.now()}: boom` };

    await reportServerError(p);
    await reportServerError(p);
    const firstWindow = consoleSpy.mock.calls.filter(
      (c) => typeof c[0] === "string" && c[0].startsWith("[server-error]"),
    ).length;
    expect(firstWindow).toBe(1);

    vi.setSystemTime(Date.now() + 31_000);
    await reportServerError(p);
    const secondWindow = consoleSpy.mock.calls.filter(
      (c) => typeof c[0] === "string" && c[0].startsWith("[server-error]"),
    ).length;
    expect(secondWindow).toBe(2);
    consoleSpy.mockRestore();
    vi.useRealTimers();
  });
});
