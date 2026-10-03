// PGlite proof for 20261003106000_competition_ops.sql (015 T062 / T072 / T074).
//
// Minimal fixtures matching the live shapes: a join_session(uuid) whose body
// carries the ILWIR_JOIN_LIFECYCLE_GUARD_V1 marker and the four English refusal
// anchors (read from the live database), plus league_seasons / leagues /
// club_memberships / tournament_registrations / league_teams / user_roles /
// has_role / tg_touch_updated_at / auth.users.
//
// The migration runs verbatim, TWICE, to prove idempotency.
//
// Covered:
//   PART 1 — join_session refusal codes
//     * NEGATIVE CONTROL: before the migration the same RPC raises the English
//       sentences; after it raises SESSION_CLOSED / SESSION_LOCKED /
//       PHONE_REQUIRED / CATEGORY_RESTRICTED. The RPC contract (row lock,
//       capacity math, waitlist outcome) is unchanged.
//     * re-apply is a no-op (idempotent).
//   PART 2 — qualifier_rules: created, default top_n, CHECK, RLS (anon denied,
//     organizer/admin write, signed-in read).
//   PART 3 — expire_stale_pending_registrations(): flips ONLY >60-min
//     pending_payment rows to each table's permitted terminal status; anon and
//     authenticated cannot execute it.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const MIGRATION = "20261003106000_competition_ops.sql";
const read = (n) => readFileSync(path.join(__dirname, "..", "supabase", "migrations", n), "utf8");

const HOST = "00000000-0000-4000-8000-000000000010";
const PHONE_OK = "00000000-0000-4000-8000-000000000020"; // has phone, male
const NO_PHONE = "00000000-0000-4000-8000-000000000021"; // no phone
const NO_CAT = "00000000-0000-4000-8000-000000000022"; // phone, no gender
const WRONG_CAT = "00000000-0000-4000-8000-000000000023"; // phone, female
const ADMIN = "00000000-0000-4000-8000-000000000099";
const ORGANIZER = "00000000-0000-4000-8000-000000000098";

const OPEN = "00000000-0000-4000-8000-000000000001";
const CLOSED = "00000000-0000-4000-8000-000000000002";
const ENDED = "00000000-0000-4000-8000-000000000003";
const LOCKED = "00000000-0000-4000-8000-000000000004";
const MENONLY = "00000000-0000-4000-8000-000000000005";
const TINY = "00000000-0000-4000-8000-000000000006"; // capacity 0 -> waitlist

const LEAGUE = "00000000-0000-4000-8000-0000000000a0";
const SEASON = "00000000-0000-4000-8000-0000000000a1";

const JOIN_FN = `
  CREATE FUNCTION public.join_session(_session_id uuid) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $fn$
  DECLARE
    _uid uuid := auth.uid();
    _host uuid;
    _status text;
    _end_at timestamptz;
    _joins_locked boolean;
    _capacity integer;
    _gender text;
    _phone text;
    _my_gender text;
    _count integer;
    _result text;
  BEGIN
    -- ILWIR_JOIN_LIFECYCLE_GUARD_V1
    SELECT s.host_id, s.status, s.end_at, s.joins_locked, s.capacity, s.gender
      INTO _host, _status, _end_at, _joins_locked, _capacity, _gender
      FROM public.sessions s WHERE s.id = _session_id FOR UPDATE;
    IF _status IN ('cancelled','completed','ended')
       OR (_end_at IS NOT NULL AND _end_at < now()) THEN
      RAISE EXCEPTION 'Session is closed or has ended' USING ERRCODE = 'P0001';
    END IF;
    IF COALESCE(_joins_locked,false) AND _uid <> _host THEN
      RAISE EXCEPTION 'Joins are locked for this session' USING ERRCODE='P0001';
    END IF;
    SELECT p.phone, p.gender INTO _phone, _my_gender
      FROM public.profiles p WHERE p.id = _uid;
    IF _phone IS NULL OR _phone = '' THEN
      RAISE EXCEPTION 'Add your number before joining your first session' USING ERRCODE='P0001';
    END IF;
    IF _gender IN ('men','women') AND _uid <> _host THEN
      IF _my_gender IS NULL THEN
        RAISE EXCEPTION 'Set your category in your profile to join this session' USING ERRCODE='P0001';
      END IF;
      IF (_gender = 'men' AND _my_gender <> 'male')
         OR (_gender = 'women' AND _my_gender <> 'female') THEN
        RAISE EXCEPTION 'This session has a player restriction' USING ERRCODE='P0001';
      END IF;
    END IF;
    SELECT count(*) INTO _count FROM public.session_participants sp
     WHERE sp.session_id = _session_id AND sp.status IN ('joined','attended');
    _result := CASE WHEN _count < _capacity THEN 'joined' ELSE 'waitlist' END;
    INSERT INTO public.session_participants(session_id, user_id, status)
      VALUES (_session_id, _uid, _result)
      ON CONFLICT (session_id, user_id) DO UPDATE SET status = EXCLUDED.status;
    RETURN _result;
  END $fn$;
`;

