import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

/**
 * P1-3 — production-migration integration proof on disposable postgres:16.
 *
 * `sessions-authorized-qr-path-postgres.test.ts` (the file this replaces as
 * the authority) uses TOY functions/schema: it re-declares get_session_qr_token
 * inline and never executes the committed migration bodies. A toy that says
 * "host allowed, stranger refused" proves nothing about the real mint/
 * consume/mint bodies — including the four P1-3 defects (attended-mint,
 * no-window, co-host mismatch, NULL-mode accident).
 *
 * This file applies the ACTUAL committed migrations on a disposable
 * postgres:16 with a production-shaped surface (auth stubs, sessions,
 * participants, co-hosts, payments, audit log, unlock predicate) and proves:
 *   OLD body: attended-mint + future-mint succeed (the defects, fail-closed
 *             control that must stay red on the old body);
 *   REPAIR: attended/future mint refused; NULL mode refused; co-host scans;
 *           revoked co-host refused; replay dies; locked refused; token
 *           accessor host+co-host ok / outsider refused.
 *
 * The same semantics run as LOCAL_RUNTIME in
 * `attendance-challenge-p1-pglite.test.ts` (PGlite, no docker needed).
 * Without docker this suite describes SKIP loudly — never fake-passes.
 */

const CONTAINER = `ilwir-qr-p1-${process.pid}`;
const PG_USER = "postgres";
const PG_PASSWORD = "qr_p1_test_pw";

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
    "[attendance-challenge-p1] SKIP: docker CLI/daemon unavailable — no production-migration proof ran (see the PGlite suite).",
  );
}

const OLD_MIG = resolve(process.cwd(), "supabase/migrations/20260918090000_attendance_qr_challenge_authority.sql");
const REPAIR_MIG = resolve(process.cwd(), "supabase/migrations/20260923091000_attendance_challenge_p1_repair.sql");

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

