import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

/**
 * Astra P1 — REAL PostgreSQL effective-privilege proof for the sessions read
 * boundary.
 *
 * Why this file exists
 * --------------------
 * The previous `session-grant-boundary.test.ts` asserted a source-text
 * contract that encoded the very assumption that was false:
 *
 *     "a table-level GRANT exists, and a qr_token REVOKE follows it"
 *
 * PostgreSQL evaluates table privileges and column privileges as INDEPENDENT
 * ACL entries (docs 5.8 "Privileges": a table-level SELECT "allows SELECT from
 * any column"). A later `REVOKE SELECT (col)` removes only the column ACL; it
 * does NOT subtract a column from an existing table-level grant. So that
 * "contract" was green while anon/authenticated could still read qr_token.
 *
 * This file replaces text-parsing with ACTUAL privilege evaluation on a
 * disposable postgres:16: `has_column_privilege(...)`, `has_table_privilege`
 * and role-scoped reads via `SET ROLE`.
 *
 * What it proves
 * --------------
 *  1. Under the OLD hostile body (table GRANT + column REVOKE) the token IS
 *     still readable — recorded so the regression cannot silently return.
 *  2. Under the CURRENT repair body:
 *        has_table_privilege(anon|authenticated, sessions, SELECT) = false
 *        has_column_privilege(..., 'qr_token', 'SELECT')            = false
 *        has_column_privilege(..., safe col,  'SELECT')             = true
 *     and role-scoped reads: safe SELECT succeeds, qr_token raises 42501.
 *
 * Without docker the whole suite describes SKIP loudly — it never fake-passes.
 */

const CONTAINER = `ilwir-sessions-priv-${process.pid}`;
const PG_USER = "postgres";
const PG_PASSWORD = "sessions_priv_test_pw";

const DOCKER_OK: boolean = (() => {
  try {
    execFileSync("docker", ["info"], { stdio: "pipe", timeout: 5000 });
    return true;
  } catch {
    return false;
  }
})();

if (!DOCKER_OK) {
  console.warn(
    "[sessions-effective-privilege] SKIP: docker CLI/daemon unavailable — no effective-privilege proof ran.",
  );
}

const MIG_REPAIR = resolve(
  process.cwd(),
  "supabase/migrations/20260922091000_sessions_grant_self_maintaining.sql",
);

function psql(sql: string, attempts = 5): string {
  for (let i = 0; i < attempts; i++) {
    try {
      return execFileSync(
        "docker",
        ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql],
        { stdio: "pipe" },
      ).toString("utf8");
    } catch (err) {
      if (i === attempts - 1) throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 300);
    }
  }
  throw new Error("psql failed after retries");
}

function query(sql: string): string {
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-tAc", sql],
    { stdio: "pipe" },
  )
    .toString("utf8")
    .trim();
}

/** Run SQL from a file (migration) inside the container. */
function psqlFile(path: string): string {
  const sql = readFileSync(path, "utf8");
  return execFileSync(
    "docker",
    ["exec", "-i", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
    { input: sql, stdio: ["pipe", "pipe", "pipe"] },
  ).toString("utf8");
}

/** Role-scoped read; returns stdout or throws with the pg error stanza. */
function asRole(role: string, sql: string): string {
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", `SET ROLE ${role}; ${sql}`],
    { stdio: "pipe" },
  ).toString("utf8");
}

function roleReadError(role: string, sql: string): string {
  try {
    asRole(role, sql);
    return "";
  } catch (err) {
    const e = err as { stderr?: unknown; stdout?: unknown; message?: unknown };
    return [e.stderr, e.stdout, e.message].filter(Boolean).map(String).join("\n");
  }
}

/** Build the production-shaped sessions table + the client roles. */
function seedSessionsTable(): void {
  psql(`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
    END $$;
  `);
  psql(`DROP TABLE IF EXISTS public.sessions;`);
  psql(`
    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      title text NOT NULL,
      host_id uuid,
      start_at timestamptz,
      qr_token text
    );
  `);
  psql(`INSERT INTO public.sessions (title, host_id, start_at, qr_token) VALUES ('Futsal', gen_random_uuid(), now(), 'SUPER-SECRET-TOKEN');`);
}

