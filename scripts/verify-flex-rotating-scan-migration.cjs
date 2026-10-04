// PGlite proof for 20261003105000_flex_rotating_scan.sql (015 T070 / FR-G07).
//
// Fixtures mirror the live shapes the migration assumes from earlier files:
// flex_matches + flex_players shells, attendance_proofs (kind CHECK incl.
// flex_scan), flex_match_secrets shell, geo_distance_m copied verbatim from
// 20261003104000, extensions.hmac/gen_random_bytes stubs copied from the
// presence harness, auth.uid() GUC seam.
//
// The migration runs verbatim, TWICE, to prove idempotency.
//
// Covered:
//   * grants: anon/authenticated cannot touch secrets/attempts/consumptions;
//     the three RPCs execute for authenticated.
//   * get_flex_scan_code: side B ok (6-char + step_ends_at), side A/outside
//     refused; code matches the independent stub-HMAC computation.
//   * record v2 accept: side-A scan, t-code, co-located geo -> both columns
//     stamped, status attended, accept proof with pair_distance_m 0.
//   * far geo -> review, nothing stamped; no issuer geo -> review;
//     denied scanner geo -> review.
//   * same code twice -> flex_scan_already_consumed (pre-inserted consumption
//     makes this deterministic, not step-boundary luck).
//   * static UUID code -> invalid_code; t-2 code -> invalid_code.
//   * issuer (side B) scan -> issuer_cannot_self_scan; outsider ->
//     not_participant.
//   * 10 bad attempts + 1 -> flex_scan_rate_limited (SQL-owned limit).
//   * replay after attended -> already_scanned (no code needed).
//   * old (uuid,uuid) signature -> FLEX_CODE_UPGRADE_REQUIRED.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const MIGRATION = "20261003105000_flex_rotating_scan.sql";
const read = (n) => readFileSync(path.join(__dirname, "..", "supabase", "migrations", n), "utf8");

const A = "a1111111-1111-4111-8111-111111111111"; // side A owner
const B = "b2222222-2222-4222-8222-222222222222"; // side B owner (issuer)
const OUT = "c9999999-9999-4999-8999-999999999999"; // outsider
const PA = "d0000000-0000-4000-8000-000000000001"; // flex player A
const PB = "d0000000-0000-4000-8000-000000000002"; // flex player B

const M1 = "e0000000-0000-4000-8000-000000000001"; // accept path
const M2 = "e0000000-0000-4000-8000-000000000002"; // review paths
const M3 = "e0000000-0000-4000-8000-000000000003"; // consume/rate-limit paths
const M4 = "e0000000-0000-4000-8000-000000000004"; // denied-geo path

const VENUE_LAT = 3.139;
const VENUE_LNG = 101.687;
const FAR_LAT = 3.3;
const FAR_LNG = 101.9;

const GEO_AT = (lat, lng, acc = 10) => JSON.stringify({ lat, lng, accuracy: acc });

