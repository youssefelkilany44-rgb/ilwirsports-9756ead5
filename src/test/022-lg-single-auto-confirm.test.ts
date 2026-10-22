/**
 * 022 / lane LG / T033 — FR-043: exactly one `autoConfirmStaleMatchSheets`.
 *
 * The function existed twice, in two modules, with two different behaviours:
 * `league-sheet-confirm.functions.ts` flipped stale sheets silently with a fixed
 * 48-hour window and no audit row, while `leagues.functions.ts` took a
 * caller-supplied `older_than_hours`, gated super_admin too, and audit-logged
 * every flip. Two "silence is consent" timers is not a policy — it is a coin
 * toss about whether a season's standings were audited.
 *
 * This test pins the ONE remaining implementation: where it lives, that no other
 * export of that name exists anywhere in `src/`, that every caller points at it,
 * and that the behaviour the deleted copy was trusted for (audited, bounded
 * window, disputed sheets untouched) survived the merge.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();

const KEPT = "src/lib/league-sheet-confirm.functions.ts";
const DROPPED = "src/lib/leagues.functions.ts";
const ADMIN_PAGE = "src/routes/admin.leagues.$leagueId.tsx";

const kept = readFileSync(join(root, KEPT), "utf8");
const dropped = readFileSync(join(root, DROPPED), "utf8");
const adminPage = readFileSync(join(root, ADMIN_PAGE), "utf8");

function bodyOf(source: string, start: string, end: string): string {
  const from = source.indexOf(start);
  if (from < 0) return "";
  const to = source.indexOf(end, from + start.length);
  return source.slice(from, to < 0 ? source.length : to);
}

const KEPT_BODY = bodyOf(kept, "export const autoConfirmStaleMatchSheets", "// ─── League MVP");

/** Comments stripped: the doc block explains what the DELETED copy did, and a
 *  word in a comment must never satisfy — or fail — an assertion. */
const KEPT_CODE = KEPT_BODY.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");

describe("there is exactly one autoConfirmStaleMatchSheets", () => {
  it("lives in league-sheet-confirm.functions.ts and nowhere else", () => {
    expect(kept).toContain("export const autoConfirmStaleMatchSheets");
    // The duplicate in leagues.functions.ts is gone — not renamed, not aliased.
    expect(dropped).not.toContain("export const autoConfirmStaleMatchSheets");
    expect(dropped).not.toContain("autoConfirmStaleMatchSheets");
  });

  it("no other module re-exports or shadows the name", () => {
    const libDir = join(root, "src/lib");
    const { readdirSync, statSync } = require("node:fs") as typeof import("node:fs");
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((entry) => {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) return walk(full);
        return /\.(ts|tsx)$/.test(entry) ? [full] : [];
      });
    const owners = walk(libDir).filter((file) => {
      if (file.endsWith("022-lg-single-auto-confirm.test.ts")) return false;
      const text = readFileSync(file, "utf8");
      return /export\s+(const|function)\s+autoConfirmStaleMatchSheets/.test(text);
    });
    expect(owners).toEqual([join(root, KEPT)]);
  });

  it("every caller imports it from the one module", () => {
    // The admin console is the only caller; it must not reach for the old path.
    expect(adminPage).toContain(
      'import { autoConfirmStaleMatchSheets } from "@/lib/league-sheet-confirm.functions"',
    );
    expect(adminPage).not.toMatch(/autoConfirmStaleMatchSheets[^;]*from "@\/lib\/leagues\.functions"/);
    expect(adminPage).toContain("useServerFn(autoConfirmStaleMatchSheets)");
  });
});

describe("the one implementation keeps the behaviour both copies were trusted for", () => {
  it("is organizer-or-admin gated, and super_admin too", () => {
    expect(KEPT_BODY).toContain("SHEET_ORGANIZER_ONLY_MESSAGE");
    expect(KEPT_BODY).toContain('has_role",');
    expect(KEPT_BODY).toContain('_role: "admin"');
    // The deleted copy also let a super_admin through; that reach is preserved.
    expect(KEPT_BODY).toContain('_role: "super_admin"');
  });

  it("uses the one documented window, not a caller-supplied one", () => {
    expect(KEPT_CODE).toContain("SHEET_AUTO_CONFIRM_HOURS");
    expect(KEPT_CODE).not.toContain("older_than_hours");
    // The input validator accepts a season id and NOTHING else — no threshold,
    // no override. A 1-hour "recovery" that confirms sheets the opponent never
    // saw is the failure mode a caller-supplied threshold invites.
    const validator = KEPT_CODE.slice(
      KEPT_CODE.indexOf("inputValidator"),
      KEPT_CODE.indexOf("handler"),
    );
    expect(validator).not.toMatch(/hours/i);
    // The cutoff is derived from the constant, never from the request.
    expect(KEPT_CODE).toMatch(
      /SHEET_AUTO_CONFIRM_HOURS \* 60 \* 60 \* 1000/,
    );
    expect(KEPT_CODE).not.toMatch(/data\.\w*hours/i);
  });

  it("flips only pending_confirm sheets, so a dispute is never auto-resolved", () => {
    expect(KEPT_BODY).toContain('.eq("sheet_status", "pending_confirm")');
    expect(KEPT_BODY).toContain('"sheet_submitted_at"');
    // The update is conditional on the status, so a sheet disputed between the
    // read and the write cannot be flipped.
    expect(KEPT_BODY).toMatch(/\.update\(\{[^}]*sheet_status: "confirmed"/);
  });

  it("writes an audit row for every run — the copy that survived had to", () => {
    expect(KEPT_BODY).toContain("writeAdminAudit");
    expect(KEPT_BODY).toContain("league.sheets_auto_confirmed");
    expect(KEPT_BODY).toContain('targetTable: "league_fixtures"');
  });

  it("still reports how many sheets it flipped", () => {
    expect(KEPT_BODY).toContain("confirmed:");
  });
});
