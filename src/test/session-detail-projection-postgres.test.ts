import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

/**
 * P0 SESSION DETAIL — REAL PostgreSQL proof for the getSessionDetail
 * explicit safe projection (src/lib/sessions.functions.ts).
 *
 * Live incident (2026-09-24): /sessions/<id> returned QUERY_FAILED. Two
 * stacked causes, both proven against production PostgREST as anon:
 *   1. The pre-PR14 wildcard select("*") hit the column-revoked
 *      sessions.qr_token -> permission denied (401/42501).
 *   2. The first explicit projection selected sessions.price_cents, which
 *      DOES NOT EXIST in production -> 42703 "column does not exist".
 *      Production money column is fee_cents.
 *
 * This suite pins the repaired projection at the ENGINE level against a
 * disposable database shaped exactly like production (revoked qr_token,
 * no price_cents column):
 *   A. the source-extracted projection SUCCEEDS as anon AND authenticated
 *      (the route is callable unauthenticated).
 *   B. the returned row can NEVER carry qr_token (sentinel-absence).
 *   F. NEGATIVE controls: SELECT * fails with permission denied (42501),
 *      and the old price_cents projection fails with undefined_column
 *      (42703) — reintroducing either breaks the suite instead of prod.
 *
 * Evidence class: DISPOSABLE_POSTGRES (docker, postgres:16-alpine). Real
 * roles, real GRANT/REVOKE, SET ROLE enforcement. Without docker the whole
 * suite describes SKIP loudly — never fake-passes.
 */

const CONTAINER = `ilwir-sessproj-0924-${process.pid}`;
const PG_USER = "postgres";
const PG_PASSWORD = "sessproj_0924_test_pw";
const QR_SENTINEL = "QR-SECRET-SENTINEL-0924";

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
    "[session-detail-projection] SKIP: docker CLI/daemon unavailable — no engine proof ran.",
  );
}

/** Extract the flat (non-embed) column list from the getSessionDetail sessions select. */
function sourceProjection(): string[] {
  const src = readFileSync("src/lib/sessions.functions.ts", "utf8");
  const start = src.indexOf("export const getSessionDetail");
  if (start < 0) throw new Error("getSessionDetail not found in source");
  const nextExport = src.indexOf("\nexport const ", start + 10);
  const body = nextExport > 0 ? src.slice(start, nextExport) : src.slice(start);
  // NOTE: the select call spans lines and ends with `",` — match the
  // opening quote only, never the closing paren.
  const m = body.match(/\.from\(\s*"sessions"\s*\)\s*\.select\(\s*"([^"]+)"/);
  if (!m) throw new Error("sessions select not found in getSessionDetail");
  // PostgREST embeds (sports(name,slug)) split into fragments on commas —
  // drop every fragment touching parens so no `slug)` shard leaks into SQL.
  return m[1]
    .split(",")
    .map((c) => c.trim())
    .filter((c) => c.length > 0 && !c.includes("(") && !c.includes(")"));
}

/** Flat projection columns, extracted once from the shipped source. */
const FLAT_COLS: string[] = sourceProjection();

function dataLines(out: string): string {
  return out
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !/^(DO|SET|INSERT 0 \d+|UPDATE \d+|DELETE \d+|SELECT \d+|GRANT|REVOKE)$/.test(l))
    .join("\n");
}

function psql(sql: string): string {
  return execFileSync(
    "docker",
    ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql],
    { stdio: "pipe" },
  ).toString("utf8");
}

function query(sql: string): string {
  return dataLines(
    execFileSync(
      "docker",
      ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-tAc", sql],
      { stdio: "pipe" },
    ).toString("utf8"),
  );
}

function errText(err: unknown): string {
  const e = err as any;
  const std = e?.stderr?.toString?.() ?? "";
  const msg = e?.message ?? String(err);
  return `${std}\n${msg}`;
}

/** Run raw SQL as a low-privilege role (column privileges enforced). */
function asRole(role: "anon" | "authenticated", sql: string): { ok: boolean; out: string } {
  try {
    return { ok: true, out: query(`SET ROLE ${role}; ${sql}`) };
  } catch (err) {
    return { ok: false, out: errText(err) };
  }
}

