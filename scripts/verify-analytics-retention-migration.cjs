// PGlite proof for 20261002120000_analytics_retention.sql. Minimal fixtures;
// the migration runs verbatim (twice, for idempotency). Local only — never
// point this at a real database.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const MIGRATION = "20261002120000_analytics_retention.sql";
const sql = readFileSync(path.join(__dirname, "..", "supabase", "migrations", MIGRATION), "utf8");

async function main() {
  const db = new PGlite();
  const q = (text, v = []) => db.query(text, v);
  const one = async (text, v = []) => Object.values((await q(text, v)).rows[0])[0];
  const asRole = async (role, run) => {
    await db.exec(`SET ROLE ${role}`);
    try { return await run(); } finally { await db.exec("RESET ROLE"); }
  };
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
      CREATE TABLE public.analytics_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL,
        props jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE public.client_errors (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), message text NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(), last_seen_at timestamptz NOT NULL DEFAULT now());
      ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;
      ALTER TABLE public.client_errors ENABLE ROW LEVEL SECURITY;
    `);
    // 5 old (120d), 3 recent (3d) analytics rows.
    await db.exec(`
      INSERT INTO public.analytics_events(name, created_at)
        SELECT 'old', now() - interval '120 days' FROM generate_series(1,5);
      INSERT INTO public.analytics_events(name, created_at)
        SELECT 'new', now() - interval '3 days' FROM generate_series(1,3);
      -- client_errors: stale (60d), recent, and a long-lived error still recurring.
      INSERT INTO public.client_errors(message, created_at, last_seen_at) VALUES
        ('stale', now() - interval '60 days', now() - interval '60 days'),
        ('stale2', now() - interval '45 days', now() - interval '45 days'),
        ('recent', now() - interval '2 days', now() - interval '2 days'),
        ('recurring', now() - interval '200 days', now() - interval '1 day');
    `);

    await db.exec(sql);
    await db.exec(sql); // idempotent re-apply

    assert.equal(
      await one("SELECT count(*)::int FROM pg_indexes WHERE indexname = 'analytics_events_created_at_idx'"),
      1,
    );
    assert.equal(
      await one(
        "SELECT prosecdef FROM pg_proc WHERE proname = 'prune_analytics_events' AND pronamespace = 'public'::regnamespace",
      ),
      true,
    );

    // Least privilege: anon / authenticated cannot execute, service_role can.
    for (const role of ["anon", "authenticated"]) {
      await assert.rejects(
        asRole(role, () => q("SELECT public.prune_analytics_events(90, 5000)")),
        /permission denied/,
        `${role} must not execute prune_analytics_events`,
      );
    }
    assert.equal(await one("SELECT count(*)::int FROM public.analytics_events"), 8, "denied calls deleted nothing");

    // Bounded batch: _batch=2 removes exactly 2 old events + 2 stale errors.
    const first = await asRole("service_role", () => one("SELECT public.prune_analytics_events(90, 2)"));
    assert.equal(first, 4);
    assert.equal(await one("SELECT count(*)::int FROM public.analytics_events WHERE name='old'"), 3);

    const second = await asRole("service_role", () => one("SELECT public.prune_analytics_events(90, 5000)"));
    assert.equal(second, 3);
    assert.equal(await one("SELECT count(*)::int FROM public.analytics_events WHERE name='old'"), 0);
    assert.equal(await one("SELECT count(*)::int FROM public.analytics_events WHERE name='new'"), 3, "recent events kept");
    const kept = (await q("SELECT message FROM public.client_errors ORDER BY message")).rows.map((r) => r.message);
    assert.deepEqual(kept, ["recent", "recurring"], "only errors unseen for 30d are pruned");

    // Nothing left to prune; keep_days floor (7) protects recent rows from _keep_days=0.
    assert.equal(await asRole("service_role", () => one("SELECT public.prune_analytics_events(0, 5000)")), 0);
    assert.equal(await one("SELECT count(*)::int FROM public.analytics_events"), 3);

    process.stdout.write(
      "PASS analytics retention: index, SECURITY DEFINER prune (bounded batch, old-only), anon/authenticated denied, idempotent, pg_cron branch skipped when absent\n",
    );
  } finally {
    await db.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
