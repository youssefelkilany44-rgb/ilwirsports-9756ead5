// 021 T026 / FR-012 — there is ONE staff-role check. Two copies existed; they
// differed: one failed closed on an RPC error ("Role check failed."), the other
// swallowed the error and reported "Forbidden", hiding a real outage. This test
// pins the correct behaviour and proves the consolidated helper has it.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

/** A fake Supabase client whose has_role RPC fails, simulating a database outage. */
function outageClient() {
  return {
    rpc: async () => ({ data: null, error: { message: "connection reset" } }),
  };
}

describe("021 T026 one staff-role check", () => {
  it("an RPC outage is reported as a role-check failure, not as Forbidden", async () => {
    const { assertStaffRole } = await import("@/lib/staff-guard.server");
    await expect(assertStaffRole(outageClient() as any, "u1")).rejects.toThrow(/Role check failed/);
  });

  it("a genuine non-staff user is still Forbidden", async () => {
    const { assertStaffRole } = await import("@/lib/staff-guard.server");
    const notStaff = { rpc: async () => ({ data: false, error: null }) };
    await expect(assertStaffRole(notStaff as any, "u1")).rejects.toThrow(/Forbidden/);
  });

  it("the two former copies now delegate to the single helper, not their own bodies", () => {
    for (const file of ["src/lib/admin-player-command.functions.ts", "src/lib/admin-pulse.functions.ts"]) {
      const src = read(file);
      expect(src, file).toContain('from "@/lib/staff-guard.server"');
      expect(src, file).not.toMatch(/^async function assertStaffRole\(/m);
    }
  });
});
