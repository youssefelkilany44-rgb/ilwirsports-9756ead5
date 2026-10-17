// 021 T027 / FR-013 — the named recipient contract, listAdminRecipientIds(): admin ∪ super_admin,
// once per user. It is a wrapper over the one seam, so this pins behaviour, not duplication.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { listAdminRecipientIds } from "@/lib/notify-admins.server";

const ROOT = join(__dirname, "..", "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

/** A Supabase stub for user_roles .select(...).in(role, set): filters rows by the requested set. */
function rolesClient(rows: Array<{ user_id: string; role: string }>) {
  const calls: string[][] = [];
  return {
    calls,
    from: () => ({
      select: () => ({
        in: async (_col: string, roles: readonly string[]) => {
          calls.push([...roles]);
          return { data: rows.filter((r) => roles.includes(r.role)), error: null };
        },
      }),
    }),
  };
}

describe("021 T027 listAdminRecipientIds", () => {
  it("a super_admin-only account is a recipient", async () => {
    expect(await listAdminRecipientIds(rolesClient([{ user_id: "sa", role: "super_admin" }]) as any)).toEqual(["sa"]);
  });

  it("an admin-only account is a recipient", async () => {
    expect(await listAdminRecipientIds(rolesClient([{ user_id: "a", role: "admin" }]) as any)).toEqual(["a"]);
  });

  it("a user holding both admin and super_admin is listed once", async () => {
    const ids = await listAdminRecipientIds(rolesClient([
      { user_id: "both", role: "admin" },
      { user_id: "both", role: "super_admin" },
    ]) as any);
    expect(ids).toEqual(["both"]);
  });

  it("scoped staff are never recipients of an admin-wide alert", async () => {
    expect(await listAdminRecipientIds(rolesClient([
      { user_id: "s", role: "store_manager" },
      { user_id: "m", role: "moderator" },
      { user_id: "t", role: "tournament_manager" },
    ]) as any)).toEqual([]);
  });

  it("queries exactly the shared admin set, not a literal", async () => {
    const client = rolesClient([]);
    await listAdminRecipientIds(client as any);
    expect(client.calls[0]).toEqual(["admin", "super_admin"]);
  });

  it("the admin-wide fan-outs all read the shared set and never an admin-only literal", () => {
    for (const file of [
      "src/lib/admin.functions.ts", "src/lib/campaigns.functions.ts",
      "src/lib/membership-billing.functions.ts", "src/lib/orders.functions.ts",
      "src/lib/organizer.functions.ts", "src/lib/payments-alerts.functions.ts",
      "src/lib/visibility.functions.ts", "src/lib/notify-admins.server.ts",
    ]) {
      const src = read(file);
      expect(src, file).not.toMatch(/\.eq\("role", "admin"\)/);
      expect(src, file).not.toMatch(/\.in\("role", \["admin"\]\)/);
    }
  });
});
