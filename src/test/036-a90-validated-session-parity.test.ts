import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { SESSION_QA_POSTGRES_PATTERN } from "@/lib/session-qa";

const db = vi.hoisted(() => ({
  result: { data: 2 as number | string | null, error: null as { message: string } | null },
  calls: [] as Array<{ name: string; args: Record<string, unknown> }>,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: vi.fn(async (name: string, args: Record<string, unknown>) => {
      db.calls.push({ name, args });
      return db.result;
    }),
  },
}));
import { getValidatedSessionSnapshot, __resetValidatedSessionSnapshotCache } from "@/lib/public-discovery-stats.server";

beforeEach(() => {
  db.result = { data: 2, error: null };
  db.calls.length = 0;
  __resetValidatedSessionSnapshotCache();
});
describe("Spec 036 A90 attendance-based public validation", () => {
  it("reads a single service-side SQL aggregate with the exact shared QA regex", async () => {
    const a = await getValidatedSessionSnapshot();
    const b = await getValidatedSessionSnapshot();
    expect(a.validatedSessions).toEqual({ state: "ok", value: 2 });
    expect(b.snapshotId).toBe(a.snapshotId);
    expect(db.calls).toEqual([{ name: "count_validated_public_sessions",
      args: { _qa_regex: SESSION_QA_POSTGRES_PATTERN } }]);
  });

  it("a true zero and an unavailable read have different states", async () => {
    db.result = { data: 0, error: null };
    expect((await getValidatedSessionSnapshot()).validatedSessions)
      .toEqual({ state: "zero", value: 0 });
    __resetValidatedSessionSnapshotCache();
    db.result = { data: null, error: { message: "offline" } };
    expect((await getValidatedSessionSnapshot()).validatedSessions)
      .toEqual({ state: "error", value: null });
  });

  it("a malformed/null RPC reply cannot become a fake zero", async () => {
    db.result = { data: null, error: null };
    expect((await getValidatedSessionSnapshot()).validatedSessions)
      .toEqual({ state: "error", value: null });
  });

  it("service-only migration counts joined review + QR once per ended real public session", () => {
    const sql = readFileSync("supabase/migrations/20261113005000_spec036_a90_validated_public_sessions.sql", "utf8");
    expect(sql).toContain("s.visibility::text = 'public'");
    expect(sql).toContain("s.end_at <= now()");
    expect(sql).toContain("s.title !~ _qa_regex");
    expect(sql).toContain("p.user_id <> s.host_id");
    expect(sql).toContain("p.status::text = 'attended' AND p.attended_at IS NOT NULL");
    expect(sql).toContain("c.source = 'review'");
    expect(sql).toContain("p.status::text = 'joined'");
    expect(sql).toContain("r.reviewer_kind = 'member'");
    expect(sql).toContain("r.status IN ('pending', 'visible')");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.count_validated_public_sessions(text)");
    expect(sql).toContain("TO service_role;");
    expect(sql).not.toContain("INSERT INTO");
  });
});