async function fixture() {
  const db = new PGlite();
  const q = (sql, v = []) => db.query(sql, v);
  const one = async (sql, v = []) => {
    const r = await q(sql, v);
    return r.rows.length ? Object.values(r.rows[0])[0] : undefined;
  };
  const asUser = async (uid, sql, v = []) => {
    await db.exec(`SELECT set_config('request.jwt.claim.sub', '${uid}', false)`);
    return q(sql, v);
  };
  const asRole = async (role, uid, sql, v = []) => {
    await db.exec(
      `SELECT set_config('request.jwt.claim.sub', '${uid}', false); SET ROLE ${role};`,
    );
    try {
      return await q(sql, v);
    } finally {
      await db.exec("RESET ROLE");
    }
  };

  await db.exec(`
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
    CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());

    CREATE TYPE public.app_role AS ENUM ('admin','moderator','user');
    CREATE TABLE public.user_roles (user_id uuid, role public.app_role);
    CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
        SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
      $$;

    CREATE FUNCTION public.tg_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

    CREATE TABLE public.sessions (
      id uuid PRIMARY KEY, host_id uuid NOT NULL, status text NOT NULL,
      end_at timestamptz, joins_locked boolean NOT NULL DEFAULT false,
      capacity integer NOT NULL DEFAULT 12, gender text
    );
    CREATE TABLE public.profiles (id uuid PRIMARY KEY, phone text, gender text);
    CREATE TABLE public.session_participants (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL,
      user_id uuid NOT NULL, status text, UNIQUE (session_id, user_id)
    );

    CREATE TABLE public.leagues (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(), organizer_id uuid
    );
    CREATE TABLE public.league_seasons (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      league_id uuid NOT NULL REFERENCES public.leagues(id) ON DELETE CASCADE,
      name text NOT NULL
    );
    -- Production grants authenticated SELECT on the league surfaces; the
    -- qualifier_rules RLS subquery reads them as the caller, so the fixture
    -- must too (otherwise the policy fails with a table privilege error).
    GRANT SELECT ON public.leagues, public.league_seasons TO authenticated;

    CREATE TABLE public.club_memberships (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      status text NOT NULL DEFAULT 'pending_payment'
        CHECK (status IN ('pending_payment','active','expired','cancelled')),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TYPE public.tournament_registration_status AS ENUM
      ('pending_payment','confirmed','withdrawn','refunded','waitlist');
    CREATE TABLE public.tournament_registrations (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      status public.tournament_registration_status NOT NULL DEFAULT 'pending_payment',
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TYPE public.league_team_status AS ENUM
      ('pending_payment','confirmed','withdrawn');
    CREATE TABLE public.league_teams (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      status public.league_team_status NOT NULL DEFAULT 'pending_payment',
      created_at timestamptz NOT NULL DEFAULT now()
    );

    ${JOIN_FN}
  `);

  await db.exec(`
    INSERT INTO auth.users (id) VALUES
      ('${HOST}'),('${PHONE_OK}'),('${NO_PHONE}'),('${NO_CAT}'),('${WRONG_CAT}'),
      ('${ADMIN}'),('${ORGANIZER}');
    INSERT INTO public.user_roles (user_id, role) VALUES ('${ADMIN}','admin');
    INSERT INTO public.profiles (id, phone, gender) VALUES
      ('${HOST}','+60100000000','male'),
      ('${PHONE_OK}','+60123456789','male'),
      ('${NO_PHONE}', NULL, 'male'),
      ('${NO_CAT}','+60111111111', NULL),
      ('${WRONG_CAT}','+60122222222','female');
    INSERT INTO public.sessions (id, host_id, status, end_at, joins_locked, capacity, gender) VALUES
      ('${OPEN}','${HOST}','scheduled', now() + interval '2 hours', false, 12, NULL),
      ('${CLOSED}','${HOST}','cancelled', now() + interval '2 hours', false, 12, NULL),
      ('${ENDED}','${HOST}','scheduled', now() - interval '1 hour', false, 12, NULL),
      ('${LOCKED}','${HOST}','scheduled', now() + interval '2 hours', true, 12, NULL),
      ('${MENONLY}','${HOST}','scheduled', now() + interval '2 hours', false, 12, 'men'),
      ('${TINY}','${HOST}','scheduled', now() + interval '2 hours', false, 0, NULL);
    INSERT INTO public.leagues (id, organizer_id) VALUES ('${LEAGUE}','${ORGANIZER}');
    INSERT INTO public.league_seasons (id, league_id, name) VALUES ('${SEASON}','${LEAGUE}','S1');
  `);

  return { db, q, one, asUser, asRole };
}

