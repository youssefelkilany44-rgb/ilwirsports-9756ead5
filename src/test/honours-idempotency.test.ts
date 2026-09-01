import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("honours-idempotency migration schema check", () => {
  it("verifies unique constraint on honours_ledger", () => {
    const sqlPath = resolve(__dirname, "../../supabase/migrations/20260904030000_honours_ledger.sql");
    const content = readFileSync(sqlPath, "utf-8");
    expect(content).toContain("CONSTRAINT uq_honours_ledger_entry UNIQUE (user_id, ref_type, ref_id, reason)");
    expect(content).toContain("ON CONFLICT (user_id, ref_type, ref_id, reason) DO NOTHING");
  });
});