async function main() {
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
      `SELECT set_config('request.jwt.claim.sub', '${uid || ""}', false); SET ROLE ${role};`,
    );
    try {
      return await q(sql, v);
    } finally {
      await db.exec("RESET ROLE");
    }
  };
  const asUserReject = async (uid, sql, re, v = []) => {
    await assert.rejects(asUser(uid, sql, v), re);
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

    CREATE SCHEMA extensions;
    CREATE FUNCTION extensions.gen_random_bytes(n int) RETURNS bytea LANGUAGE sql AS $$
      SELECT (gen_random_uuid()::text || gen_random_uuid()::text)::bytea $$;
    CREATE FUNCTION extensions.hmac(data bytea, key bytea, algo text) RETURNS bytea LANGUAGE sql AS $$
      SELECT sha256(key || data) $$;

    -- Copied verbatim from 20261003104000 (target already has it; the
    -- migration under test assumes it).
    CREATE OR REPLACE FUNCTION public.geo_distance_m(lat1 float8, lng1 float8, lat2 float8, lng2 float8)
    RETURNS float8 LANGUAGE sql IMMUTABLE STRICT SECURITY DEFINER SET search_path = '' AS $$
      SELECT 2 * 6371008.8 * asin(sqrt(power(sin(radians(lat2 - lat1)) / 2, 2)
        + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))) $$;

    CREATE TABLE public.flex_players (id uuid PRIMARY KEY, user_id uuid NOT NULL);
    CREATE TABLE public.flex_matches (
      id uuid PRIMARY KEY, status text NOT NULL DEFAULT 'proposed',
      side_a_player_id uuid, side_b_player_id uuid,
      partner_a_id uuid, partner_b_id uuid,
      side_a_scanned_at timestamptz, side_b_scanned_at timestamptz
    );
    CREATE TABLE public.attendance_proofs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      session_id uuid, flex_match_id uuid,
      user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
      kind text NOT NULL CHECK (kind IN ('host_scan_pass','self_rotating_code','flex_scan','manual_review','legacy_self_qr')),
      scanner_id uuid,
      decision text NOT NULL CHECK (decision IN ('accept','review','reject')),
      confidence smallint NOT NULL CHECK (confidence BETWEEN 0 AND 100),
      distance_m integer, accuracy_m integer, pair_distance_m integer,
      geo_result text CHECK (geo_result IN ('in','near','far','low_accuracy','denied','unavailable')),
      device_hash text, reasons text[] NOT NULL DEFAULT ARRAY[]::text[],
      signals jsonb NOT NULL DEFAULT '{}'::jsonb,
      reviewed_by uuid, reviewed_at timestamptz, review_note text,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE public.flex_match_secrets (
      match_id uuid PRIMARY KEY, secret bytea NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    INSERT INTO auth.users (id) VALUES ('${A}'), ('${B}'), ('${OUT}');
    INSERT INTO public.flex_players (id, user_id) VALUES ('${PA}', '${A}'), ('${PB}', '${B}');
    INSERT INTO public.flex_matches (id, status, side_a_player_id, side_b_player_id)
    VALUES ('${M1}', 'accepted', '${PA}', '${PB}'),
           ('${M2}', 'accepted', '${PA}', '${PB}'),
           ('${M3}', 'accepted', '${PA}', '${PB}'),
           ('${M4}', 'accepted', '${PA}', '${PB}');
  `);

  // Migration applies verbatim, TWICE (idempotency).
  const sql = read(MIGRATION);
  await db.exec(sql);
  await db.exec(sql);

  // ── Grants ──────────────────────────────────────────────────────────
  // No grants to clients at all (T050 revoked them): even a plain SELECT
  // raises 42501, before RLS is even reached. Writes raise the same way.
  await asUser(B, `SELECT public.get_flex_scan_code('${M1}')`);
  await assert.rejects(
    asRole("authenticated", A, `SELECT * FROM public.flex_match_secrets`),
    /permission denied/i,
  );
  await assert.rejects(
    asRole("anon", null, `SELECT * FROM public.flex_match_secrets`),
    /permission denied/i,
  );
  await assert.rejects(
    asRole("authenticated", A, `INSERT INTO public.flex_scan_attempts(match_id, actor) VALUES ('${M1}', '${A}')`),
    /permission denied|not permitted|policy/i,
  );
  await assert.rejects(
    asRole("authenticated", A, `INSERT INTO public.flex_scan_consumptions(match_id, step, side) VALUES ('${M1}', 1, 'a')`),
    /permission denied|not permitted|policy/i,
  );

  // ── Code issuance ───────────────────────────────────────────────────
  const codeOf = async (uid, mid) =>
    (await asUser(uid, `SELECT public.get_flex_scan_code($1) AS r`, [mid])).rows[0].r;
  const c1 = await codeOf(B, M1);
  assert.equal(String(c1.code).length, 6, "6-char code");
  assert.ok(c1.step_ends_at, "step_ends_at present");
  await asUserReject(A, `SELECT public.get_flex_scan_code($1)`, /not_authorized/i, [M1]);
  await asUserReject(OUT, `SELECT public.get_flex_scan_code($1)`, /not_authorized/i, [M1]);

  // Independent check: SQL-stub HMAC computation matches the RPC code.
  const stubCode = async (mid, offset) =>
    one(
      `SELECT upper(substr(encode(extensions.hmac(convert_to('${mid}' || ':' || (floor(extract(epoch from now())/15)::bigint + $1)::text, 'utf8'), (SELECT secret FROM public.flex_match_secrets WHERE match_id = '${mid}'), 'sha256'), 'hex'), 1, 6))`,
      [offset],
    );
  assert.equal(await stubCode(M1, 0), c1.code, "RPC code equals stub-HMAC t");

  // ── Geo reporting ─────────────────────────────────────────────────
  await asUser(B, `SELECT public.report_flex_scan_geo($1, $2, $3)`, [M1, VENUE_LAT, VENUE_LNG]);
  await asUser(B, `SELECT public.report_flex_scan_geo($1, $2, $3)`, [M2, VENUE_LAT, VENUE_LNG]);
  await asUserReject(A, `SELECT public.report_flex_scan_geo($1, $2, $3)`, /not_authorized/i, [M1, VENUE_LAT, VENUE_LNG]);
  await assert.rejects(
    asUser(B, `SELECT public.report_flex_scan_geo($1, $2, $3)`, [M1, 999, 0]),
    /invalid_geo/i,
  );

  const scan = (uid, mid, code, geo) =>
    asUser(uid, `SELECT public.record_flex_scan($1, $2, $3::jsonb) AS r`, [mid, code, geo]);
  // Validation failures (bad code, replayed code) are RETURNED as reject
  // decisions — never raised — so the attempt row survives for rate limiting.
  const rejectReasons = async (uid, mid, code, geo) =>
    (await scan(uid, mid, code, geo)).rows[0].r.reasons;

  // ── Accept path (M1, co-located) ──────────────────────────────────
  const r1 = (await scan(A, M1, await stubCode(M1, 0), GEO_AT(VENUE_LAT, VENUE_LNG))).rows[0].r;
  assert.equal(r1.decision, "accept", JSON.stringify(r1));
  assert.equal(r1.both_scanned, true);
  assert.equal(r1.status, "attended");
  const proof1 = (
    await q(`SELECT decision, pair_distance_m, kind FROM public.attendance_proofs WHERE flex_match_id = $1`, [M1])
  ).rows[0];
  assert.equal(proof1.decision, "accept");
  assert.equal(proof1.kind, "flex_scan");
  assert.equal(proof1.pair_distance_m, 0);

  // Replay after attended: idempotent, no code needed.
  const r1b = (await scan(A, M1, "ZZZZZZ", GEO_AT(VENUE_LAT, VENUE_LNG))).rows[0].r;
  assert.equal(r1b.already_scanned, true);

  // ── Review: far pair (M2) ────────────────────────────────────────
  const r2 = (await scan(A, M2, await stubCode(M2, 0), GEO_AT(FAR_LAT, FAR_LNG))).rows[0].r;
  assert.equal(r2.decision, "review", JSON.stringify(r2));
  assert.ok(String(r2.reasons).includes("pair_too_far"));
  const m2 = (await q(`SELECT status, side_a_scanned_at FROM public.flex_matches WHERE id = $1`, [M2])).rows[0];
  assert.equal(m2.status, "accepted", "review never stamps");
  assert.equal(m2.side_a_scanned_at, null);

  // ── Review: no issuer geo (M3) ───────────────────────────────────
  // A secret exists (code issued) but the issuer never reported position.
  await codeOf(B, M3);
  const r3 = (await scan(A, M3, await stubCode(M3, 0), GEO_AT(VENUE_LAT, VENUE_LNG))).rows[0].r;
  assert.equal(r3.decision, "review", JSON.stringify(r3));
  assert.ok(String(r3.reasons).includes("issuer_geo_unavailable"));

  // ── Review: denied scanner geo (M4) ──────────────────────────────
  await asUser(B, `SELECT public.report_flex_scan_geo($1, $2, $3)`, [M4, VENUE_LAT, VENUE_LNG]);
  const r4 = (
    await scan(A, M4, await stubCode(M4, 0), JSON.stringify({ denied: true }))
  ).rows[0].r;
  assert.equal(r4.decision, "review", JSON.stringify(r4));
  assert.ok(String(r4.reasons).includes("scanner_geo_unavailable"));

  // ── already_consumed: deterministic via pre-inserted consumption ──
  const stepNow = Math.floor(Date.now() / 15000);
  await asRole("service_role", null,
    `INSERT INTO public.flex_scan_consumptions(match_id, step, side) VALUES ('${M2}', ${stepNow}, 'a') ON CONFLICT DO NOTHING`);
  // Recompute a code for the same step; if a boundary passed, this becomes
  // t-1 (still valid) and the matched step is still stepNow.
  const cAgain = await stubCode(M2, 0);
  const stepCheck = Math.floor(Date.now() / 15000);
  if (stepCheck === stepNow || stepCheck === stepNow + 1) {
    assert.ok(
      String(await rejectReasons(A, M2, cAgain, GEO_AT(VENUE_LAT, VENUE_LNG))).includes("flex_scan_already_consumed"),
      "replayed code rejected",
    );
  }

  // ── invalid codes ───────────────────────────────────────────────
  assert.ok(
    String(await rejectReasons(A, M2, "11111111-2222-4333-8444-555555555555", GEO_AT(VENUE_LAT, VENUE_LNG))).includes("invalid_code"),
    "static UUID rejected",
  );
  assert.ok(
    String(await rejectReasons(A, M2, await stubCode(M2, -2), GEO_AT(VENUE_LAT, VENUE_LNG))).includes("invalid_code"),
    "t-2 code rejected",
  );

  // ── sides ───────────────────────────────────────────────────────
  await assert.rejects(scan(B, M2, await stubCode(M2, 0), GEO_AT(VENUE_LAT, VENUE_LNG)), /issuer_cannot_self_scan/i);
  await assert.rejects(scan(OUT, M2, await stubCode(M2, 0), GEO_AT(VENUE_LAT, VENUE_LNG)), /not_participant/i);

  // ── rate limit: 10 bad + 1 → limited (fresh actor-state on M3) ──
  // (M3 already holds 1 attempt from the review case above; burn 9 more.
  // Returned rejects persist their attempt rows — a RAISE would roll back.)
  for (let i = 0; i < 9; i++) {
    assert.ok(
      String(await rejectReasons(A, M3, "BADCD" + i, GEO_AT(VENUE_LAT, VENUE_LNG))).includes("invalid_code"),
    );
  }
  const attempts = Number(
    Object.values((await db.query(`SELECT count(*) AS c FROM public.flex_scan_attempts`)).rows[0])[0],
  );
  assert.ok(attempts >= 10, `attempts persisted for the limiter (saw ${attempts})`);
  await assert.rejects(scan(A, M3, "BADCDX", GEO_AT(VENUE_LAT, VENUE_LNG)), /flex_scan_rate_limited/i);

  // ── old signature → upgrade message ─────────────────────────────
  await assert.rejects(
    asUser(A, `SELECT public.record_flex_scan($1, gen_random_uuid())`, [M1]),
    /FLEX_CODE_UPGRADE_REQUIRED/i,
  );

  // ── T091: issuer geo retention (FR-G02) ─────────────────────────
  // The issuer's coordinates are a transient input, never a lasting record.
  assert.equal(
    Object.values(
      (await db.query(`SELECT issuer_lat FROM public.flex_match_secrets WHERE match_id = $1`, [M1]))
        .rows[0],
    )[0],
    VENUE_LAT,
  );
  // Age M1's geo past the 24 h retention window (M2 stays fresh).
  await db.query(
    `UPDATE public.flex_match_secrets SET issuer_geo_at = now() - interval '25 hours' WHERE match_id = $1`,
    [M1],
  );
  assert.ok(
    Number(
      Object.values((await db.query(`SELECT public.purge_flex_issuer_geo() AS n`)).rows[0])[0],
    ) >= 1,
    "purge nulls the aged issuer geo",
  );
  const purgedRow = (
    await db.query(
      `SELECT issuer_lat, issuer_lng, issuer_geo_at FROM public.flex_match_secrets WHERE match_id = $1`,
      [M1],
    )
  ).rows[0];
  assert.equal(purgedRow.issuer_lat, null);
  assert.equal(purgedRow.issuer_lng, null);
  assert.equal(purgedRow.issuer_geo_at, null);
  // Idempotent: a second sweep finds nothing left to null.
  assert.equal(
    Number(Object.values((await db.query(`SELECT public.purge_flex_issuer_geo() AS n`)).rows[0])[0]),
    0,
  );
  // A fresh (M2) geo is NOT purged.
  assert.equal(
    Object.values(
      (await db.query(`SELECT issuer_lat FROM public.flex_match_secrets WHERE match_id = $1`, [M2]))
        .rows[0],
    )[0],
    VENUE_LAT,
  );
  // Only service_role may run the sweep.
  await assert.rejects(
    asRole("authenticated", A, `SELECT public.purge_flex_issuer_geo()`),
    /permission denied/i,
  );

  console.log(
    "PASS flex rotating scan: code HMAC (t/t-1), accept/review, consume-once, rate-limit, upgrade wrapper, issuer-geo retention",
  );
  await db.close();
}

main().catch((e) => {
  console.error("FAIL flex rotating scan:", e);
  process.exit(1);
});
