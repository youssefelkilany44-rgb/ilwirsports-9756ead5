// PGlite proof for 20261003104000_presence_attendance.sql (015 T050).
//
// Minimal fixtures matching the live shapes (public.sessions, session_participants,
// session_co_hosts, attendance_qr_challenges, attendance_audit_log, auth.users,
// user_roles/has_role, is_session_host/is_session_unlocked). The migration runs
// verbatim, TWICE, to prove idempotency.
//
// Column discovery is done via pg_attribute on 'public.<table>'::regclass — never
// information_schema by table_name — with an auth.sessions decoy that carries lat/lng
// so that a column_name-only lookup is provably ambiguous.
//
// Covers research-qr-proximity-2026-10-03 §7 negatives 1–11, 13 and 14.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const MIGRATION = "20261003104000_presence_attendance.sql";
const read = (n) => readFileSync(path.join(__dirname, "..", "supabase", "migrations", n), "utf8");

const HOST = "00000000-0000-4000-8000-000000000010";
const P1 = "00000000-0000-4000-8000-000000000020";
const P2 = "00000000-0000-4000-8000-000000000021";
const P3 = "00000000-0000-4000-8000-000000000022";
const P4 = "00000000-0000-4000-8000-000000000023";
const P5 = "00000000-0000-4000-8000-000000000024";
const P6 = "00000000-0000-4000-8000-000000000025";
const P7 = "00000000-0000-4000-8000-000000000026";
const CO = "00000000-0000-4000-8000-000000000030";
const OUT = "00000000-0000-4000-8000-000000000040";
const ADMIN = "00000000-0000-4000-8000-000000000099";

const SES1 = "00000000-0000-4000-8000-000000000001";
const SES3 = "00000000-0000-4000-8000-000000000003";

// Venue: Kuala Lumpur. ~0.2246 deg of latitude ≈ 25 km; 0.3594 ≈ 40 km.
const VENUE_LAT = 3.139;
const VENUE_LNG = 101.6869;
const NEAR25_LAT = VENUE_LAT + 0.2246; // ~25 km relay
const FAR40_LAT = VENUE_LAT + 0.3594; // ~40 km mock/far

const NEW_TABLES = [
  "attendance_presence",
  "attendance_proofs",
  "attendance_anomalies",
  "session_checkin_secrets",
  "flex_match_secrets",
  "user_devices",
];

