import { describe, it, expect, vi, beforeEach } from "vitest";

const errorSpy = vi.fn();
const successSpy = vi.fn();

vi.mock("sonner", () => ({
  toast: {
    error: (...args: unknown[]) => errorSpy(...args),
    success: (...args: unknown[]) => successSpy(...args),
  },
}));

vi.mock("@/lib/clipboard", () => ({
  copyTextWithFallback: vi.fn(async () => true),
}));

import { showServerFnErrorToast } from "@/lib/serverfn-error-toast";

describe("showServerFnErrorToast", () => {
  beforeEach(() => {
    errorSpy.mockReset();
    successSpy.mockReset();
  });

  it("renders server message + ref (correlationId@failedStep) exactly", () => {
    showServerFnErrorToast({
      title: "Could not save",
      error: "invalid_payload: title is required",
      correlationId: "abc-123",
      failedStep: "validate_payload",
    });
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const [title, opts] = errorSpy.mock.calls[0] as [string, any];
    expect(title).toBe("Could not save");
    expect(opts.description).toBe(
      "invalid_payload: title is required (ref: abc-123@validate_payload)",
    );
    expect(opts.cancel).toMatchObject({ label: "Copy ref" });
  });

  it("omits ref tag when correlationId is missing", () => {
    showServerFnErrorToast({ title: "Oops", error: "boom" });
    const [, opts] = errorSpy.mock.calls[0] as [string, any];
    expect(opts.description).toBe("boom");
    expect(opts.cancel).toBeUndefined();
  });

  it("falls back to generic message when error absent", () => {
    showServerFnErrorToast({ title: "X", correlationId: "cid-1" });
    const [, opts] = errorSpy.mock.calls[0] as [string, any];
    expect(opts.description).toBe("Something went wrong (ref: cid-1)");
  });

  it("Copy ref copies cid@step and shows success toast", async () => {
    const { copyTextWithFallback } = await import("@/lib/clipboard");
    showServerFnErrorToast({
      title: "T",
      error: "e",
      correlationId: "cid-9",
      failedStep: "step-2",
    });
    const [, opts] = errorSpy.mock.calls[0] as [string, any];
    await opts.cancel.onClick();
    expect(copyTextWithFallback).toHaveBeenCalledWith("cid-9@step-2");
    expect(successSpy).toHaveBeenCalledWith("Reference copied");
  });
});
