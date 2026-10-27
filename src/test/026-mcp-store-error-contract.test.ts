/**
 * Spec 026 T062 — the store MCP tools keep one error contract.
 *
 * Two rules, both cheap to break and expensive to debug:
 *   1. a tool that catches must format the failure through a safe helper
 *      (`safeStoreToolError`, or the local `safeDatabaseError` that predates it),
 *      never by returning the raw `error.message` to the MCP caller;
 *   2. the code a caller branches on survives the trip.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { safeStoreToolError } from "@/lib/mcp/tools/_safe-store-error";

const TOOLS_DIR = resolve(process.cwd(), "src/lib/mcp/tools");
const STORE_TOOLS = readdirSync(TOOLS_DIR).filter(
  (name) => name.startsWith("store-") && name.endsWith(".ts"),
);

function source(name: string) {
  return readFileSync(resolve(TOOLS_DIR, name), "utf8");
}

describe("026 T062 store MCP error contract", () => {
  it("has store tools to check", () => {
    expect(STORE_TOOLS.length).toBeGreaterThan(20);
  });

  it("every store tool that catches formats the failure through a safe helper", () => {
    const offenders = STORE_TOOLS.filter((name) => {
      const text = source(name);
      if (!/\bcatch\b/.test(text)) return false;
      return !/safeStoreToolError|safeDatabaseError|errorResult\(/.test(text);
    });
    expect(offenders).toEqual([]);
  });

  it("no store tool hands a raw exception message to the caller", () => {
    const offenders = STORE_TOOLS.filter((name) => {
      const text = source(name);
      return (
        /errorResult\(\s*message\b/.test(text) ||
        /errorResult\(\s*`\$\{[^}]*\.message\}/.test(text) ||
        /message:\s*[a-zA-Z]*[eE]rror\.message/.test(text)
      );
    });
    expect(offenders).toEqual([]);
  });

  it("keeps the caller's code when the database error carries none", () => {
    const result: any = safeStoreToolError("store_x", "read the product", {}, "read_failed");
    expect(result.isError).toBe(true);
    const payload = result.structuredContent ?? JSON.parse(result.content?.[0]?.text ?? "{}");
    expect(payload.error?.code).toBe("read_failed");
    // The message is ours, not Postgres's.
    expect(String(payload.error?.message ?? "")).not.toMatch(/relation|column|permission denied/i);
  });

  it("maps a known SQLSTATE to its own code instead of the fallback", () => {
    const result: any = safeStoreToolError("store_x", "read the product", { code: "42501" });
    const payload = result.structuredContent ?? JSON.parse(result.content?.[0]?.text ?? "{}");
    expect(payload.error?.code).not.toBe("uncaught");
    expect(String(payload.error?.code ?? "")).toMatch(/^[a-z0-9_]{2,64}$/);
  });
});