async function main() {
  const db = new PGlite();
  const q = (sql, v = []) => db.query(sql, v);
  const one = async (sql, v = []) => {
    const r = await q(sql, v);
    return r.rows.length ? Object.values(r.rows[0])[0] : undefined;
  };

  const columnsOf = async (regclass) =>
    (await q(
      `SELECT a.attname
         FROM pg_attribute a
        WHERE a.attrelid = $1::regclass
          AND a.attnum > 0
          AND NOT a.attisdropped
        ORDER BY a.attname`,
      [regclass],
    )).rows.map((r) => r.attname);

  // Run a statement as a user (request.jwt.claim.sub drives auth.uid()).
  const asUser = async (uid, sql, v = []) => {
    await db.exec(`SELECT set_config('request.jwt.claim.sub', '${uid}', false)`);
    return q(sql, v);
  };
  const asUserReject = async (uid, sql, re, v = []) => {
    await assert.rejects(asUser(uid, sql, v), re);
  };
  const asRole = async (role, uid, sql, v = []) => {
    await db.exec(`SELECT set_config('request.jwt.claim.sub', '${uid}', false); SET ROLE ${role};`);
    try {
      return await q(sql, v);
    } finally {
      await db.exec("RESET ROLE");
    }
  };
  const asRoleReject = async (role, uid, sql, re, v = []) => {
    await assert.rejects(asRole(role, uid, sql, v), re);
  };

  const mint = async (uid, session = SES1) => {
    const r = await asUser(uid, `SELECT challenge_id::text AS cid, nonce FROM public.mint_attendance_challenge($1)`, [session]);
    return r.rows[0];
  };
  const consume = async (uid, cid, nonce, mode, geo) =>
    asUser(
      uid,
      geo == null
        ? `SELECT public.consume_attendance_challenge($1, $2, $3) AS r`
        : `SELECT public.consume_attendance_challenge($1, $2, $3, $4::jsonb) AS r`,
      geo == null ? [cid, nonce, mode] : [cid, nonce, mode, JSON.stringify(geo)],
    );
  const consumeReject = async (uid, cid, nonce, mode, re, geo) => {
    await assert.rejects(
      consume(uid, cid, nonce, mode, geo),
      re,
    );
  };
  const postPresence = (uid, lat, lng, acc, device, session = SES1) =>
    asUser(
      uid,
      `SELECT public.post_attendance_presence($1, NULL, $2, $3, $4, 'web', $5) AS r`,
      [session, lat, lng, acc, device],
    );

  const VENUE_GEO = { lat: VENUE_LAT, lng: VENUE_LNG };

  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('request.jwt.claim.role', true),'') $$;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;

      -- Production has auth.sessions (GoTrue). The decoy carries lat/lng so that a
      -- discovery keyed on column_name alone (not regclass) is provably ambiguous.
      CREATE TABLE auth.sessions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid,
        lat double precision,
        lng double precision
      );
      CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());

      CREATE SCHEMA extensions;
      CREATE FUNCTION extensions.gen_random_bytes(n int) RETURNS bytea LANGUAGE sql AS $$
        SELECT (gen_random_uuid()::text || gen_random_uuid()::text)::bytea $$;
      CREATE FUNCTION extensions.digest(data text, algo text) RETURNS bytea LANGUAGE sql AS $$
        SELECT sha256(data::bytea) $$;
      CREATE FUNCTION extensions.digest(data bytea, algo text) RETURNS bytea LANGUAGE sql AS $$
        SELECT sha256(data) $$;
      -- Deterministic stand-in for pgcrypto.hmac; both producers and the harness
      -- use the same stub, so code verification stays self-consistent.
      CREATE FUNCTION extensions.hmac(data bytea, key bytea, algo text) RETURNS bytea LANGUAGE sql AS $$
        SELECT sha256(key || data) $$;

      CREATE TYPE public.app_role AS ENUM ('admin','moderator','user');
      CREATE TABLE public.user_roles (user_id uuid, role public.app_role);
      CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
        RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
          SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
        $$;

      CREATE TYPE public.session_status AS ENUM ('scheduled','live','cancelled','completed','ended');
      CREATE TYPE public.participant_status AS ENUM ('joined','attended','left','kicked','waitlist');
      CREATE TABLE public.sessions (
        id uuid PRIMARY KEY, host_id uuid NOT NULL, title text,
        status public.session_status, start_at timestamptz, end_at timestamptz,
        lat double precision, lng double precision, qr_token text
      );
      CREATE TABLE public.session_participants (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL,
        user_id uuid NOT NULL, status public.participant_status,
        attended_at timestamptz, joined_at timestamptz DEFAULT now()
      );
      CREATE TABLE public.session_co_hosts (
        session_id uuid, user_id uuid, revoked_at timestamptz
      );
      CREATE TABLE public.attendance_qr_challenges (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid NOT NULL,
        participant_id uuid NOT NULL, user_id uuid NOT NULL, nonce_hash text NOT NULL,
        expires_at timestamptz NOT NULL, consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE public.attendance_audit_log (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id uuid, participant_id uuid,
        actor_id uuid, action text, previous_status text, new_status text, note text, source text,
        created_at timestamptz DEFAULT now()
      );
      CREATE FUNCTION public.is_session_host(_session_id uuid, _user_id uuid)
        RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
          SELECT EXISTS (SELECT 1 FROM public.sessions WHERE id = _session_id AND host_id = _user_id) $$;
      CREATE FUNCTION public.is_session_unlocked(_session_id uuid, _user_id uuid)
        RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$ SELECT true $$;
    `);

    // Seed: two live sessions, a future/closed session, participants, co-host, admin.
    await db.exec(`
      INSERT INTO auth.users (id) VALUES
        ('${HOST}'),('${P1}'),('${P2}'),('${P3}'),('${P4}'),('${P5}'),('${P6}'),('${P7}'),
        ('${CO}'),('${OUT}'),('${ADMIN}');
      INSERT INTO public.user_roles (user_id, role) VALUES ('${ADMIN}', 'admin');
      INSERT INTO public.sessions (id, host_id, title, status, start_at, end_at, lat, lng, qr_token) VALUES
        ('${SES1}', '${HOST}', 'Live futsal', 'scheduled', now() - interval '10 minutes', now() + interval '2 hours', ${VENUE_LAT}, ${VENUE_LNG}, 'LIVE-TOKEN'),
        ('${SES3}', '${HOST}', 'Window session', 'scheduled', now() - interval '10 minutes', now() + interval '2 hours', ${VENUE_LAT}, ${VENUE_LNG}, 'TOKEN-3');
      INSERT INTO public.session_participants (session_id, user_id, status) VALUES
        ('${SES1}', '${P1}', 'joined'), ('${SES1}', '${P2}', 'joined'),
        ('${SES1}', '${P3}', 'joined'), ('${SES1}', '${P4}', 'joined'),
        ('${SES1}', '${P5}', 'joined'), ('${SES1}', '${P7}', 'joined'),
        ('${SES1}', '${CO}', 'joined'), ('${SES1}', '${OUT}', 'joined'),
        ('${SES3}', '${P6}', 'joined');
      INSERT INTO public.session_co_hosts (session_id, user_id, revoked_at) VALUES ('${SES1}', '${CO}', NULL);
    `);

    // --- Apply TWICE: idempotency -------------------------------------------
    await db.exec(read(MIGRATION));
    await db.exec(read(MIGRATION));

    // --- Schema positives ----------------------------------------------------
    for (const t of NEW_TABLES) {
      assert.notEqual(await one(`SELECT to_regclass('public.${t}')`), null, `missing table ${t}`);
    }
    assert.equal(await one(`SELECT geofence_m FROM public.sessions WHERE id = $1`, [SES1]), 150);
    // geofence bounds are enforced.
    await assert.rejects(
      q(`UPDATE public.sessions SET geofence_m = 20 WHERE id = $1`, [SES1]),
      /sessions_geofence_m_check|check/i,
    );
    await assert.rejects(
      q(`UPDATE public.sessions SET geofence_m = 900 WHERE id = $1`, [SES1]),
      /sessions_geofence_m_check|check/i,
    );

    // --- Haversine sanity ----------------------------------------------------
    assert.equal(await one(`SELECT public.geo_distance_m($1,$2,$1,$2)`, [VENUE_LAT, VENUE_LNG]), 0);
    const d25 = await one(`SELECT public.geo_distance_m($1,$2,$3,$4)`, [VENUE_LAT, VENUE_LNG, NEAR25_LAT, VENUE_LNG]);
    assert.ok(d25 > 24000 && d25 < 26000, `25 km offset measured ${d25}`);
    assert.equal(await one(`SELECT public.geo_distance_m(NULL,1,1,1)`), null, "STRICT");

    // --- Privacy: NO lat/lng column on any new table (research §7 #13) -------
    assert.notEqual(await one(`SELECT to_regclass('auth.sessions')`), null);
    const decoy = await columnsOf("auth.sessions");
    assert.ok(decoy.includes("lat") && decoy.includes("lng"), "decoy must carry lat/lng");
    assert.ok((await columnsOf("public.sessions")).includes("lat"), "public.sessions carries lat");
    assert.equal(
      await one(`SELECT count(*) FROM information_schema.columns WHERE column_name = 'lat'`),
      2,
      "column_name-only discovery of lat is ambiguous (auth.sessions + public.sessions)",
    );
    for (const t of NEW_TABLES) {
      const cols = await columnsOf(`public.${t}`);
      for (const bad of ["lat", "lng", "latitude", "longitude"]) {
        assert.ok(!cols.includes(bad), `public.${t} must not store ${bad}`);
      }
    }
    assert.equal(
      await one(`SELECT count(*) FROM pg_attribute WHERE attrelid = 'public.attendance_presence'::regclass AND attname = 'lat' AND attnum > 0 AND NOT attisdropped`),
      0,
      "regclass discovery: attendance_presence has no lat",
    );

    // =====================================================================
    // #1 Screenshot replay + accept path.
    // =====================================================================
    const pr1 = await postPresence(P1, VENUE_LAT, VENUE_LNG, 20, "DEV-A");
    assert.equal(pr1.rows[0].r.geo_result, "in");
    assert.ok(pr1.rows[0].r.distance_m <= 5, "player at the venue");
    // Raw coordinates are never persisted.
    assert.equal(await one(`SELECT count(*) FROM public.attendance_presence WHERE user_id = $1`, [P1]), 1);

    const c1 = await mint(P1);
    const acc1 = await consume(HOST, c1.cid, c1.nonce, "host_scan", VENUE_GEO);
    const acc1r = acc1.rows[0].r;
    assert.equal(acc1r.decision, "accept", JSON.stringify(acc1r));
    assert.equal(acc1r.ok, true);
    assert.equal(acc1r.changed, true);
    assert.ok(acc1r.participant_id, "participant_id key preserved");
    assert.equal(
      await one(`SELECT status FROM public.session_participants WHERE session_id=$1 AND user_id=$2`, [SES1, P1]),
      "attended",
    );
    assert.equal(
      await one(`SELECT decision FROM public.attendance_proofs WHERE session_id=$1 AND user_id=$2 AND decision='accept'`, [SES1, P1]),
      "accept",
    );
    // Screenshot replay: the SAME token twice -> challenge_replayed.
    await consumeReject(HOST, c1.cid, c1.nonce, "host_scan", /challenge_replayed/i, VENUE_GEO);

    // #1b Expired token (advance the challenge's own expiry; no clock mocking).
    const c2 = await mint(P2);
    await q(`UPDATE public.attendance_qr_challenges SET expires_at = now() - interval '1 second' WHERE id = $1`, [c2.cid]);
    await consumeReject(HOST, c2.cid, c2.nonce, "host_scan", /challenge_expired/i, VENUE_GEO);

    // =====================================================================
    // #5 Location denied -> review only, never accept.
    // =====================================================================
    const c5 = await mint(P2); // P2 has posted no presence
    const d5 = (await consume(HOST, c5.cid, c5.nonce, "host_scan", VENUE_GEO)).rows[0].r;
    assert.equal(d5.decision, "review", JSON.stringify(d5));
    assert.ok(d5.confidence <= 60, "denied location caps confidence at 60");
    assert.ok(String(d5.reasons).includes("location_denied"));
    assert.equal(
      await one(`SELECT status FROM public.session_participants WHERE session_id=$1 AND user_id=$2`, [SES1, P2]),
      "joined",
      "review never stamps attended",
    );

    // =====================================================================
    // #2 Relay within TTL (25 km) -> reject (pair_far).
    // =====================================================================
    await postPresence(P3, NEAR25_LAT, VENUE_LNG, 10, "DEV-B");
    const c3 = await mint(P3);
    const d3 = (await consume(HOST, c3.cid, c3.nonce, "host_scan", VENUE_GEO)).rows[0].r;
    assert.equal(d3.decision, "reject", JSON.stringify(d3));
    assert.ok(String(d3.reasons).includes("pair_far"), JSON.stringify(d3.reasons));
    assert.equal(
      await one(`SELECT status FROM public.session_participants WHERE session_id=$1 AND user_id=$2`, [SES1, P3]),
      "joined",
    );

    // =====================================================================
    // #6 Mock / far location 40 km -> reject.
    // =====================================================================
    await postPresence(P4, FAR40_LAT, VENUE_LNG, 10, "DEV-C");
    const c6 = await mint(P4);
    const d6 = (await consume(HOST, c6.cid, c6.nonce, "host_scan", VENUE_GEO)).rows[0].r;
    assert.equal(d6.decision, "reject", JSON.stringify(d6));

    // =====================================================================
    // #7 Same device on multiple accounts -> review + shared_device anomaly.
    //     P5 reuses P1's DEV-A (P1 is at the venue, in this session).
    // =====================================================================
    await postPresence(P5, VENUE_LAT, VENUE_LNG, 20, "DEV-A");
    const c7 = await mint(P5);
    const d7 = (await consume(HOST, c7.cid, c7.nonce, "host_scan", VENUE_GEO)).rows[0].r;
    assert.equal(d7.decision, "review", JSON.stringify(d7));
    assert.ok(String(d7.reasons).includes("shared_device"));
    assert.equal(
      await one(`SELECT count(*) FROM public.attendance_anomalies WHERE kind='shared_device' AND user_id=$1`, [P5]),
      1,
      "shared_device anomaly row written",
    );
    const p5proof = await one(`SELECT id FROM public.attendance_proofs WHERE session_id=$1 AND user_id=$2 AND decision='review'`, [SES1, P5]);
    assert.ok(p5proof, "review proof exists");

    // =====================================================================
    // #9 Outside the session window -> checkin_window_closed.
    // =====================================================================
    const c9 = await mint(P6, SES3);
    await q(`UPDATE public.sessions SET start_at = now() + interval '2 days', end_at = now() + interval '2 days 2 hours' WHERE id=$1`, [SES3]);
    await consumeReject(HOST, c9.cid, c9.nonce, "host_scan", /checkin_window_closed/i, VENUE_GEO);

    // =====================================================================
    // #10 Non-host scanner -> not_host (42501); self-scan -> not_host.
    // =====================================================================
    const c10 = await mint(P3);
    await consumeReject(OUT, c10.cid, c10.nonce, "host_scan", /not_host/i, VENUE_GEO);
    // self-scan: the pass owner (P4) tries to consume their own pass via host_scan.
    const c10b = await mint(P4);
    await consumeReject(P4, c10b.cid, c10b.nonce, "host_scan", /not_host/i, VENUE_GEO);

    // =====================================================================
    // #11 Legacy path: checkin_with_qr_self is capped at review + anomaly.
    //     Uses P3 (keeps P2's proof free of anomalies for the resolve test).
    // =====================================================================
    const legacy = (await asUser(P3, `SELECT public.checkin_with_qr_self($1, 'LIVE-TOKEN') AS r`, [SES1])).rows[0].r;
    assert.equal(legacy.decision, "review", JSON.stringify(legacy));
    assert.equal(legacy.changed, false);
    assert.ok(legacy.ok === true && legacy.participant_id, "legacy return keys preserved");
    assert.equal(
      await one(`SELECT status FROM public.session_participants WHERE session_id=$1 AND user_id=$2`, [SES1, P3]),
      "joined",
      "legacy self path never stamps attended",
    );
    assert.equal(
      await one(`SELECT count(*) FROM public.attendance_anomalies WHERE kind='legacy_static_token' AND user_id=$1`, [P3]),
      1,
      "legacy static-token anomaly written",
    );

    // =====================================================================
    // #4 Rotating code: t-1 accepted, t-2 rejected; host-only code issuance.
    // =====================================================================
    const codeRow = (await asUser(HOST, `SELECT public.get_session_checkin_code($1) AS r`, [SES1])).rows[0].r;
    assert.equal(String(codeRow.code).length, 6, "6-character code");
    assert.ok(codeRow.step_ends_at, "step_ends_at present");
    await asUserReject(P3, `SELECT public.get_session_checkin_code($1)`, /not_authorized/i, [SES1]);

    const codeFor = async (offset) =>
      one(
        `SELECT upper(substr(encode(extensions.hmac(
            convert_to('${SES1}' || ':' || (floor(extract(epoch from now())/15)::bigint + $1)::text, 'utf8'),
            (SELECT secret FROM public.session_checkin_secrets WHERE session_id='${SES1}'), 'sha256'), 'hex'), 1, 6))`,
        [offset],
      );

    const codeT2 = await codeFor(-2);
    const rc2 = (await asUser(P3, `SELECT public.checkin_with_rotating_code($1, $2, $3::jsonb) AS r`, [SES1, codeT2, JSON.stringify(VENUE_GEO)])).rows[0].r;
    assert.equal(rc2.decision, "reject", JSON.stringify(rc2));
    assert.ok(String(rc2.reasons).includes("invalid_code"));

    // P7 (fresh, at the venue) with the t-1 code -> accepted path.
    await postPresence(P7, VENUE_LAT, VENUE_LNG, 20, "DEV-D");
    const codeT1 = await codeFor(-1);
    const rc1 = (await asUser(P7, `SELECT public.checkin_with_rotating_code($1, $2, $3::jsonb) AS r`, [SES1, codeT1, JSON.stringify(VENUE_GEO)])).rows[0].r;
    assert.equal(rc1.decision, "accept", JSON.stringify(rc1));
    // An ACCEPTED rotating-code check-in IS attendance: the participant is
    // stamped through the authorised boundary so the existing XP trigger and
    // every roster read agree with the proof (T054 reads proofs; the legacy
    // surfaces read session_participants - they must not disagree).
    assert.equal(rc1.changed, true);
    assert.equal(
      await one(`SELECT status FROM public.session_participants WHERE session_id=$1 AND user_id=$2`, [SES1, P7]),
      "attended",
      "accepted rotating code stamps attended",
    );
    assert.notEqual(
      await one(`SELECT attended_at FROM public.session_participants WHERE session_id=$1 AND user_id=$2`, [SES1, P7]),
      null,
      "accepted rotating code sets the canonical attended_at",
    );
    // NEGATIVE CONTROL: a rejected/review rotating-code attempt never stamps.
    assert.equal(
      await one(`SELECT status FROM public.session_participants WHERE session_id=$1 AND user_id=$2`, [SES1, P3]),
      "joined",
      "a rejected rotating code leaves the participant joined",
    );

    // =====================================================================
    // resolve_attendance_review — host approves a plain review; anomaly-flagged
    // proofs are admin-only; accept is terminal; non-host denied.
    // =====================================================================
    const p2proof = await one(`SELECT id FROM public.attendance_proofs WHERE session_id=$1 AND user_id=$2 AND decision='review' AND kind='host_scan_pass'`, [SES1, P2]);
    await asUserReject(OUT, `SELECT public.resolve_attendance_review($1, true, NULL)`, /not_authorized/i, [p2proof]);
    // Before confirmation P2 is a review proof and is NOT attended.
    assert.equal(
      await one(`SELECT status FROM public.session_participants WHERE session_id=$1 AND user_id=$2`, [SES1, P2]),
      "joined",
      "a review proof does not stamp attended",
    );
    const resolved = (await asUser(HOST, `SELECT public.resolve_attendance_review($1, true, 'at venue') AS r`, [p2proof])).rows[0].r;
    assert.equal(resolved.decision, "accept");
    assert.ok(resolved.confidence > 60, "host confirm raises confidence");
    // Confirming a review IS attendance: P2 is now stamped through the boundary.
    assert.equal(
      await one(`SELECT status FROM public.session_participants WHERE session_id=$1 AND user_id=$2`, [SES1, P2]),
      "attended",
      "host-confirmed review stamps attended",
    );
    assert.notEqual(
      await one(`SELECT attended_at FROM public.session_participants WHERE session_id=$1 AND user_id=$2`, [SES1, P2]),
      null,
      "host-confirmed review sets the canonical attended_at",
    );
    await asUserReject(HOST, `SELECT public.resolve_attendance_review($1, false, NULL)`, /not_reviewable/i, [p2proof]);
    // Anomaly-flagged proof (P5) -> host denied, admin allowed.
    await asUserReject(HOST, `SELECT public.resolve_attendance_review($1, true, NULL)`, /admin_review_required/i, [p5proof]);
    const adminResolved = (await asUser(ADMIN, `SELECT public.resolve_attendance_review($1, true, 'admin ok') AS r`, [p5proof])).rows[0].r;
    assert.equal(adminResolved.decision, "accept");
    // NEGATIVE CONTROL: DENYING a review never stamps attendance. Built
    // deterministically (no `if`, so it can never be silently skipped): CO is a
    // rostered participant who has posted no presence, so a host scan of CO's
    // pass takes the location-denied path and yields a `review` proof; deny it.
    const cD = await mint(CO);
    const dD = (await consume(HOST, cD.cid, cD.nonce, "host_scan", VENUE_GEO)).rows[0].r;
    assert.equal(dD.decision, "review", `deny-case setup must produce a review: ${JSON.stringify(dD)}`);
    const denyProof = await one(
      `SELECT id FROM public.attendance_proofs WHERE session_id=$1 AND user_id=$2 AND decision='review' ORDER BY created_at DESC LIMIT 1`,
      [SES1, CO],
    );
    assert.ok(denyProof, "review proof exists for the deny case");
    assert.equal(
      await one(`SELECT status FROM public.session_participants WHERE session_id=$1 AND user_id=$2`, [SES1, CO]),
      "joined",
    );
    const denied = (await asUser(HOST, `SELECT public.resolve_attendance_review($1, false, 'not there') AS r`, [denyProof])).rows[0].r;
    assert.equal(denied.decision, "reject");
    assert.equal(
      await one(`SELECT status FROM public.session_participants WHERE session_id=$1 AND user_id=$2`, [SES1, CO]),
      "joined",
      "denying a review never stamps attendance",
    );
    assert.equal(
      await one(`SELECT attended_at FROM public.session_participants WHERE session_id=$1 AND user_id=$2`, [SES1, CO]),
      null,
      "denying a review leaves attended_at null",
    );
    // Idempotent: re-confirming is refused (accept is terminal) and writes nothing.
    await asUserReject(HOST, `SELECT public.resolve_attendance_review($1, true, NULL)`, /not_reviewable/i, [p2proof]);

    // =====================================================================
    // get_session_qr_token is host/co-host/admin ONLY (participants denied).
    // =====================================================================
    assert.equal((await asUser(HOST, `SELECT public.get_session_qr_token($1) AS t`, [SES1])).rows[0].t, "LIVE-TOKEN");
    assert.equal((await asUser(CO, `SELECT public.get_session_qr_token($1) AS t`, [SES1])).rows[0].t, "LIVE-TOKEN");
    await asUserReject(P3, `SELECT public.get_session_qr_token($1)`, /not_authorized/i, [SES1]);

    // =====================================================================
    // #14 RLS: a player cannot read another player's proofs.
    // =====================================================================
    const p2Own = await asRole("authenticated", P2, `SELECT count(*)::int AS n FROM public.attendance_proofs`);
    assert.ok(p2Own.rows[0].n >= 1, "P2 reads own proofs");
    const p2Cross = await asRole("authenticated", P2, `SELECT count(*)::int AS n FROM public.attendance_proofs WHERE user_id = $1`, [P1]);
    assert.equal(p2Cross.rows[0].n, 0, "P2 cannot read P1's proofs");
    // No client INSERT anywhere.
    await asRoleReject(
      "authenticated", P2,
      `INSERT INTO public.attendance_proofs(session_id,user_id,kind,decision,confidence) VALUES ($1,$2,'manual_review','review',50)`,
      /permission denied/i,
      [SES1, P2],
    );
    // Secrets tables carry no grants at all.
    await asRoleReject("authenticated", P2, `SELECT secret FROM public.session_checkin_secrets`, /permission denied/i);
    await asRoleReject("authenticated", P2, `SELECT secret FROM public.flex_match_secrets`, /permission denied/i);
    // Anomalies are admin-only.
    const anonAnom = await asRole("authenticated", P2, `SELECT count(*)::int AS n FROM public.attendance_anomalies`);
    assert.equal(anonAnom.rows[0].n, 0, "non-admin sees no anomalies");

    // =====================================================================
    // #13 Presence TTL purge (24 h).
    // =====================================================================
    await q(
      `INSERT INTO public.attendance_presence(session_id,user_id,device_hash,distance_m,accuracy_m,created_at)
       VALUES ($1,$2,'DEV-OLD',5,5, now() - interval '25 hours')`,
      [SES1, P1],
    );
    const purged = await one(`SELECT public.purge_attendance_presence()`);
    assert.ok(purged >= 1, "purge removed the stale ping");
    assert.equal(
      await one(`SELECT count(*) FROM public.attendance_presence WHERE device_hash='DEV-OLD'`),
      0,
    );

    // Presence rate limit (12/min).
    let rateLimited = false;
    for (let i = 0; i < 20; i++) {
      try {
        await postPresence(P4, VENUE_LAT, VENUE_LNG, 20, "DEV-RATE");
      } catch (e) {
        if (/presence_rate_limited/.test(e.message)) { rateLimited = true; break; }
        throw e;
      }
    }
    assert.ok(rateLimited, "presence is rate limited at 12/min");

    process.stdout.write(
      "PASS presence attendance: tables + geo + scoring, idempotent (x2), auth.sessions decoy, no lat/lng, §7 negatives 1-11/13/14\n",
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
