/**
 * The Import Audit screen must not ask the database for things it will refuse.
 *
 * Two live failures on 2026-10-29 drove this:
 * - `profiles` answered 403 because the screen counted with `select=*`, and
 *   migration 20260911055745 grants SELECT only on a named column list.
 * - `club_members`, `prayer_logs` and `user_deen_settings` answered 400 because
 *   the screen ordered them by a `created_at` column they do not have.
 */
import { describe, expect, it } from "vitest";
import {
  AUDIT_TABLES,
  countColumn,
  tablesWithCreatedAt,
} from "@/lib/import-audit-tables";

const byTable = (name: string) => AUDIT_TABLES.find((t) => t.table === name)!;

describe("import audit table contract", () => {
  it("lists every table once", () => {
    const names = AUDIT_TABLES.map((t) => t.table);
    expect(new Set(names).size).toBe(names.length);
    expect(names.length).toBeGreaterThan(10);
  });

  it("counts profiles by a granted column, never select=*", () => {
    expect(byTable("profiles").countBy).toBe("id");
    expect(countColumn(byTable("profiles"))).toBe("id");
  });

  it("counts every other table with the default projection", () => {
    for (const t of AUDIT_TABLES) {
      if (t.table === "profiles") continue;
      expect(countColumn(t)).toBe("*");
    }
  });

  it("skips exactly the three tables that have no created_at", () => {
    const skipped = AUDIT_TABLES.filter((t) => t.hasCreatedAt === false)
      .map((t) => t.table)
      .sort();
    expect(skipped).toEqual(["club_members", "prayer_logs", "user_deen_settings"]);
    const probed = tablesWithCreatedAt().map((t) => t.table);
    for (const name of skipped) expect(probed).not.toContain(name);
    expect(probed.length).toBe(AUDIT_TABLES.length - skipped.length);
  });

  it("expects a whole, non-negative row count for every table", () => {
    for (const t of AUDIT_TABLES) {
      expect(Number.isInteger(t.expected)).toBe(true);
      expect(t.expected).toBeGreaterThanOrEqual(0);
      expect(t.conflict).toMatch(/^DO (NOTHING|UPDATE)$/);
    }
  });
});
