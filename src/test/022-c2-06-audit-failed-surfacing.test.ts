import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { withAuditOutcome } from "@/lib/mcp/tools/_safe-store-error";

/**
 * C2-06 — a failed audit is surfaced, never silent.
 *
 * `auditProductMutation` deliberately does not block a mutation: the write has
 * already happened, and refusing it afterwards would be a lie about the state of
 * the store. But an operator whose audit row failed to write must not see a
 * clean success either — that is how an unaudited change becomes invisible.
 *
 * The server functions spread `{ audit_failed, trace_id }` into their return
 * value. The MCP tools then build a curated payload and were dropping it. These
 * tests pin the hoist and, more importantly, pin that every audited write tool
 * actually calls it.
 */

describe("withAuditOutcome", () => {
  it("leaves a clean payload untouched", () => {
    const out = withAuditOutcome({ audit_failed: false }, { product_id: "p1", changed: true });
    expect(out).toEqual({ product_id: "p1", changed: true });
    expect("audit_failed" in out).toBe(false);
  });

  it("hoists a failed audit to the top level with its trace id", () => {
    const out = withAuditOutcome(
      { audit_failed: true, trace_id: "t-123" },
      { product_id: "p1", changed: true },
    );
    expect(out).toEqual({ product_id: "p1", changed: true, audit_failed: true, trace_id: "t-123" });
  });

  it("still reports the failure when the trace id is missing", () => {
    const out = withAuditOutcome({ audit_failed: true }, { product_id: "p1" });
    expect(out.audit_failed).toBe(true);
    expect("trace_id" in out).toBe(false);
  });

  it("treats only a literal true as a failure", () => {
    // A truthy-but-not-true value must not be reported as an audit failure: the
    // caller branches on this flag, and a false positive is its own bug.
    for (const value of ["true", 1, {}, null, undefined]) {
      const out = withAuditOutcome({ audit_failed: value }, { ok: true });
      expect("audit_failed" in out, String(value)).toBe(false);
    }
  });

  it("survives a null or missing source", () => {
    expect(withAuditOutcome(null, { ok: true })).toEqual({ ok: true });
    expect(withAuditOutcome(undefined, { ok: true })).toEqual({ ok: true });
  });
});

describe("every audited store write tool surfaces the outcome", () => {
  // These are the tools whose server path calls auditProductMutation (via
  // product-authority.server.ts) and therefore has an outcome to hoist.
  const TOOLS = [
    "store-set-variants",
    "store-update-product-draft",
    "store-create-product-draft",
    "store-create-product-from-json",
    "store-attach-digital-asset",
    "store-set-product-active",
    "store-update-live-product",
  ] as const;

  for (const tool of TOOLS) {
    it(`${tool} wraps its success payload`, () => {
      const src = readFileSync(resolve(__dirname, `../lib/mcp/tools/${tool}.ts`), "utf8");
      expect(src, `${tool} must import the hoist`).toContain("withAuditOutcome");
      expect(src, `${tool} must call it on a success payload`).toMatch(/withAuditOutcome\(\s*\w/);
    });
  }

  it("the server functions they rely on still spread the audit outcome", () => {
    // If the authority stopped spreading it, every wrapper above would hoist
    // nothing and these tests would pass while the feature was dead.
    const authority = readFileSync(
      resolve(__dirname, "../lib/store/product-authority.server.ts"),
      "utf8",
    );
    const spreads = authority.match(/\.\.\.audit/g) ?? [];
    expect(spreads.length).toBeGreaterThanOrEqual(4);
    expect(authority).toContain("audit_failed: true");
    expect(authority).toContain("trace_id");
  });

  it("a failed audit never blocks the mutation", () => {
    // The contract is surface-and-continue. A throw here would turn an audit
    // outage into a store outage.
    const authority = readFileSync(
      resolve(__dirname, "../lib/store/product-authority.server.ts"),
      "utf8",
    );
    const fnStart = authority.indexOf("export async function auditProductMutation");
    expect(fnStart).toBeGreaterThan(-1);
    const fnEnd = authority.indexOf("\n}", fnStart);
    const body = authority.slice(fnStart, fnEnd);
    expect(body).toMatch(/catch/);
    expect(body).toContain("return { audit_failed: true, trace_id }");
    expect(body).not.toMatch(/throw /);
  });
});
