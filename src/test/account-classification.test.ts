import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inRealPlayerScope, selectMetricProfiles } from "@/lib/admin-metric-scope";

// T024 / FR-009 — internal and test accounts are excluded from real-player
// metrics, an orphan profile is never counted as a real player, and a
// classification change is audited and reversible.
const ROOT = process.cwd();
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");

const kinds = new Map<string, string>([
  ["real-1", "real"],
  ["real-2", "real"],
  ["internal-1", "internal"],
  ["test-1", "test"],
  ["unclassified-1", "needs_classification"],
]);
// An orphan cannot hold a classification (FK to auth.users), so it has no entry.
const orphans = new Set<string>(["orphan-1"]);
const rows = [
  { id: "real-1" },
  { id: "real-2" },
  { id: "internal-1" },
  { id: "test-1" },
  { id: "unclassified-1" },
  { id: "orphan-1" },
];

describe("T024 / FR-009: real-player metric scope", () => {
  it("counts only account_kind='real' by default", () => {
    const kept = selectMetricProfiles(rows, kinds, orphans, false).map((r) => r.id);
    expect(kept).toEqual(["real-1", "real-2"]);
  });

  it("excludes internal, test and needs_classification by default", () => {
    const kept = new Set(selectMetricProfiles(rows, kinds, orphans, false).map((r) => r.id));
    expect(kept.has("internal-1")).toBe(false);
    expect(kept.has("test-1")).toBe(false);
    expect(kept.has("unclassified-1")).toBe(false);
  });

  it("the widened staff scope re-admits internal and test but never an orphan", () => {
    const kept = new Set(selectMetricProfiles(rows, kinds, orphans, true).map((r) => r.id));
    expect(kept.has("internal-1")).toBe(true);
    expect(kept.has("test-1")).toBe(true);
    // T023 / FR-008: an orphan is a data-integrity condition, not a label.
    expect(kept.has("orphan-1")).toBe(false);
  });

  it("negative control: dropping the orphan set would count the orphan as internal", () => {
    const noOrphans = new Set<string>();
    const kept = new Set(selectMetricProfiles(rows, kinds, noOrphans, true).map((r) => r.id));
    expect(kept.has("orphan-1")).toBe(true);
  });

  it("inRealPlayerScope refuses an orphan even if a stale classification says real", () => {
    const staleKinds = new Map(kinds);
    staleKinds.set("orphan-1", "real");
    expect(inRealPlayerScope("orphan-1", staleKinds, orphans)).toBe(false);
    expect(inRealPlayerScope("real-1", staleKinds, orphans)).toBe(true);
  });

  it("inRealPlayerScope refuses null and unknown ids", () => {
    expect(inRealPlayerScope(null, kinds, orphans)).toBe(false);
    expect(inRealPlayerScope(undefined, kinds, orphans)).toBe(false);
    expect(inRealPlayerScope("nobody", kinds, orphans)).toBe(false);
  });
});

describe("T024 / FR-009: the atlas metric path uses the shared predicate", () => {
  const src = read("src/lib/admin-users-geo.functions.ts");

  it("selects profiles through selectMetricProfiles instead of an inline filter", () => {
    expect(src).toContain("selectMetricProfiles");
    // Negative control: the old inline shape must be gone.
    expect(src).not.toContain('rawProfiles.filter((p: any) => kindByUser.get(p.id) === "real")');
  });

  it("reads the orphan set from the staff-gated integrity report", () => {
    expect(src).toContain("get_profile_integrity_report");
    expect(src).toContain("orphanScope");
  });

  it("reports the orphan scope honestly instead of assuming it was applied", () => {
    expect(src).toContain('"unknown"');
    expect(src).toContain("excludedOrphans");
  });
});

describe("T024 / FR-009: a classification change is audited and reversible", () => {
  const sql = read("supabase/migrations/20260702214431_92eef59e-ad4b-4e19-83c2-27d47eb3c143.sql");

  it("writes an admin_audit_log row with action 'account_classified'", () => {
    expect(sql).toContain("INSERT INTO public.admin_audit_log");
    expect(sql).toContain("'account_classified'");
  });

  it("is reversible: an upsert means any kind can be set again on the same user", () => {
    expect(sql).toContain("ON CONFLICT (user_id) DO UPDATE");
    expect(sql).toContain("account_kind = EXCLUDED.account_kind");
  });

  it("is gated: only admin or moderator may classify, and anon is revoked", () => {
    expect(sql).toContain("public.has_role(_actor, 'admin'::public.app_role)");
    expect(sql).toContain("public.has_role(_actor, 'moderator'::public.app_role)");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.classify_account");
    expect(sql).toContain("FROM PUBLIC, anon");
  });

  it("the server fn gates the role before calling the RPC", () => {
    const fn = read("src/lib/admin-player-command.functions.ts");
    const idx = fn.indexOf("export const classifyAccount");
    expect(idx).toBeGreaterThan(-1);
    const body = fn.slice(idx, idx + 1200);
    expect(body).toContain("assertStaffRole");
    expect(body).toContain('rpc("classify_account"');
  });
});
