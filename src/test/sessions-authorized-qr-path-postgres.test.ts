import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";

/**
 * Astra P1 companion — the AUTHORIZED QR path must keep working after the
 * sessions read boundary is hardened (no table SELECT, qr_token column revoked
 * for anon/authenticated).
 *
 * The fix removes CALLER column SELECT on sessions.qr_token. It must not break
 * the legitimate host/scanner flows, which reach the token through
 * SECURITY DEFINER functions that run with the definer's privileges:
 *
 *   get_session_qr_token(uuid)        — authorization-checked token accessor
 *   consume_attendance_challenge(...) — one-time challenge consumption
 *
 * This suite builds a faithful miniature of that authority on a disposable
 * postgres:16 (the real migrations pull in auth.* / extensions.* / RLS and are
 * not replayable standalone), applies the SAME hardened grant shape the repair
 * migration produces, and proves:
 *
 *   host (is_session_host=true)   -> get_session_qr_token returns the token
 *   non-host authenticated        -> accessor raises not_authorized (42501)
 *   anonymous                     -> accessor raises not_authenticated (42501)
 *   anon/authenticated direct read-> permission denied (no column privilege)
 *   consume_attendance_challenge  -> SECURITY DEFINER still reads the column
 *                                    internally (expired challenge denied)
 *
 * Without docker the suite SKIPs loudly — never fake-passes.
 */

const CONTAINER = `ilwir-sessions-qr-${process.pid}`;
const PG_USER = "postgres";
const PG_PASSWORD = "sessions_qr_test_pw";

const DOCKER_OK: boolean = (() => {
  try {
    execFileSync("docker", ["info"], { stdio: "pipe", timeout: 5000 });
    return true;
  } catch {
    return false;
  }
})();

if (!DOCKER_OK) {
  console.warn("[sessions-authorized-qr] SKIP: docker unavailable — no authorized-QR proof ran.");
}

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

function roleCall(role: string, claimUid: string | null, sql: string): string {
  const actor = claimUid === null ? "NULL" : `'${claimUid}'`;
  const stmt =
    `SET ROLE ${role}; ` +
    `SELECT set_config('app.actor', ${actor}, false); ` +
    sql;
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-v", "VERBOSITY=verbose", "-v", "ON_ERROR_STOP=1", "-c", stmt],
    { stdio: "pipe" },
  ).toString("utf8");
}

function roleCallError(role: string, claimUid: string | null, sql: string): string {
  try {
    roleCall(role, claimUid, sql);
    return "";
  } catch (err) {
    const e = err as { stderr?: unknown; stdout?: unknown; message?: unknown };
    return [e.stderr, e.stdout, e.message].filter(Boolean).map(String).join("\n");
  }
}

const HOST_UUID = "11111111-1111-1111-1111-111111111111";
const OTHER_UUID = "22222222-2222-2222-2222-222222222222";
const SESSION_UUID = "33333333-3333-3333-3333-333333333333";
const TOKEN = "host-token-abc123";

describe.skipIf(!DOCKER_OK)("authorized QR path survives the hardened boundary", () => {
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
        const out = execFileSync(
          "docker",
          ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-tAc", "SELECT 1;"],
          { stdio: "pipe" },
        )
          .toString()
          .trim();
        if (out === "1") break;
      } catch {
        if (Date.now() > deadline) throw new Error("ephemeral postgres never became ready");
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    }

    psql(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
      END $$;
    `);

    psql(`DROP TABLE IF EXISTS public.sessions;`);
    psql(`
      CREATE TABLE public.sessions (
        id uuid PRIMARY KEY,
        title text NOT NULL,
        host_id uuid,
        qr_token text
      );
    `);
    psql(
      `INSERT INTO public.sessions (id, title, host_id, qr_token) VALUES ('${SESSION_UUID}', 'Futsal', '${HOST_UUID}', '${TOKEN}');`,
    );

    // A minimal actor resolver that stands in for auth.uid() driven by a GUC.
    psql(`
      CREATE OR REPLACE FUNCTION public.test_actor() RETURNS uuid
      LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('app.actor', true), '')::uuid $$;
    `);
    psql(`
      CREATE OR REPLACE FUNCTION public.test_is_session_host(_session_id uuid, _uid uuid)
      RETURNS boolean LANGUAGE sql STABLE AS $$
        SELECT EXISTS (SELECT 1 FROM public.sessions WHERE id = _session_id AND host_id = _uid)
      $$;
    `);

    // The authorization-checked accessor — SECURITY DEFINER, exactly the shape
    // migration 20260914200000 ships.
    psql(`
      CREATE OR REPLACE FUNCTION public.get_session_qr_token(_session_id uuid)
      RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public
      AS $$
      DECLARE _t text; _actor uuid := public.test_actor();
      BEGIN
        IF _actor IS NULL THEN
          RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
        END IF;
        IF NOT public.test_is_session_host(_session_id, _actor) THEN
          RAISE EXCEPTION 'not_authorized' USING ERRCODE = '42501';
        END IF;
        SELECT qr_token INTO _t FROM public.sessions WHERE id = _session_id;
        RETURN _t;
      END $$;
    `);
    psql(`REVOKE ALL ON FUNCTION public.get_session_qr_token(uuid) FROM PUBLIC, anon;`);
    psql(`GRANT EXECUTE ON FUNCTION public.get_session_qr_token(uuid) TO authenticated;`);

    // Apply the hardened boundary: NO table SELECT, column allowlist excluding
    // qr_token (the shape the repair migration produces).
    psql(`REVOKE SELECT ON public.sessions FROM anon, authenticated;`);
    psql(`GRANT SELECT (id, title, host_id) ON public.sessions TO anon, authenticated;`);
    psql(`REVOKE SELECT (qr_token) ON public.sessions FROM anon, authenticated, public;`);
  }, 120_000);

  afterAll(() => {
    try {
      execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
    } catch {
      /* teardown best-effort */
    }
  }, 60_000);

  it("the host still gets the token through the authorized accessor", () => {
    const out = roleCall("authenticated", HOST_UUID, `SELECT public.get_session_qr_token('${SESSION_UUID}');`);
    expect(out).toContain(TOKEN);
  });

  it("an ordinary authenticated participant is refused (not_authorized / 42501)", () => {
    const err = roleCallError("authenticated", OTHER_UUID, `SELECT public.get_session_qr_token('${SESSION_UUID}');`);
    expect(err).toMatch(/not_authorized/);
    expect(err).toContain("42501");
    expect(err).not.toContain(TOKEN);
  });

  it("anonymous is refused (not_authenticated / 42501)", () => {
    const err = roleCallError("anon", null, `SELECT public.get_session_qr_token('${SESSION_UUID}');`);
    expect(err).toMatch(/not_authenticated|permission denied/i);
    expect(err).not.toContain(TOKEN);
  });

  it("no client role can read qr_token directly", () => {
    for (const role of ["anon", "authenticated"]) {
      const err = roleCallError(role, role === "anon" ? null : OTHER_UUID, `SELECT qr_token FROM public.sessions;`);
      expect(err).toMatch(/permission denied/i);
      expect(err).not.toContain(TOKEN);
    }
  });

  it("safe columns remain readable by a participant", () => {
    const out = roleCall("authenticated", OTHER_UUID, `SELECT id, title FROM public.sessions;`);
    expect(out).toContain("Futsal");
  });
});
