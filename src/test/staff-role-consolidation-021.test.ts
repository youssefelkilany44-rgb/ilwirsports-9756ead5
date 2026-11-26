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

  it.each(["false", "true", 1, 0, [], {}, [false], null, undefined].map(data => ({ data })))(
    "rejects malformed role RPC data ($data) as an authorization check failure",
    async ({ data }) => {
      const { assertStaffRole } = await import("@/lib/staff-guard.server");
      const calls: string[] = [];
      const client = { rpc: async (_name: string, input: { _role: string }) => {
        calls.push(input._role);
        return { data, error: null };
      } };
      await expect(assertStaffRole(client, "u1", ["admin", "moderator"])).rejects.toThrow(/Role check failed/);
      expect(calls).toEqual(["admin"]);
    },
  );

  it("grants only a literal true for the requested role after genuine false results", async () => {
    const { assertStaffRole } = await import("@/lib/staff-guard.server");
    const calls: string[] = [];
    const client = { rpc: async (_name: string, input: { _user_id: string; _role: string }) => {
      expect(input._user_id).toBe("u1");
      calls.push(input._role);
      return { data: input._role === "moderator", error: null };
    } };
    await expect(assertStaffRole(client, "u1", ["admin", "moderator"])).resolves.toBe("moderator");
    expect(calls).toEqual(["admin", "moderator"]);
  });

  it("refuses even literal true when the RPC also reports an error", async () => {
    const { assertStaffRole } = await import("@/lib/staff-guard.server");
    const client = { rpc: async () => ({ data: true, error: { message: "fixture outage" } }) };
    await expect(assertStaffRole(client, "u1", ["admin"])).rejects.toThrow(/Role check failed/);
  });

  it("the two former copies now delegate to the single helper, not their own bodies", () => {
    for (const file of ["src/lib/admin-player-command.functions.ts", "src/lib/admin-pulse.functions.ts"]) {
      const src = read(file);
      expect(src, file).toContain('from "@/lib/staff-guard.server"');
      expect(src, file).not.toMatch(/^async function assertStaffRole\(/m);
    }
  });
});