function seed(): void {
  psql(`DO $$ BEGIN CREATE ROLE anon NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  psql(`DO $$ BEGIN CREATE ROLE authenticated NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  psql(`GRANT USAGE ON SCHEMA public TO anon, authenticated;`);
  // Production-shaped sessions subset: every flat column the repaired
  // projection selects, PLUS the revoked qr_token, MINUS the columns
  // production does not have (price_cents, skill_level, tags,
  // venue_slug, venue_radius_expanded).
  psql(`DROP TABLE IF EXISTS public.sessions;`);
  psql(`CREATE TABLE public.sessions (
    id uuid PRIMARY KEY,
    title text NOT NULL,
    description text,
    sport_id uuid,
    venue_id uuid,
    host_id uuid NOT NULL,
    start_at timestamptz NOT NULL,
    end_at timestamptz,
    status text NOT NULL DEFAULT 'scheduled',
    capacity integer NOT NULL DEFAULT 10,
    fee_cents integer NOT NULL DEFAULT 0,
    currency text NOT NULL DEFAULT 'MYR',
    slug text,
    lat double precision,
    lng double precision,
    venue_name text,
    venue_address text,
    visibility text,
    access text,
    club_id uuid,
    joins_locked boolean NOT NULL DEFAULT false,
    venue_type text,
    play_format text,
    min_skill text,
    gender text,
    payment_qr_url text,
    is_golden boolean NOT NULL DEFAULT false,
    golden_source text,
    min_confirmed integer,
    auto_release_unconfirmed boolean,
    ai_calls_enabled boolean,
    photographer boolean,
    home_club_id uuid,
    away_club_id uuid,
    flex_match_id uuid,
    parent_session_id uuid,
    recurrence_rule text,
    sport_settings jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    qr_token text
  );`);
  psql(`ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;`);
  psql(`DROP POLICY IF EXISTS "sessions open read" ON public.sessions;`);
  psql(`CREATE POLICY "sessions open read" ON public.sessions FOR SELECT TO anon, authenticated USING (true);`);
  // Production-faithful column boundary (proven 2026-09-24: a bare
  // column-level REVOKE under a surviving table GRANT does NOTHING in
  // PostgreSQL — SELECT * still succeeds. The production boundary is a
  // table-level REVOKE plus explicit per-column GRANTs, which is also how
  // PostgREST turns a revoked-column select into 42501).
  psql(`REVOKE ALL ON public.sessions FROM anon, authenticated;`);
  psql(`GRANT SELECT (${FLAT_COLS.join(", ")}) ON public.sessions TO anon, authenticated;`);
  psql(`INSERT INTO public.sessions (id, title, host_id, start_at, fee_cents, qr_token) VALUES
    ('3c2f065a-da99-4c86-843f-d87dad37620c', 'Sunday Kickabout 2026',
     '2810a713-0bda-48c7-9b75-0fd13e954f0c', now() + interval '2 days', 810, '${QR_SENTINEL}');`);
}

describe.skipIf(!DOCKER_OK)("P0 session detail projection — real PostgreSQL role boundary", () => {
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
    seed();
  }, 180_000);

  afterAll(() => {
    try {
      execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "pipe" });
    } catch {
      /* teardown best-effort */
    }
  }, 60_000);

  it("CONTROL: extracted projection is explicit, secret-free, prod-shaped", () => {
    const cols = sourceProjection();
    expect(cols.length).toBeGreaterThan(20);
    expect(cols).toContain("fee_cents");
    expect(cols).not.toContain("qr_token");
    expect(cols).not.toContain("price_cents");
    expect(cols).not.toContain("skill_level");
  });

  it("A1: repaired projection SUCCEEDS as authenticated with qr_token revoked", () => {
    const cols = sourceProjection().join(", ");
    const r = asRole(
      "authenticated",
      `SELECT ${cols} FROM public.sessions WHERE id = '3c2f065a-da99-4c86-843f-d87dad37620c';`,
    );
    expect(r.out).not.toMatch(/permission denied|does not exist/i);
    expect(r.ok).toBe(true);
    expect(r.out).toContain("Sunday Kickabout 2026");
  });

  it("A2: repaired projection SUCCEEDS as anon (route is auth-optional)", () => {
    const cols = sourceProjection().join(", ");
    const r = asRole(
      "anon",
      `SELECT ${cols} FROM public.sessions WHERE id = '3c2f065a-da99-4c86-843f-d87dad37620c';`,
    );
    expect(r.ok).toBe(true);
    expect(r.out).toContain("Sunday Kickabout 2026");
  });

  it("B: qr_token can never appear in the projected row", () => {
    const cols = sourceProjection().join(", ");
    const r = asRole(
      "authenticated",
      `SELECT ${cols} FROM public.sessions WHERE id = '3c2f065a-da99-4c86-843f-d87dad37620c';`,
    );
    expect(r.ok).toBe(true);
    expect(r.out).not.toContain(QR_SENTINEL);
  });

  it("F1 NEGATIVE: wildcard select fails under the same grants (the shipped P0)", () => {
    const r = asRole("authenticated", `SELECT * FROM public.sessions LIMIT 1;`);
    expect(r.ok).toBe(false);
    expect(r.out).toMatch(/permission denied for table .*sessions/);
  });

  it("F2 NEGATIVE: the old price_cents projection fails (the second stacked defect)", () => {
    const r = asRole(
      "authenticated",
      `SELECT id, title, price_cents FROM public.sessions LIMIT 1;`,
    );
    expect(r.ok).toBe(false);
    expect(r.out).toMatch(/column .*price_cents.* does not exist/);
  });
});
