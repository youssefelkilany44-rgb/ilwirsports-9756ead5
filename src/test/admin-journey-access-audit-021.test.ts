// 021 T035 / FR-019 — reading a user's journey is itself audited: one durable row per request,
// a distinct row when the caller is denied, and never a row for a prefetch.
// Source contract: the handler is the only writer, so an extra call site would fail here.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const SRC = readFileSync(join(ROOT, "src/lib/admin-user-journey.functions.ts"), "utf8");
const handler = SRC.slice(SRC.indexOf("export const listUserJourney"));

describe("021 T035 journey access audit", () => {
  it("writes both the read and the denied action", () => {
    expect(handler).toContain('"admin.user_journey.read"');
    expect(handler).toContain('"admin.user_journey.denied"');
  });

  it("writes exactly one read row per request", () => {
    const reads = handler.split('action: "admin.user_journey.read"').length - 1;
    expect(reads).toBe(1);
  });

  it("writes exactly one denied row, before it throws", () => {
    const denied = handler.indexOf('action: "admin.user_journey.denied"');
    const gate = handler.indexOf("await assertAdmin(callerId)");
    const throwAt = handler.indexOf('throw new Error("Admin access required")');
    expect(denied).toBeGreaterThan(gate);
    expect(denied).toBeLessThan(throwAt);
  });

  it("audits to admin_audit_log with the real column names", () => {
    expect(SRC).toContain('from("admin_audit_log")');
    for (const column of ["action:", "actor_id:", "resource_type:", "resource_id:", "metadata:"]) {
      expect(SRC, column).toContain(column);
    }
    // A column that does not exist would fail at write time; these are the contract's names.
    expect(SRC).not.toContain("target_table:");
    expect(SRC).not.toContain("target_id:");
  });

  it("the audit payload carries no contact value, body or raw props", () => {
    const metadata = SRC.slice(SRC.indexOf("metadata: { limit"), SRC.indexOf("metadata: { limit") + 160);
    expect(metadata).toContain("limit");
    expect(metadata).toContain("cursorPresent");
    expect(metadata).toContain("partial");
    expect(metadata.toLowerCase()).not.toMatch(/email|phone|address|body|props/);
  });

  it("never audits from a prefetch path: the writer is inside the handler only", () => {
    // `auditJourney` is defined once and called only from inside the server-fn handler.
    const definitions = SRC.split("async function auditJourney").length - 1;
    expect(definitions).toBe(1);
    const calls = SRC.split("await auditJourney(").length - 1;
    expect(calls).toBe(2); // one read, one denied — both in the handler
    const handlerStart = SRC.indexOf("export const listUserJourney");
    expect(SRC.indexOf("await auditJourney(", handlerStart)).toBeGreaterThan(handlerStart);
  });
});
