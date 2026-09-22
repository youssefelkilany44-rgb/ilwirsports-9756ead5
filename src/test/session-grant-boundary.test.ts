import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Defect C — the scanner must never need the check-in token, and the grant
 * layer must never again produce "permission denied for table sessions" for
 * a newly added column.
 *
 * Two invariants:
 *  1. No app source selects sessions.qr_token or select(*)s the sessions
 *     table (the token travels only inside SECURITY DEFINER RPCs; the scan
 *     path reads narrow projections + consume_attendance_challenge).
 *  2. The LAST sessions grant in migration apply order is a self-maintaining
 *     table-level GRANT with the qr_token column REVOKE AFTER it — never a
 *     frozen column list that silently excludes future columns.
 */
const ROOT = process.cwd();
const SRC = resolve(ROOT, "src");
const MIG = resolve(ROOT, "supabase/migrations");

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules") continue;
    const p = resolve(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

describe("scanner never touches the check-in token", () => {
  it("no app source selects sessions.qr_token", () => {
    const hits: string[] = [];
    for (const f of walk(SRC)) {
      const src = readFileSync(f, "utf8");
      // Types, tests, docs and the RPC-body SQL may name the column; a live
      // PostgREST projection naming it is the leak. Match select strings and
      // query builders that project the column.
      const lines = src.split("\n");
      lines.forEach((line, i) => {
        if (/\.select\(/.test(line) && /qr_token/.test(line)) hits.push(`${f}:${i + 1}`);
        if (/select\(["'][^"']*qr_token/.test(line)) hits.push(`${f}:${i + 1}`);
      });
    }
    // The generated DB types + the authority/registry docs name the column
    // without ever projecting it through PostgREST.
    const live = hits.filter(
      (h) =>
        !h.includes("integrations\\supabase\\types.ts") &&
        !h.includes("integrations/supabase/types.ts") &&
        !/\.test\.(ts|tsx):/.test(h) &&
        !h.includes("admin-operations-registry.ts"),
    );
    expect(live).toEqual([]);
  });

  it('no app source select("*")s the sessions table', () => {
    // A star projection expands to the revoked qr_token column and fails the
    // WHOLE read with permission denied — even count/head queries. Match only
    // within a single query chain: from("sessions") up to the next semicolon
    // or the next .from( (a different table's chain).
    const hits: string[] = [];
    for (const f of walk(SRC)) {
      const src = readFileSync(f, "utf8");
      const re = /\.from\(\s*["']sessions["']\s*\)/g;
      let m: RegExpExecArray | null;
      // biome-ignore lint/suspicious/noAssignInExpressions: sequential scan
      while ((m = re.exec(src)) !== null) {
        const tail = src.slice(m.index);
        const semi = tail.indexOf(";");
        const nextFrom = tail.slice(20).search(/\.from\(\s*["']/);
        const end =
          nextFrom === -1
            ? semi === -1
              ? tail.length
              : semi
            : semi === -1
              ? 20 + nextFrom
              : Math.min(semi, 20 + nextFrom);
        const chain = tail.slice(0, end);
        if (/\.select\(\s*["']\*["']/.test(chain)) hits.push(f);
      }
    }
    expect(hits).toEqual([]);
  });

  it("the scan path consumes the challenge RPC, never a token read", () => {
    const src = readFileSync(resolve(SRC, "lib/attendance.functions.ts"), "utf8");
    expect(src).toContain("consume_attendance_challenge");
    const scanPage = readFileSync(
      resolve(SRC, "routes/sessions_.$sessionId.scan.tsx"),
      "utf8",
    );
    expect(scanPage).not.toMatch(/qr_token/);
  });
});

describe("sessions grant ends self-maintaining, token still revoked", () => {
  const files = readdirSync(MIG)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  const stmts: { file: string; kind: "grant-table" | "grant-columns" | "revoke-token" }[] = [];
  for (const file of files) {
    const src = readFileSync(resolve(MIG, file), "utf8");
    // Strip line comments so commented-out history does not count.
    const code = src
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n");
    if (/grant\s+select\s+on\s+(public\.)?sessions\s+to/i.test(code)) {
      stmts.push({ file, kind: "grant-table" });
    }
    if (/grant\s+select\s*\([^)]*\)\s*on\s+(public\.)?sessions/i.test(code)) {
      stmts.push({ file, kind: "grant-columns" });
    }
    if (/revoke\s+select\s*\(\s*qr_token\s*\)\s*on\s+(public\.)?sessions/i.test(code)) {
      stmts.push({ file, kind: "revoke-token" });
    }
  }

  it("the last grant is table-level, not a frozen column list", () => {
    const grants = stmts.filter((s) => s.kind !== "revoke-token");
    expect(grants.length).toBeGreaterThan(0);
    const last = grants[grants.length - 1];
    expect(last.kind).toBe("grant-table");
    expect(last.file).toBe("20260922091000_sessions_grant_self_maintaining.sql");
  });

  it("a qr_token revoke stands after the last grant", () => {
    const lastGrantIdx = Math.max(
      ...stmts.map((s, i) => (s.kind !== "revoke-token" ? i : -1)),
    );
    const revokeAfter = stmts
      .slice(lastGrantIdx + 1)
      .some((s) => s.kind === "revoke-token");
    // Same-file grant-then-revoke counts: the restore migration holds both.
    const sameFile =
      stmts.some(
        (s) =>
          s.file === "20260922091000_sessions_grant_self_maintaining.sql" &&
          s.kind === "grant-table",
      ) &&
      stmts.some(
        (s) =>
          s.file === "20260922091000_sessions_grant_self_maintaining.sql" &&
          s.kind === "revoke-token",
      );
    expect(revokeAfter || sameFile).toBe(true);
  });
});
