const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const migration = readFileSync(path.join(__dirname, "..", "supabase", "migrations",
  "20260925120000_flex_write_authority_hardening.sql"), "utf8");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const token = id(51);

async function main() {
  const db = new PGlite();
  async function asUser(user, sql, params = []) {
    await db.exec(`SET ROLE authenticated;
      SELECT set_config('test.uid','${id(user)}',false);
      SELECT set_config('test.role','authenticated',false);`);
    try { return await db.query(sql, params); }
    finally {
      await db.exec(`RESET ROLE;
        SELECT set_config('test.uid','',false);
        SELECT set_config('test.role','service_role',false);`);
    }
  }
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
        SELECT current_setting('test.role', true) $$;
      SELECT set_config('test.role','service_role',false);
      GRANT USAGE ON SCHEMA public, auth TO anon, authenticated;
      GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon, authenticated;
      CREATE TYPE public.app_role AS ENUM ('admin','super_admin','moderator');
      CREATE TABLE public.user_roles(user_id uuid, role public.app_role,
        PRIMARY KEY(user_id, role));
      CREATE FUNCTION public.has_role(u uuid, r public.app_role) RETURNS boolean
        LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
        SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=u AND role=r) $$;
      CREATE TABLE public.profiles(id uuid PRIMARY KEY);
      CREATE TABLE public.leagues(id uuid PRIMARY KEY, organizer_id uuid);
      CREATE TABLE public.league_seasons(id uuid PRIMARY KEY, league_id uuid REFERENCES public.leagues(id));
      CREATE TABLE public.league_divisions(id uuid PRIMARY KEY);
      CREATE TABLE public.sessions(id uuid PRIMARY KEY);
      CREATE TABLE public.flex_players(id uuid PRIMARY KEY, season_id uuid REFERENCES public.league_seasons(id),
        user_id uuid, division_id uuid, rating numeric DEFAULT 1500);
      CREATE TABLE public.flex_matches(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        season_id uuid NOT NULL REFERENCES public.league_seasons(id), division_id uuid,
        side_a_player_id uuid NOT NULL REFERENCES public.flex_players(id),
        side_b_player_id uuid NOT NULL REFERENCES public.flex_players(id),
        partner_a_id uuid, partner_b_id uuid, session_id uuid,
        scheduled_at timestamptz, deuce_format text DEFAULT 'itf',
        status text DEFAULT 'proposed', cross_division boolean DEFAULT false,
        created_at timestamptz DEFAULT now(), qr_token text,
        qr_token_expires_at timestamptz, side_a_scanned_at timestamptz,
        side_b_scanned_at timestamptz);
      CREATE TABLE public.flex_match_attendance(match_id uuid REFERENCES public.flex_matches(id),
        user_id uuid REFERENCES public.profiles(id), attended_at timestamptz DEFAULT now(),
        PRIMARY KEY(match_id,user_id));
      CREATE TABLE public.flex_match_results(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        match_id uuid UNIQUE REFERENCES public.flex_matches(id),
        winner_side text, sets jsonb, match_format text DEFAULT 'best_of_2_sts',
        reported_by uuid, reported_at timestamptz DEFAULT now(), confirmed_by uuid,
        confirmed_at timestamptz, dispute_note text, status text DEFAULT 'pending_confirm');
      GRANT SELECT ON public.flex_players, public.leagues, public.league_seasons,
        public.profiles, public.user_roles TO authenticated;
      GRANT SELECT, INSERT, UPDATE, DELETE ON public.flex_matches,
        public.flex_match_results TO authenticated;
      GRANT SELECT, INSERT, DELETE ON public.flex_match_attendance TO authenticated;
      ALTER TABLE public.flex_matches ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.flex_match_attendance ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.flex_match_results ENABLE ROW LEVEL SECURITY;
      CREATE POLICY "flex matches read" ON public.flex_matches FOR SELECT TO authenticated USING (true);
      CREATE POLICY "flex matches insert" ON public.flex_matches FOR INSERT TO authenticated
        WITH CHECK (EXISTS(SELECT 1 FROM public.flex_players p
          WHERE p.id=flex_matches.side_a_player_id AND p.user_id=auth.uid()));
      CREATE POLICY "flex_matches side or organizer update" ON public.flex_matches
        FOR UPDATE TO authenticated USING (EXISTS(SELECT 1 FROM public.flex_players p
          WHERE p.id=flex_matches.side_a_player_id AND p.user_id=auth.uid()))
        WITH CHECK (EXISTS(SELECT 1 FROM public.flex_players p
          WHERE p.id=flex_matches.side_a_player_id AND p.user_id=auth.uid()));
      CREATE POLICY "flex_match_attendance self or organizer insert" ON public.flex_match_attendance
        FOR INSERT TO authenticated WITH CHECK (user_id=auth.uid());
      CREATE POLICY "flex_match_attendance readable by participants" ON public.flex_match_attendance
        FOR SELECT TO authenticated USING (user_id=auth.uid());
      CREATE POLICY "flex results read" ON public.flex_match_results FOR SELECT TO authenticated USING (true);
      CREATE POLICY "flex_match_results opponent or organizer update" ON public.flex_match_results
        FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
      INSERT INTO public.profiles VALUES ('${id(1)}'),('${id(2)}');
    `);
    await db.exec(`INSERT INTO public.profiles VALUES ('${id(9)}'),('${id(10)}');
      INSERT INTO public.user_roles VALUES ('${id(9)}','super_admin'),('${id(10)}','moderator');
      INSERT INTO public.leagues VALUES ('${id(20)}','${id(8)}');
      INSERT INTO public.league_seasons VALUES ('${id(21)}','${id(20)}');
      INSERT INTO public.flex_players VALUES
        ('${id(31)}','${id(21)}','${id(1)}',NULL,1500),
        ('${id(32)}','${id(21)}','${id(2)}',NULL,1500);
      INSERT INTO public.flex_matches(id,season_id,side_a_player_id,side_b_player_id,
        status,qr_token,qr_token_expires_at) VALUES
        ('${id(41)}','${id(21)}','${id(31)}','${id(32)}','accepted','${token}',now()+interval '1 hour');`);

    // Predecessor controls: the old table grant/policy admits forged scans and state.
    await asUser(1, "UPDATE public.flex_matches SET side_a_scanned_at=now() WHERE id=$1", [id(41)]);
    assert.equal((await db.query("SELECT side_a_scanned_at IS NOT NULL AS scanned FROM public.flex_matches WHERE id=$1", [id(41)])).rows[0].scanned, true);
    await db.query("UPDATE public.flex_matches SET side_a_scanned_at=NULL WHERE id=$1", [id(41)]);
    await asUser(1, `INSERT INTO public.flex_matches(id,season_id,side_a_player_id,side_b_player_id,
      status,qr_token) VALUES ($1,$2,$3,$4,'accepted',$5)`,
    [id(42), id(21), id(31), id(32), token]);
    await db.query("DELETE FROM public.flex_matches WHERE id=$1", [id(42)]);

    await db.exec(migration);
    await assert.rejects(asUser(1, "UPDATE public.flex_matches SET side_a_scanned_at=now() WHERE id=$1", [id(41)]), /permission denied/);
    await assert.rejects(asUser(2, "UPDATE public.flex_matches SET qr_token=$1 WHERE id=$2", [id(52), id(41)]), /flex_match_qr_still_valid/);
    await assert.rejects(asUser(1, "UPDATE public.flex_matches SET status='attended' WHERE id=$1", [id(41)]), /flex_match_attendance_not_proven/);
    await assert.rejects(asUser(1, `INSERT INTO public.flex_matches(id,season_id,side_a_player_id,side_b_player_id,
      status,qr_token) VALUES ($1,$2,$3,$4,'accepted',$5)`,
    [id(42), id(21), id(31), id(32), token]), /flex_match_insert_protected_state/);
    await db.exec("SET ROLE anon; SELECT set_config('test.role','anon',false)");
    try {
      await assert.rejects(db.query("SELECT public.record_flex_scan($1,$2)", [id(41), token]), /permission denied/);
    } finally {
      await db.exec("RESET ROLE; SELECT set_config('test.role','service_role',false)");
    }
    await assert.rejects(asUser(3, "SELECT public.record_flex_scan($1,$2)", [id(41), token]), /not_participant/);
    await assert.rejects(asUser(1, "SELECT public.record_flex_scan($1,$2)", [id(41), id(52)]), /invalid_qr_token/);
    await db.exec(`INSERT INTO public.flex_matches(id,season_id,side_a_player_id,side_b_player_id,
      status,qr_token,qr_token_expires_at) VALUES
      ('${id(43)}','${id(21)}','${id(31)}','${id(32)}','accepted','${id(53)}',now()-interval '1 minute')`);
    await assert.rejects(asUser(1, "SELECT public.record_flex_scan($1,$2)", [id(43), id(53)]), /qr_token_expired/);
    // Phase C STD-02: side B holds (issues) the QR and can never scan it itself;
    // one in-person scan by the opposing side A proves both players were present.
    await assert.rejects(asUser(2, "SELECT public.record_flex_scan($1,$2)", [id(41), token]), /issuer_cannot_self_scan/);
    const first = (await asUser(1, "SELECT public.record_flex_scan($1,$2) AS result", [id(41), token])).rows[0].result;
    assert.equal(first.side, "a");
    assert.equal(first.both_scanned, true);
    assert.equal(first.status, "attended");
    const replay = (await asUser(1, "SELECT public.record_flex_scan($1,$2) AS result", [id(41), token])).rows[0].result;
    assert.equal(replay.already_scanned, true);
    assert.equal((await asUser(9, "SELECT public.get_flex_match_qr_token($1) AS token", [id(41)])).rows[0].token, token);
    assert.equal((await asUser(10, "SELECT public.get_flex_match_qr_token($1) AS token", [id(41)])).rows[0].token, null);
    assert.equal((await asUser(2, "SELECT public.get_flex_match_qr_token($1) AS token", [id(41)])).rows[0].token, token);
    assert.equal((await asUser(1, "SELECT public.get_flex_match_qr_token($1) AS token", [id(41)])).rows[0].token, null);
    process.stdout.write("flex write authority migration: PASS (predecessor, client denial, scan/replay, super-admin)\n");
  } finally {
    await db.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
