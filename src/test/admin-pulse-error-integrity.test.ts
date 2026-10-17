import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const server = readFileSync(join(process.cwd(), "src/lib/admin-pulse.functions.ts"), "utf8");
const ui = readFileSync(join(process.cwd(), "src/components/admin/LivePlayerPulse.tsx"), "utf8");
const staffGuard = readFileSync(join(process.cwd(), "src/lib/staff-guard.server.ts"), "utf8");

describe("admin pulse multi-query integrity", () => {
  it("does not turn an RPC infrastructure failure into Forbidden", () => {
    // 021 T026: the staff-role check is now ONE canonical helper. The same behaviour is
    // asserted on that helper (an RPC failure is "Role check failed", never "Forbidden"),
    // and admin-pulse must delegate to it instead of carrying its own copy.
    expect(staffGuard).toMatch(/const \{ data, error \} = await supabase\.rpc\("has_role"/);
    expect(staffGuard).toContain("Role check failed");
    expect(server).toContain('from "@/lib/staff-guard.server"');
    expect(server).not.toMatch(/^async function assertStaffRole\(/m);
  });

  it("checks every primary result before computing eligibility or counts", () => {
    const start = server.indexOf("const [classRes");
    const end = server.indexOf("const kindByUser", start);
    const batch = server.slice(start, end);
    for (const label of [
      "classifications",
      "presence",
      "new profiles",
      "onboarding",
      "joins",
      "attendance",
      "support threads",
      "support messages",
      "suspensions",
    ]) {
      expect(batch, label).toContain(label);
    }
    expect(batch).toContain("throwOnQueryError");
  });

  it("checks enrichment and payment query errors too", () => {
    for (const marker of [
      "profile enrichment",
      "reports",
      "payment audits",
      "pending payment count",
      "payment owners",
    ]) {
      expect(server, marker).toContain(marker);
    }
  });

  it("supervises the no-events empty state when the query failed", () => {
    expect(ui).toMatch(/q\.isError/);
    expect(ui).toMatch(/q\.isLoading/);
    expect(ui).not.toMatch(/q\.isError[\s\S]{0,500}No events yet/);
  });
});
