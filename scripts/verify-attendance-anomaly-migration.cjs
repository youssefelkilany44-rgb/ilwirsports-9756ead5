// PGlite proof for 20261003107000_attendance_anomaly_cron.sql (015 T053).
//
// Minimal fixtures matching the live shapes produced by 20261003104000
// (public.sessions, attendance_presence, attendance_proofs, attendance_anomalies,
// user_roles/has_role, auth.uid, enqueue_notification) with an auth.sessions decoy
// so a column_name-only lookup is provably ambiguous. The migration runs verbatim,
// TWICE, to prove idempotency.
//
// Covers: each of the three seeded patterns + repeated_rejects flagged EXACTLY
// once after two sweep runs; a clean user is NOT flagged; an anomaly-flagged
// accept proof is downgraded to review (so a proof-only consumer cannot settle
// XP); anon cannot read attendance_anomalies; the sweep is service_role-only;
// purge removes only >24 h presence rows; the cron block is pg_cron-guarded.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const MIGRATION = "20261003107000_attendance_anomaly_cron.sql";
const read = (n) => readFileSync(path.join(__dirname, "..", "supabase", "migrations", n), "utf8");

const U1 = "00000000-0000-4000-8000-000000000001"; // clean
const U2 = "00000000-0000-4000-8000-000000000002"; // shared device (with U3)
const U3 = "00000000-0000-4000-8000-000000000003"; // shared device (with U2)
const U4 = "00000000-0000-4000-8000-000000000004"; // impossible travel
const U5 = "00000000-0000-4000-8000-000000000005"; // outside window
const U6 = "00000000-0000-4000-8000-000000000006"; // repeated rejects
const ADMIN = "00000000-0000-4000-8000-000000000099";

const SA = "00000000-0000-4000-8000-0000000000a1"; // KL venue
const SB = "00000000-0000-4000-8000-0000000000b1"; // ~100 km from SA
const SC = "00000000-0000-4000-8000-0000000000c1";

const KL_LAT = 3.139;
const KL_LNG = 101.6869;
const FAR_LAT = KL_LAT + 0.9; // ~100 km north