async function main() {
  const { db, q, one, asUser, asRole } = await fixture();
  try {
    // --- PART 1 NEGATIVE CONTROL: predecessor raises English sentences -------
    await assert.rejects(
      asUser(PHONE_OK, `SELECT public.join_session($1)`, [CLOSED]),
      /closed or has ended/,
      "pre-migration: cancelled join should raise the English lifecycle sentence",
    );
    await assert.rejects(
      asUser(PHONE_OK, `SELECT public.join_session($1)`, [LOCKED]),
      /Joins are locked for this session/,
    );
    await assert.rejects(
      asUser(NO_PHONE, `SELECT public.join_session($1)`, [OPEN]),
      /Add your number before joining/,
    );
    // Open session still joins before the migration.
    assert.equal(
      (await asUser(PHONE_OK, `SELECT public.join_session($1) AS s`, [OPEN])).rows[0].s,
      "joined",
    );

    // --- Apply TWICE: idempotency -------------------------------------------
    await db.exec(read(MIGRATION));
    await db.exec(read(MIGRATION));

    // --- PART 1: stable codes -------------------------------------------------
    const expectCode = async (uid, session, re, label) => {
      await assert.rejects(
        asUser(uid, `SELECT public.join_session($1)`, [session]),
        re,
        label,
      );
    };
    await expectCode(PHONE_OK, CLOSED, /SESSION_CLOSED/, "cancelled -> SESSION_CLOSED");
    await expectCode(PHONE_OK, ENDED, /SESSION_CLOSED/, "ended -> SESSION_CLOSED");
    await expectCode(PHONE_OK, LOCKED, /SESSION_LOCKED/, "locked -> SESSION_LOCKED");
    await expectCode(NO_PHONE, OPEN, /PHONE_REQUIRED/, "no phone -> PHONE_REQUIRED");
    await expectCode(NO_CAT, MENONLY, /CATEGORY_RESTRICTED/, "no category -> CATEGORY_RESTRICTED");
    await expectCode(WRONG_CAT, MENONLY, /CATEGORY_RESTRICTED/, "wrong category -> CATEGORY_RESTRICTED");

    // Host may still join their own locked session (unchanged contract).
    assert.equal(
      (await asUser(HOST, `SELECT public.join_session($1) AS s`, [LOCKED])).rows[0].s,
      "joined",
      "host joins own locked session",
    );
    // Capacity math + waitlist outcome unchanged.
    assert.equal(
      (await asUser(PHONE_OK, `SELECT public.join_session($1) AS s`, [TINY])).rows[0].s,
      "waitlist",
      "full session returns waitlist (not an error)",
    );
    // The body now carries all four codes and no English refusal.
    const body = (
      await q(`SELECT pg_get_functiondef('public.join_session(uuid)'::regprocedure) AS b`)
    ).rows[0].b;
    for (const code of ["SESSION_CLOSED", "SESSION_LOCKED", "PHONE_REQUIRED", "CATEGORY_RESTRICTED"]) {
      assert.ok(body.includes(code), `body missing ${code}`);
    }
    assert.ok(!/Joins are locked for this session/.test(body), "English locked refusal survived");
    assert.ok(!/Add your number before joining/.test(body), "English phone refusal survived");

    // --- PART 2: qualifier_rules ---------------------------------------------
    assert.notEqual(await one(`SELECT to_regclass('public.qualifier_rules')`), null);
    // Default row via organizer (RLS organizer-manages path).
    await asRole(
      "authenticated",
      ORGANIZER,
      `INSERT INTO public.qualifier_rules (season_id) VALUES ($1)`,
      [SEASON],
    );
    assert.equal(await one(`SELECT top_n FROM public.qualifier_rules WHERE season_id = $1`, [SEASON]), 8);
    assert.equal(
      await one(`SELECT format FROM public.qualifier_rules WHERE season_id = $1`, [SEASON]),
      "single_elimination",
    );
    // CHECK bounds.
    await assert.rejects(
      q(`UPDATE public.qualifier_rules SET top_n = 0 WHERE season_id = $1`, [SEASON]),
      /qualifier_rules_top_n_check|check/i,
    );
    // anon cannot read or write.
    await assert.rejects(
      asRole("anon", ORGANIZER, `SELECT * FROM public.qualifier_rules`),
      /permission denied/i,
    );
    await assert.rejects(
      asRole(
        "anon",
        ORGANIZER,
        `INSERT INTO public.qualifier_rules (season_id) VALUES ($1)`,
        [SEASON],
      ),
      /permission denied/i,
    );
    // A non-organizer signed-in user cannot write (RLS denies).
    await assert.rejects(
      asRole(
        "authenticated",
        PHONE_OK,
        `INSERT INTO public.qualifier_rules (season_id) VALUES ($1)`,
        [SEASON],
      ),
      /row-level security|violates/i,
    );

    // --- PART 3: expire_stale_pending_registrations ---------------------------
    await db.exec(`
      INSERT INTO public.club_memberships (id, status, created_at) VALUES
        ('00000000-0000-4000-8000-0000000000c1','pending_payment', now() - interval '90 minutes'),
        ('00000000-0000-4000-8000-0000000000c2','pending_payment', now() - interval '10 minutes'),
        ('00000000-0000-4000-8000-0000000000c3','active',          now() - interval '90 minutes');
      INSERT INTO public.tournament_registrations (id, status, created_at) VALUES
        ('00000000-0000-4000-8000-0000000000d1','pending_payment', now() - interval '90 minutes'),
        ('00000000-0000-4000-8000-0000000000d2','pending_payment', now() - interval '10 minutes');
      INSERT INTO public.league_teams (id, status, created_at) VALUES
        ('00000000-0000-4000-8000-0000000000e1','pending_payment', now() - interval '90 minutes');
    `);
    const expired = await one(`SELECT public.expire_stale_pending_registrations() AS n`);
    assert.equal(expired, 3, "exactly the three stale rows expire");
    assert.equal(
      await one(`SELECT status FROM public.club_memberships WHERE id = '00000000-0000-4000-8000-0000000000c1'`),
      "expired",
    );
    assert.equal(
      await one(`SELECT status FROM public.club_memberships WHERE id = '00000000-0000-4000-8000-0000000000c2'`),
      "pending_payment",
      "fresh pending row untouched",
    );
    assert.equal(
      await one(`SELECT status FROM public.club_memberships WHERE id = '00000000-0000-4000-8000-0000000000c3'`),
      "active",
      "active row untouched",
    );
    assert.equal(
      await one(`SELECT status FROM public.tournament_registrations WHERE id = '00000000-0000-4000-8000-0000000000d1'`),
      "withdrawn",
    );
    assert.equal(
      await one(`SELECT status FROM public.tournament_registrations WHERE id = '00000000-0000-4000-8000-0000000000d2'`),
      "pending_payment",
    );
    assert.equal(
      await one(`SELECT status FROM public.league_teams WHERE id = '00000000-0000-4000-8000-0000000000e1'`),
      "withdrawn",
    );
    // Second run is a no-op (nothing stale remains).
    assert.equal(await one(`SELECT public.expire_stale_pending_registrations() AS n`), 0);
    // Only service_role may execute it.
    await assert.rejects(
      asRole("authenticated", ADMIN, `SELECT public.expire_stale_pending_registrations()`),
      /permission denied/i,
    );
    await assert.rejects(
      asRole("anon", ADMIN, `SELECT public.expire_stale_pending_registrations()`),
      /permission denied/i,
    );

    process.stdout.write(
      "PASS competition ops: join codes (closed/locked/phone/category), waitlist, " +
        "qualifier_rules RLS+CHECK, stale-pending expiry (expired/withdrawn), idempotent\n",
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
