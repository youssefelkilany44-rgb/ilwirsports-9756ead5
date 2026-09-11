/**
 * Security regression — guards against re-introducing known-bad patterns
 * across the migration history. Runs without a live DB. Pair with the
 * existing rls-regression.test.ts.
 */
import { describe, it, expect, beforeAll } from "vitest";
import fs from "node:fs";
import path from "node:path";

let allSql = "";

beforeAll(() => {
  const dir = path.join(process.cwd(), "supabase", "migrations");
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  allSql = files.map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n\n");
});

describe("security regression", () => {
  it("pwa_user_install has no permissive USING(true)/CHECK(true) policy", () => {
    // Look for the most recent CREATE POLICY blocks on pwa_user_install
    const created = [
      ...allSql.matchAll(/CREATE\s+POLICY[^;]*ON\s+public\.pwa_user_install[^;]*;/gi),
    ].map((m) => m[0]);
    for (const p of created) {
      // Self-scoped policies must reference auth.uid()
      expect(p).toMatch(/auth\.uid\(\)|service_role/i);
      // No blanket truth
      if (/FOR\s+(INSERT|UPDATE|DELETE|ALL)/i.test(p)) {
        expect(p).not.toMatch(/WITH\s+CHECK\s*\(\s*true\s*\)/i);
      }
    }
  });

  it("sessions.qr_token column SELECT is revoked from anon/authenticated", () => {
    expect(allSql).toMatch(
      /REVOKE[\s\S]*SELECT\s*\(\s*qr_token\s*\)[\s\S]*ON\s+public\.sessions[\s\S]*FROM[\s\S]*(anon|authenticated)/i,
    );
  });

  it("internal pgmq queue helpers are not EXECUTE-able by anon/authenticated", () => {
    const fns = ["move_to_dlq", "enqueue_email", "read_email_batch", "delete_email"];
    const revokeStatements = allSql
      .split(/;/)
      .map((s) => s.trim())
      .filter((s) => /^REVOKE\b/i.test(s));
    for (const fn of fns) {
      const found = revokeStatements.some((statement) =>
        new RegExp(
          `^REVOKE\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${fn}\\b[\\s\\S]*\\bFROM\\s+(PUBLIC|anon|authenticated)`,
          "i",
        ).test(statement),
      );
      expect(found, `expected REVOKE EXECUTE on ${fn}`).toBe(true);
    }
  });

  it("no migration grants broad TO anon writes on sensitive tables", () => {
    const sensitive = [
      "user_roles",
      "profiles_private",
      "admin_audit_log",
      "auth_event_log",
      "payment_audit_logs",
      "fcm_tokens",
      "push_subscriptions",
    ];
    // Scope match to a SINGLE grant statement to avoid greedy cross-statement
    // false positives (e.g. matching `GRANT ... ON foo TO authenticated; ... GRANT SELECT ON user_roles TO anon`).
    const grantStmts = allSql
      .split(/;/)
      .map((s) => s.trim())
      .filter((s) => /^GRANT\b/i.test(s));
    for (const t of sensitive) {
      const re = new RegExp(
        `^GRANT[^;]*\\b(INSERT|UPDATE|DELETE|ALL)\\b[^;]*\\bON\\s+(?:TABLE\\s+)?public\\.${t}\\b[^;]*\\bTO\\b[^;]*\\banon\\b`,
        "i",
      );
      for (const stmt of grantStmts) {
        expect(stmt, `unexpected anon write grant on ${t}`).not.toMatch(re);
      }
    }
  });
});