async function main() {
  const db = new PGlite();
  const q = (sql, v = []) => db.query(sql, v);
  const one = async (sql, v = []) => {
    const r = await q(sql, v);
    return r.rows.length ? Object.values(r.rows[0])[0] : undefined;
  };
  const asRole = async (role, uid, sql, v = []) => {
    await db.exec(`SELECT set_config('request.jwt.claim.sub', '${uid}', false); SET ROLE ${role};`);
    try {
      return await q(sql, v);
    } finally {
      await db.exec("RESET ROLE");
    }
  };

  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

      -- Decoy: production carries auth.sessions (GoTrue) with lat/lng.
      CREATE TABLE auth.sessions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid, lat double precision, lng double precision);
      CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());

      CREATE SCHEMA extensions;

      CREATE TYPE public.app_role AS ENUM ('admin','moderator','user','super_admin');
      CREATE TABLE public.user_roles (user_id uuid, role public.app_role);
      CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
        RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
          SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
        $$;

      CREATE TYPE public.notification_category AS ENUM ('system','session_reminder','host_op','club','tournament','mvp','weather','admin_broadcast','promo','security','achievement','support');
      CREATE TABLE public.enqueued_notifications (user_id uuid, type text, title text, link text, dedup_key text, metadata jsonb);
      CREATE FUNCTION public.enqueue_notification(
        _user_id uuid, _category public.notification_category, _type text,
        _title text, _body text DEFAULT NULL, _link text DEFAULT NULL,
        _dedup_key text DEFAULT NULL, _priority smallint DEFAULT 5,
        _campaign_id uuid DEFAULT NULL, _metadata jsonb DEFAULT '{}'::jsonb)
      RETURNS jsonb LANGUAGE plpgsql AS $$
      BEGIN
        INSERT INTO public.enqueued_notifications(user_id, type, title, link, dedup_key, metadata)
        VALUES (_user_id, _type, _title, _link, _dedup_key, _metadata);
        RETURN jsonb_build_object('sent', true);
      END $$;

      CREATE TABLE public.sessions (
        id uuid PRIMARY KEY, host_id uuid NOT NULL, title text,
        start_at timestamptz, end_at timestamptz,
        lat double precision, lng double precision);

      CREATE TABLE public.attendance_presence (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid, flex_match_id uuid,
        user_id uuid NOT NULL, device_hash text, distance_m integer, accuracy_m integer,
        pair_ref text, platform text, created_at timestamptz NOT NULL DEFAULT now());

      CREATE TABLE public.attendance_proofs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid, flex_match_id uuid,
        user_id uuid NOT NULL, kind text NOT NULL, scanner_id uuid,
        decision text NOT NULL, confidence smallint NOT NULL,
        distance_m integer, accuracy_m integer, pair_distance_m integer, geo_result text,
        device_hash text, reasons text[] NOT NULL DEFAULT ARRAY[]::text[],
        signals jsonb NOT NULL DEFAULT '{}'::jsonb, reviewed_by uuid, reviewed_at timestamptz,
        review_note text, created_at timestamptz NOT NULL DEFAULT now());

      CREATE TABLE public.attendance_anomalies (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), kind text NOT NULL,
        severity smallint NOT NULL DEFAULT 1 CHECK (severity BETWEEN 0 AND 5),
        user_id uuid, session_id uuid, flex_match_id uuid, device_hash text,
        details jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now(),
        resolved_at timestamptz, resolved_by uuid);

      -- Haversine stand-in matching T050's public.geo_distance_m.
      CREATE FUNCTION public.geo_distance_m(lat1 float8, lng1 float8, lat2 float8, lng2 float8)
        RETURNS float8 LANGUAGE sql IMMUTABLE STRICT AS $$
        SELECT 2 * 6371008.8 * asin(sqrt(
          power(sin(radians(lat2 - lat1) / 2), 2)
          + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))) $$;
    `);

    // --- Seed fixtures ------------------------------------------------------
    await db.exec(`
      INSERT INTO auth.users (id) VALUES
        ('${U1}'),('${U2}'),('${U3}'),('${U4}'),('${U5}'),('${U6}'),('${ADMIN}');
      INSERT INTO public.user_roles (user_id, role) VALUES ('${ADMIN}', 'admin');
      INSERT INTO public.sessions (id, host_id, title, start_at, end_at, lat, lng) VALUES
        ('${SA}', '${ADMIN}', 'KL session',  now() - interval '1 hour', now() + interval '2 hours', ${KL_LAT}, ${KL_LNG}),
        ('${SB}', '${ADMIN}', 'Far session', now() - interval '1 hour', now() + interval '2 hours', ${FAR_LAT}, ${KL_LNG}),
        ('${SC}', '${ADMIN}', 'Window session', now() - interval '1 hour', now() + interval '2 hours', ${KL_LAT}, ${KL_LNG});

      -- Pattern 1: one device, two accounts, same session.
      INSERT INTO public.attendance_presence (session_id, user_id, device_hash, created_at) VALUES
        ('${SA}', '${U2}', 'DEV-X', now() - interval '10 minutes'),
        ('${SA}', '${U3}', 'DEV-X', now() - interval '9 minutes');
      INSERT INTO public.attendance_proofs (session_id, user_id, kind, decision, confidence, created_at) VALUES
        ('${SA}', '${U2}', 'host_scan_pass', 'accept', 90, now() - interval '10 minutes');

      -- Pattern 2: same user, two sessions ~100 km apart, 15 min apart.
      INSERT INTO public.attendance_proofs (session_id, user_id, kind, decision, confidence, created_at) VALUES
        ('${SA}', '${U4}', 'host_scan_pass', 'accept', 90, now() - interval '40 minutes'),
        ('${SB}', '${U4}', 'host_scan_pass', 'accept', 90, now() - interval '25 minutes');

      -- Pattern 3: proof created two days before the session window opened.
      INSERT INTO public.attendance_proofs (session_id, user_id, kind, decision, confidence, created_at) VALUES
        ('${SC}', '${U5}', 'host_scan_pass', 'accept', 90, now() - interval '2 days');

      -- Pattern 4: three rejects in the last 24 h.
      INSERT INTO public.attendance_proofs (session_id, user_id, kind, decision, confidence, created_at) VALUES
        ('${SA}', '${U6}', 'host_scan_pass', 'reject', 10, now() - interval '3 hours'),
        ('${SA}', '${U6}', 'host_scan_pass', 'reject', 10, now() - interval '2 hours'),
        ('${SA}', '${U6}', 'host_scan_pass', 'reject', 10, now() - interval '1 hour');

      -- Clean control: one in-window accept, no device sharing, no travel.
      INSERT INTO public.attendance_proofs (session_id, user_id, kind, decision, confidence, created_at) VALUES
        ('${SA}', '${U1}', 'host_scan_pass', 'accept', 95, now() - interval '5 minutes');
    `);

    // --- Apply TWICE: idempotency ------------------------------------------
    const sql = read(MIGRATION);
    await db.exec(sql);
    await db.exec(sql);

    // Source guards: cron block is pg_cron-guarded and unschedules first.
    assert.match(sql, /pg_extension WHERE extname = 'pg_cron'/);
    assert.match(sql, /attendance-anomaly-sweep/);
    assert.match(sql, /attendance-presence-purge/);
    assert.match(sql, /cron\.unschedule\(_jobid\)/);
    assert.match(sql, /'\*\/5 \* \* \* \*'/);

    // Function contract: SECURITY DEFINER, pinned search_path, service_role only.
    assert.equal(
      await one(`SELECT prosecdef FROM pg_proc WHERE proname = 'attendance_anomaly_sweep'`),
      true,
      "sweep is SECURITY DEFINER",
    );
    assert.equal(
      await one(`SELECT count(*)::int FROM pg_proc WHERE proname = 'attendance_anomaly_sweep'
                  AND proconfig::text LIKE '%search_path=%'`),
      1,
      "sweep pins search_path",
    );
    assert.equal(
      await one(`SELECT has_function_privilege('service_role', 'public.attendance_anomaly_sweep()', 'EXECUTE')`),
      true,
    );
    assert.equal(
      await one(`SELECT has_function_privilege('authenticated', 'public.attendance_anomaly_sweep()', 'EXECUTE')`),
      false,
      "authenticated cannot run the sweep",
    );

    // --- Sweep run #1: flags every pattern exactly once ---------------------
    const new1 = await one(`SELECT public.attendance_anomaly_sweep()`);
    assert.ok(new1 >= 5, `first sweep flagged new findings (got ${new1})`);

    const sdCount = await one(`SELECT count(*)::int FROM public.attendance_anomalies WHERE kind='shared_device'`);
    assert.equal(sdCount, 2, "shared_device flags both accounts once");
    assert.equal(
      await one(`SELECT count(*)::int FROM public.attendance_anomalies WHERE kind='shared_device' AND user_id='${U2}'`),
      1,
    );
    assert.equal(
      await one(`SELECT count(*)::int FROM public.attendance_anomalies WHERE kind='impossible_travel' AND user_id='${U4}'`),
      1,
    );
    assert.equal(
      await one(`SELECT count(*)::int FROM public.attendance_anomalies WHERE kind='outside_window' AND user_id='${U5}'`),
      1,
    );
    assert.equal(
      await one(`SELECT count(*)::int FROM public.attendance_anomalies WHERE kind='repeated_rejects' AND user_id='${U6}'`),
      1,
    );

    // Clean user is NOT flagged.
    assert.equal(
      await one(`SELECT count(*)::int FROM public.attendance_anomalies WHERE user_id='${U1}'`),
      0,
      "clean user is not flagged",
    );
    assert.equal(
      await one(`SELECT decision FROM public.attendance_proofs WHERE user_id='${U1}'`),
      "accept",
      "clean accept proof is untouched",
    );

    // Downgrade: flagged user's still-unresolved accept proof is now review.
    assert.equal(
      await one(`SELECT decision FROM public.attendance_proofs WHERE user_id='${U4}' AND session_id='${SB}'`),
      "review",
      "impossible-travel accept downgraded to review",
    );
    assert.equal(
      await one(`SELECT decision FROM public.attendance_proofs WHERE user_id='${U5}' AND session_id='${SC}'`),
      "review",
      "outside-window accept downgraded to review",
    );
    // The same user's OTHER session proof is not downgraded by a session-scoped finding.
    assert.equal(
      await one(`SELECT decision FROM public.attendance_proofs WHERE user_id='${U4}' AND session_id='${SA}'`),
      "accept",
      "finding is session-scoped; unrelated proof untouched",
    );

    // Staff were notified once for the batch.
    assert.equal(
      await one(`SELECT count(*)::int FROM public.enqueued_notifications WHERE user_id='${ADMIN}' AND type='attendance_anomaly'`),
      1,
      "staff notified on new findings",
    );

    // --- Sweep run #2: idempotent (0 new rows, no duplicates) ---------------
    const new2 = await one(`SELECT public.attendance_anomaly_sweep()`);
    assert.equal(new2, 0, "second sweep writes nothing");
    assert.equal(
      await one(`SELECT count(*)::int FROM public.attendance_anomalies WHERE kind='shared_device'`),
      2,
      "no duplicate shared_device rows",
    );
    assert.equal(
      await one(`SELECT count(*)::int FROM public.attendance_anomalies WHERE user_id='${U4}'`),
      1,
      "no duplicate impossible_travel rows",
    );
    assert.equal(
      await one(`SELECT count(*)::int FROM public.attendance_anomalies WHERE user_id='${U6}'`),
      1,
      "no duplicate repeated_rejects rows",
    );
    // No second staff ping when nothing new.
    assert.equal(
      await one(`SELECT count(*)::int FROM public.enqueued_notifications WHERE type='attendance_anomaly'`),
      1,
    );

    // --- RLS: anon denied; authenticated non-admin sees nothing -------------
    await assert.rejects(
      asRole("anon", U1, `SELECT count(*) FROM public.attendance_anomalies`),
      /permission denied/i,
      "anon cannot read attendance_anomalies",
    );
    const nonAdmin = await asRole(
      "authenticated", U1, `SELECT count(*)::int AS n FROM public.attendance_anomalies`,
    );
    assert.equal(nonAdmin.rows[0].n, 0, "authenticated non-admin sees no anomalies (RLS)");
    const adminRows = await asRole(
      "authenticated", ADMIN, `SELECT count(*)::int AS n FROM public.attendance_anomalies`,
    );
    assert.ok(adminRows.rows[0].n >= 5, "admin sees the anomalies (RLS)");

    // --- Purge removes only >24 h presence rows -----------------------------
    await db.exec(`
      INSERT INTO public.attendance_presence (session_id, user_id, device_hash, created_at) VALUES
        ('${SA}', '${U1}', 'DEV-OLD', now() - interval '25 hours');
    `);
    const purged = await one(`SELECT public.purge_attendance_presence()`);
    assert.equal(purged, 1, "purge removed exactly the stale ping");
    assert.equal(
      await one(`SELECT count(*)::int FROM public.attendance_presence WHERE device_hash='DEV-OLD'`),
      0,
    );
    assert.equal(
      await one(`SELECT count(*)::int FROM public.attendance_presence WHERE device_hash='DEV-X'`),
      2,
      "fresh presence rows survive the purge",
    );

    process.stdout.write(
      "PASS attendance anomaly: 4 patterns flagged once (idempotent x2), clean user clean, " +
        "accept downgraded to review, anon denied + RLS admin-only, purge 24h, cron guarded\n",
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