describe.skipIf(!DOCKER_OK)("sessions effective privilege — real PostgreSQL", () => {
  beforeAll(() => {
    try {
      execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
    } catch {
      /* no stale container */
    }
    execFileSync(
      "docker",
      ["run", "-d", "--name", CONTAINER, "-e", `POSTGRES_PASSWORD=${PG_PASSWORD}`, "postgres:16-alpine"],
      { stdio: "pipe" },
    );
    const deadline = Date.now() + 60_000;
    for (;;) {
      try {
        execFileSync("docker", ["exec", CONTAINER, "pg_isready", "-U", PG_USER], { stdio: "pipe" });
        if (query("SELECT 1;") === "1") break;
      } catch {
        if (Date.now() > deadline) throw new Error("ephemeral postgres never became ready");
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    }
  }, 120_000);

  afterAll(() => {
    try {
      execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
    } catch {
      /* teardown best-effort */
    }
  }, 60_000);

  describe("control — the OLD hostile body is genuinely unsafe", () => {
    it("table GRANT + column REVOKE leaves qr_token readable (the defect)", () => {
      seedSessionsTable();
      psql(`GRANT SELECT ON public.sessions TO anon, authenticated;`);
      psql(`REVOKE SELECT (qr_token) ON public.sessions FROM anon, authenticated, public;`);

      // This is the assertion the old source-parsing test could never make.
      expect(query(`SELECT has_column_privilege('anon','public.sessions','qr_token','SELECT');`)).toBe("t");
      expect(query(`SELECT has_table_privilege('anon','public.sessions','SELECT');`)).toBe("t");

      const leak = asRole("anon", `SELECT qr_token FROM public.sessions;`);
      expect(leak).toContain("SUPER-SECRET-TOKEN");
    });
  });

  describe("repair — the current migration body is safe", () => {
    beforeAll(() => {
      seedSessionsTable();
      // Replay the pre-repair lineage: 20260526194109/20260702061659 table grant.
      psql(`GRANT SELECT ON public.sessions TO anon, authenticated;`);
      // Apply the ACTUAL committed repair migration.
      psqlFile(MIG_REPAIR);
    });

    it("no table-level SELECT remains for anon/authenticated", () => {
      expect(query(`SELECT has_table_privilege('anon','public.sessions','SELECT');`)).toBe("f");
      expect(query(`SELECT has_table_privilege('authenticated','public.sessions','SELECT');`)).toBe("f");
    });

    it("qr_token is NOT selectable by anon/authenticated (has_column_privilege)", () => {
      expect(query(`SELECT has_column_privilege('anon','public.sessions','qr_token','SELECT');`)).toBe("f");
      expect(query(`SELECT has_column_privilege('authenticated','public.sessions','qr_token','SELECT');`)).toBe("f");
    });

    it("representative safe columns ARE selectable", () => {
      for (const col of ["id", "title", "host_id", "start_at"]) {
        expect(query(`SELECT has_column_privilege('anon','public.sessions','${col}','SELECT');`)).toBe("t");
        expect(query(`SELECT has_column_privilege('authenticated','public.sessions','${col}','SELECT');`)).toBe("t");
      }
    });

    it("anon role-scoped read: safe columns succeed, qr_token denied 42501", () => {
      const ok = asRole("anon", `SELECT id, title FROM public.sessions;`);
      expect(ok).toContain("Futsal");

      const denied = roleReadError("anon", `SELECT qr_token FROM public.sessions;`);
      expect(denied).toMatch(/permission denied/i);
      expect(denied).not.toContain("SUPER-SECRET-TOKEN");
    });

    it("authenticated role-scoped read: safe columns succeed, qr_token denied", () => {
      const ok = asRole("authenticated", `SELECT id, title FROM public.sessions;`);
      expect(ok).toContain("Futsal");

      const denied = roleReadError("authenticated", `SELECT qr_token FROM public.sessions;`);
      expect(denied).toMatch(/permission denied/i);
      expect(denied).not.toContain("SUPER-SECRET-TOKEN");
    });

    it("a column added AFTER the migration is NOT auto-granted (explicit classification)", () => {
      psql(`ALTER TABLE public.sessions ADD COLUMN internal_note text;`);
      // Security wins over automatic readability: the new column must be
      // consciously classified before clients can read it.
      expect(query(`SELECT has_column_privilege('anon','public.sessions','internal_note','SELECT');`)).toBe("f");
      expect(query(`SELECT has_column_privilege('authenticated','public.sessions','internal_note','SELECT');`)).toBe("f");
      psql(`ALTER TABLE public.sessions DROP COLUMN internal_note;`);
    });
  });
});
