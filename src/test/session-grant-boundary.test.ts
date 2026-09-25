import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Defect C hardening — sessions read boundary (Astra P1 repair).
 *
 * WHAT THIS FILE USED TO ASSERT (and why that was wrong)
 * -----------------------------------------------------
 * The previous version asserted:
 *
 *   "the last sessions grant is table-level, not a frozen column list"
 *   "a qr_token revoke stands after the last grant"
 *
 * That encoded a FALSE assumption about PostgreSQL privilege semantics. Table
 * privileges and column privileges are INDEPENDENT ACL entries (docs 5.8): a
 * table-level SELECT authorizes every column, and a later `REVOKE SELECT (col)`
 * removes only the column ACL — it does NOT subtract a column from the table
 * grant. So a "table GRANT, then qr_token REVOKE" source pattern is exactly the
 * unsafe pattern, and the test was green while qr_token stayed readable.
 *
 * The real effective-privilege proof now lives in
 * `sessions-effective-privilege-postgres.test.ts` (actual has_column_privilege
 * + SET ROLE reads on a disposable postgres:16). This file keeps only the
 * cheap, static invariants that remain TRUE:
 *
 *  1. No app source selects sessions.qr_token or select(*)s the sessions table
 *     (the token travels only inside SECURITY DEFINER RPCs).
 *  2. NO migration ever leaves a TABLE-wide SELECT on public.sessions granted
 *     to anon/authenticated. The final boundary MUST be a column allowlist
 *     that excludes qr_token.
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

function migrationSql(file: string): string {
  return readFileSync(resolve(MIG, file), "utf8")
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n");
}

describe("scanner never touches the check-in token", () => {
  it("no app source selects sessions.qr_token", () => {
    const hits: string[] = [];
    for (const f of walk(SRC)) {
      const src = readFileSync(f, "utf8");
      const lines = src.split("\n");
      lines.forEach((line, i) => {
        // qr_token_expires_at is a non-secret timestamp in the public column
        // grant (migration 20260924211019) — only the token itself is secret.
        if (/\.select\(/.test(line) && /qr_token(?!_expires_at)/.test(line))
          hits.push(`${f}:${i + 1}`);
        if (/select\(["'][^"']*qr_token(?!_expires_at)/.test(line)) hits.push(`${f}:${i + 1}`);
      });
    }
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
    const scanPage = readFileSync(resolve(SRC, "routes/sessions_.$sessionId.scan.tsx"), "utf8");
    expect(scanPage).not.toMatch(/qr_token/);
  });
});

describe("no migration leaves a table-wide SELECT on sessions for clients", () => {
  const files = readdirSync(MIG)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  it("no migration grants table-level SELECT on public.sessions to anon/authenticated", () => {
    // The repair migration is the ONLY place the sessions client boundary is
    // set on this branch, and it must never issue a table-wide SELECT grant.
    // Historical migrations on `main` are grandfathered only if a LATER file
    // revokes the table grant; the branch repair does exactly that.
    const offenders: string[] = [];
    for (const file of files) {
      const code = migrationSql(file);
      const grantsTable = /grant\s+select\s+on\s+(public\.)?sessions\s+to[^;]*\b(anon|authenticated)\b/i.test(code);
      if (grantsTable) offenders.push(file);
    }
    // Any file that grants table SELECT must be neutralised by a later file
    // that revokes the table grant. On this branch that later file is the
    // repair migration.
    const revokeFiles = files.filter((f) =>
      /revoke\s+select\s+on\s+(public\.)?sessions\s+from[^;]*\b(anon|authenticated)\b/i.test(migrationSql(f)),
    );
    const lastRevoke = revokeFiles[revokeFiles.length - 1];
    const lastOffender = offenders[offenders.length - 1];
    expect(lastRevoke).toBeDefined();
    if (lastOffender) expect(lastRevoke > lastOffender).toBe(true);
  });

  it("the repair migration grants a column allowlist excluding qr_token", () => {
    const code = migrationSql("20260922091000_sessions_grant_self_maintaining.sql");
    // Column-list grant built at apply time from information_schema...
    expect(code).toMatch(/information_schema\.columns/i);
    expect(code).toMatch(/column_name\s*<>\s*'qr_token'/i);
    // ...and it EXPLICITLY revokes the token column (belt-and-braces).
    expect(code).toMatch(/revoke\s+select\s*\(\s*qr_token\s*\)\s*on\s+(public\.)?sessions/i);
  });

  it("the repair migration never issues a table-wide sessions grant", () => {
    const code = migrationSql("20260922091000_sessions_grant_self_maintaining.sql");
    expect(code).not.toMatch(/grant\s+select\s+on\s+(public\.)?sessions\s+to/i);
  });
});