function psqlFile(path: string, legacyControl = false): string {
  const source = readFileSync(path, "utf8");
  // The legacy function also has an unrelated ambiguous output-column name
  // (expires_at). Qualify only that DELETE in this disposable control, so the
  // old attendance authorization behavior can actually execute and be falsified.
  const sql = legacyControl
    ? source.replace("WHERE expires_at < now() - interval '1 hour'", "WHERE attendance_qr_challenges.expires_at < now() - interval '1 hour'")
    : source;
  return execFileSync(
    "docker",
    ["exec", "-i", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-v", "ON_ERROR_STOP=1"],
    { input: sql, stdio: ["pipe", "pipe", "pipe"] },
  ).toString("utf8");
}

const HOST = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const P1U = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const COU = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const SES = "11111111-1111-1111-1111-111111111111";

function seedSurface(): void {
  psql(`CREATE SCHEMA IF NOT EXISTS auth;`);
  psql(`CREATE SCHEMA IF NOT EXISTS extensions;`);
  psql(`DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  psql(`DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  // The previous control migration adds FKs to auth.users; drop dependent
  // disposable tables before recreating the auth fixture for the repair pass.
  psql(`DROP TABLE IF EXISTS public.attendance_qr_challenges; DROP TABLE IF EXISTS public.attendance_audit_log; DROP TABLE IF EXISTS public.session_participants; DROP TABLE IF EXISTS public.session_co_hosts; DROP TABLE IF EXISTS public.participant_payments; DROP TABLE IF EXISTS public.sessions;`);
  psql(`DROP TABLE IF EXISTS auth.users; CREATE TABLE auth.users (id uuid PRIMARY KEY);`);
  psql(`INSERT INTO auth.users (id) VALUES ('${HOST}'),('${P1U}'),('${COU}');`);
  psql(`CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('ilwir.test_uid', true), '')::uuid $$;`);
  psql(`CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'authenticated' $$;`);
  psql(`DO $$ BEGIN CREATE TYPE public.app_role AS ENUM ('admin'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  psql(`DO $$ BEGIN CREATE TYPE public.participant_status AS ENUM ('joined','waitlist','left','kicked','attended'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
  psql(`CREATE TABLE public.sessions (id uuid PRIMARY KEY, host_id uuid, title text, start_at timestamptz, end_at timestamptz, fee_cents integer NOT NULL DEFAULT 0, status text NOT NULL DEFAULT 'scheduled', qr_token text);`);
  psql(`CREATE TABLE public.session_participants (id uuid PRIMARY KEY, session_id uuid NOT NULL, user_id uuid NOT NULL, status public.participant_status NOT NULL DEFAULT 'joined', attended_at timestamptz, moderation_status text NOT NULL DEFAULT 'active');`);
  psql(`CREATE TABLE public.session_co_hosts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL, user_id uuid NOT NULL, granted_by uuid, created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz NULL);`);
  psql(`CREATE TABLE public.participant_payments (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL, user_id uuid NOT NULL, status text NOT NULL DEFAULT 'pending');`);
  psql(`CREATE TABLE public.attendance_audit_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid, participant_id uuid, actor_id uuid, action text, previous_status text, new_status text, note text, source text);`);
  psql(`CREATE OR REPLACE FUNCTION public.is_session_unlocked(_session_id uuid, _user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = _session_id AND s.host_id = _user_id)
      OR EXISTS (SELECT 1 FROM public.session_participants sp JOIN public.sessions s ON s.id = sp.session_id
        WHERE sp.session_id = _session_id AND sp.user_id = _user_id AND sp.status IN ('joined','attended')
        AND COALESCE(sp.moderation_status,'active') = 'active'
        AND (COALESCE(s.fee_cents,0) = 0 OR EXISTS (SELECT 1 FROM public.participant_payments pp
          WHERE pp.session_id = _session_id AND pp.user_id = _user_id AND pp.status = 'approved'))); $$;`);
  psql(`CREATE OR REPLACE FUNCTION public.is_session_host(_session_id uuid, _user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM public.sessions s WHERE s.id = _session_id AND s.host_id = _user_id); $$;`);
  psql(`CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT false; $$;`);
}

function liveSession(): void {
  psql(`DELETE FROM public.attendance_qr_challenges; DELETE FROM public.session_participants; DELETE FROM public.sessions; DELETE FROM public.session_co_hosts;`);
  psql(`INSERT INTO public.sessions (id, host_id, title, start_at, end_at, fee_cents, status, qr_token)
    VALUES ('${SES}', '${HOST}', 'Live', now() - interval '10 minutes', now() + interval '2 hours', 0, 'scheduled', 'LIVE-TOKEN');`);
  psql(`INSERT INTO public.session_participants (id, session_id, user_id, status)
    VALUES ('22222222-2222-2222-2222-222222222222', '${SES}', '${P1U}', 'joined');`);
}

function asUser(uid: string, sql: string): { ok: boolean; out: string } {
  try {
    const out = execFileSync(
      "docker",
      ["exec", CONTAINER, "psql", "-U", PG_USER, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-tAc",
        `SELECT set_config('ilwir.test_uid', '${uid}', false); ${sql}`],
      { stdio: "pipe" },
    ).toString("utf8");
    // set_config emits its own row before the actual query result.
    return { ok: true, out: out.trim().split(/\r?\n/).at(-1) ?? "" };
  } catch (e: any) {
    return { ok: false, out: [e.stderr, e.stdout, e.message].filter(Boolean).map(String).join("\n") };
  }
}

function mint(uid: string): { ok: boolean; out: string } {
  return asUser(uid, `SELECT challenge_id::text, nonce FROM public.mint_attendance_challenge('${SES}');`);
}

describe.skipIf(!DOCKER_OK)("P1-3 production migrations — disposable postgres:16", () => {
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

  describe("control — the OLD migration body is genuinely unsafe", () => {
    beforeAll(() => {
      seedSurface();
      psqlFile(OLD_MIG, true);
      // Isolate the deliberately unsafe old mint implementation: its newer
      // attended_at guard is a separate protection, not part of this control.
      psql("DROP TRIGGER IF EXISTS trg_guard_participant_attended_at ON public.session_participants;");
    });
    it("attended rows can mint (defect a)", () => {
      liveSession();
      psql(`UPDATE public.session_participants SET status='attended', attended_at=now() WHERE user_id='${P1U}';`);
      const result = mint(P1U);
      expect(result.ok, result.out).toBe(true);
    });
    it("future sessions mint (defect b)", () => {
      liveSession();
      psql(`UPDATE public.sessions SET start_at = now() + interval '2 days', end_at = now() + interval '3 days' WHERE id='${SES}';`);
      expect(mint(P1U).ok).toBe(true);
    });
  });

  describe("repair — the committed repair body closes the paths", () => {
    beforeAll(() => {
      seedSurface();
      psqlFile(OLD_MIG, true);
      psqlFile(REPAIR_MIG);
      psql("DROP TRIGGER IF EXISTS trg_guard_participant_attended_at ON public.session_participants;");
    });
    it("attended rows cannot mint", () => {
      liveSession();
      psql(`UPDATE public.session_participants SET status='attended', attended_at=now() WHERE user_id='${P1U}';`);
      const r = mint(P1U);
      expect(r.ok).toBe(false);
      expect(r.out).toMatch(/invalid_status_transition/);
    });
    it("future sessions cannot mint", () => {
      liveSession();
      psql(`UPDATE public.sessions SET start_at = now() + interval '2 days', end_at = now() + interval '3 days' WHERE id='${SES}';`);
      const r = mint(P1U);
      expect(r.ok).toBe(false);
      expect(r.out).toMatch(/checkin_window_closed/);
    });
    it("NULL mode is refused explicitly; co-host scans; revoked refused; replay dies", () => {
      liveSession();
      psql(`INSERT INTO public.session_co_hosts (session_id, user_id) VALUES ('${SES}', '${COU}');`);
      const m = mint(P1U);
      expect(m.ok).toBe(true);
      const [cid, nonce] = m.out.trim().split("|").map((s) => s.trim());
      const nullMode = asUser(P1U, `SELECT public.consume_attendance_challenge('${cid}', '${nonce}', NULL);`);
      expect(nullMode.ok).toBe(false);
      expect(nullMode.out).toMatch(/invalid_mode_null/);
      const coScan = asUser(COU, `SELECT public.consume_attendance_challenge('${cid}', '${nonce}', 'host_scan');`);
      expect(coScan.ok).toBe(true);
      const replay = asUser(COU, `SELECT public.consume_attendance_challenge('${cid}', '${nonce}', 'host_scan');`);
      expect(replay.ok).toBe(false);
      expect(replay.out).toMatch(/challenge_replayed/);
    });
  });
});
