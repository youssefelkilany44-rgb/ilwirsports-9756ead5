// 021 T020 / FR-040 — the local redirect allow-list stays closed.
// A recovery link may carry a destination; it must never leave the app origin.
import { describe, expect, it } from "vitest";
import { isSafeInternalPath, safeRedirectOr } from "@/lib/redirect-allowlist";

describe("021 T020 redirect allow-list", () => {
  it("accepts internal paths only", () => {
    for (const path of ["/", "/sessions", "/store?x=1", "/settings/privacy#top", "/orders"]) {
      expect(isSafeInternalPath(path), path).toBe(true);
    }
  });

  it("rejects external, protocol-relative, backslash, script and malformed destinations", () => {
    for (const path of [
      "https://evil.example",
      "http://evil.example/x",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "data:text/html,x",
      " \t/sessions",
      "",
      null,
      undefined,
      42,
      {},
    ]) {
      expect(isSafeInternalPath(path as unknown), String(path)).toBe(false);
    }
  });

  it("falls back to an internal default instead of the hostile value", () => {
    expect(safeRedirectOr("https://evil.example")).toBe("/");
    expect(safeRedirectOr("//evil.example", "/login")).toBe("/login");
    expect(safeRedirectOr("/orders")).toBe("/orders");
    expect(safeRedirectOr("/reset-password?token=x")).toBe("/reset-password?token=x");
  });
});
