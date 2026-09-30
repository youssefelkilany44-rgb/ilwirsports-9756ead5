const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const migration = readFileSync(path.join(__dirname, "..", "supabase", "migrations",
  "20260926101000_team_registration_authority.sql"), "utf8");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function main() {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$
        SELECT current_setting('request.jwt.claim.role', true) $$;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
      GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO authenticated, service_role;
      CREATE TABLE public.league_seasons(id uuid PRIMARY KEY, status text NOT NULL,
        max_teams integer NOT NULL, entry_fee_cents integer NOT NULL, currency text NOT NULL);
      CREATE TABLE public.league_teams(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        season_id uuid NOT NULL REFERENCES public.league_seasons(id), name text NOT NULL,
        club_id uuid, captain_user_id uuid NOT NULL, status text NOT NULL DEFAULT 'pending_payment',
        amount_cents integer NOT NULL, discount_pct integer NOT NULL DEFAULT 0,
        discount_source_tier text, featured boolean NOT NULL DEFAULT false,
        payment_method text, payment_ref text, approved_by uuid, approved_at timestamptz,
        UNIQUE(season_id, captain_user_id));
      CREATE TABLE public.profiles(id uuid PRIMARY KEY);
      CREATE TABLE public.league_team_players(team_id uuid REFERENCES public.league_teams(id),
        user_id uuid REFERENCES public.profiles(id), added_by uuid,
        PRIMARY KEY(team_id, user_id));
      CREATE TABLE public.order_entitlements(kind text, target_id uuid, user_id uuid,
        amount_cents integer, currency text);
      GRANT SELECT ON public.league_seasons, public.order_entitlements TO authenticated, service_role;
      GRANT SELECT, INSERT, UPDATE, DELETE ON public.league_teams TO authenticated, service_role;
      GRANT SELECT, INSERT ON public.league_team_players TO service_role;
      GRANT INSERT, UPDATE ON public.order_entitlements TO service_role;
      CREATE FUNCTION public.guard_league_team_update() RETURNS trigger
        LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
        BEGIN
          IF auth.role() <> 'service_role' AND auth.uid() <> '${id(9)}' THEN
            RAISE EXCEPTION 'league_team_update_forbidden' USING ERRCODE = '42501';
          END IF;
          RETURN NEW;
        END $$;
      CREATE TRIGGER guard_league_team_update BEFORE UPDATE ON public.league_teams
        FOR EACH ROW EXECUTE FUNCTION public.guard_league_team_update();
      INSERT INTO public.league_seasons VALUES
        ('${id(20)}','open',2,1000,'MYR'), ('${id(21)}','open',2,0,'MYR');
      INSERT INTO public.profiles VALUES ('${id(1)}'),('${id(2)}'),('${id(9)}');
      INSERT INTO public.league_teams(id,season_id,name,captain_user_id,status,amount_cents,
        payment_method) VALUES
        ('${id(30)}','${id(20)}','Paid','${id(1)}','confirmed',1000,'hitpay'),
        ('${id(31)}','${id(21)}','Free','${id(2)}','pending_payment',0,'free');
    `);

    await db.exec(`SET ROLE authenticated;
      SET request.jwt.claim.role='authenticated';
      SET request.jwt.claim.sub='${id(9)}';`);
    await db.query("UPDATE public.league_teams SET featured=true WHERE id=$1", [id(30)]);
    await db.query("DELETE FROM public.league_teams WHERE id=$1", [id(30)]);
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.league_teams WHERE id=$1", [id(30)])).rows[0].n, 0);
    await db.exec("RESET ROLE");
    await db.query(`INSERT INTO public.league_teams(id,season_id,name,captain_user_id,status,
      amount_cents,payment_method) VALUES ($1,$2,'Paid',$3,'confirmed',1000,'hitpay')`,
      [id(30), id(20), id(1)]);

    await db.exec(migration);
    await db.exec(`SET ROLE authenticated;
      SET request.jwt.claim.role='authenticated';
      SET request.jwt.claim.sub='${id(9)}';`);
    await assert.rejects(db.query(`INSERT INTO public.league_teams(season_id,name,
      captain_user_id,amount_cents) VALUES ($1,'Forged',$2,1)`, [id(20), id(9)]), /permission denied/);
    await assert.rejects(db.query("SELECT public.register_league_team($1::jsonb,$2::uuid[])",
      [JSON.stringify({ season_id: id(20), name: "Forged", captain_user_id: id(9),
        amount_cents: 1, discount_pct: 0 }), [id(9)]]), /permission denied/);
    await assert.rejects(db.query("DELETE FROM public.league_teams WHERE id=$1", [id(30)]), /permission denied/);
    await assert.rejects(db.query("UPDATE public.league_teams SET featured=true WHERE id=$1", [id(30)]), /league_team_protected_fields/);
    await assert.rejects(db.query("UPDATE public.league_teams SET club_id=$1 WHERE id=$2", [id(9), id(30)]), /league_team_protected_fields/);
    await assert.rejects(db.query("UPDATE public.league_teams SET approved_by=$1 WHERE id=$2", [id(9), id(30)]), /league_team_protected_fields/);
    await assert.rejects(db.query("UPDATE public.league_teams SET status='withdrawn' WHERE id=$1", [id(30)]), /league_team_payment_authority_required/);
    await db.query(`UPDATE public.league_teams SET status='confirmed',
      approved_by=$1, approved_at=now() WHERE id=$2`, [id(9), id(31)]);
    assert.equal((await db.query("SELECT status FROM public.league_teams WHERE id=$1", [id(31)])).rows[0].status, "confirmed");
    await db.exec("RESET ROLE");

    await db.exec("SET ROLE service_role; SET request.jwt.claim.role='service_role'");
    await assert.rejects(db.query("SELECT public.register_league_team($1::jsonb,$2::uuid[])",
      [JSON.stringify({ season_id: id(20), name: "Underpriced", captain_user_id: id(2),
        amount_cents: 1, discount_pct: 0 }), [id(2)]]), /league_team_price_changed/);
    const payload = JSON.stringify({ season_id: id(20), name: "Valid", captain_user_id: id(2),
      amount_cents: 1000, discount_pct: 0 });
    await assert.rejects(db.query("SELECT public.register_league_team($1::jsonb,$2::uuid[])",
      [payload, [id(2), id(99)]]), /foreign key/);
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.league_teams WHERE season_id=$1", [id(20)])).rows[0].n, 1);
    const result = (await db.query("SELECT public.register_league_team($1::jsonb,$2::uuid[]) AS team",
      [payload, [id(2), id(9)]])).rows[0].team;
    assert.equal(result.status, "pending_payment");
    assert.equal(result.currency, "MYR");
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.league_team_players WHERE team_id=$1", [result.id])).rows[0].n, 2);
    await assert.rejects(db.query("SELECT public.register_league_team($1::jsonb,$2::uuid[])",
      [JSON.stringify({ ...JSON.parse(payload), captain_user_id: id(9) }), [id(9)]]), /season_full/);
    // Owner decision 2026-09-30: captain transfer allowed via service path to a rostered player.
    await db.query("INSERT INTO public.order_entitlements VALUES ('league_entry',$1,$2,1000,'MYR')", [result.id, id(2)]);
    await assert.rejects(db.query("UPDATE public.league_teams SET captain_user_id=$1 WHERE id=$2", [id(1), result.id]), /league_team_price_snapshot_immutable/);
    await db.query("UPDATE public.league_teams SET captain_user_id=$1 WHERE id=$2", [id(9), result.id]);
    assert.equal((await db.query("SELECT captain_user_id FROM public.league_teams WHERE id=$1", [result.id])).rows[0].captain_user_id, id(9));
    assert.equal((await db.query("SELECT user_id FROM public.order_entitlements WHERE target_id=$1", [result.id])).rows[0].user_id, id(9));
    await db.exec("RESET ROLE");
    await db.exec(`GRANT SELECT ON public.league_team_players TO authenticated; SET ROLE authenticated;
      SET request.jwt.claim.role='authenticated'; SET request.jwt.claim.sub='${id(9)}';`);
    await assert.rejects(db.query("UPDATE public.league_teams SET captain_user_id=$1 WHERE id=$2", [id(2), result.id]), /league_team_price_snapshot_immutable/);
    await db.exec("RESET ROLE");
    process.stdout.write("team registration authority migration: PASS (predecessor, roles, free approval, price, capacity, roster rollback)\n");
  } finally {
    await db.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
