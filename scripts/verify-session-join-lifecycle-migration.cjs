const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const migration = readFileSync(
  path.join(__dirname, "..", "supabase", "migrations", "20260926100000_session_join_lifecycle.sql"),
  "utf8",
);
const closed = "11111111-1111-1111-1111-111111111111";
const open = "22222222-2222-2222-2222-222222222222";

async function createFixture(anchor, extra = "") {
  const db = new PGlite();
  await db.exec(`
      create table public.sessions (
        id uuid primary key, status text not null, end_at timestamptz,
        joins_locked boolean not null default false
      );
      create function public.join_session(_session_id uuid) returns text
      language plpgsql security definer set search_path = pg_catalog, public as $$
      declare _joins_locked boolean;
      begin
        select joins_locked into _joins_locked from public.sessions
          where id = _session_id for update;
        ${extra}
        IF COALESCE(_joins_locked${anchor}false) THEN
          raise exception 'Joins locked';
        END IF;
        perform set_config('ilwir.join_authorized', _session_id::text, true);
        return 'joined';
      end $$;
      insert into public.sessions(id,status,end_at) values
        ('${closed}','cancelled',now() + interval '1 hour'),
        ('${open}','scheduled',now() + interval '1 hour');
    `);
  return db;
}

async function checkVariant(anchor) {
  const db = await createFixture(anchor);
  try {
    // Negative control: the predecessor admits a cancelled session.
    assert.equal((await db.query("select public.join_session($1) as status", [closed])).rows[0].status, "joined");
    await db.exec(migration);
    await assert.rejects(db.query("select public.join_session($1)", [closed]), /closed or has ended/);
    assert.equal((await db.query("select public.join_session($1) as status", [open])).rows[0].status, "joined");
    await db.query("update public.sessions set end_at = now() - interval '1 second' where id = $1", [open]);
    await assert.rejects(db.query("select public.join_session($1)", [open]), /closed or has ended/);
    await db.exec(migration);
    const body = (await db.query("select pg_get_functiondef('public.join_session(uuid)'::regprocedure) as body")).rows[0].body;
    assert.equal(body.split("Session is closed or has ended").length - 1, 1);
    process.stdout.write(`PASS join lifecycle ${anchor === ", " ? "spaced" : "compact"} anchor, denial and replay\n`);
  } finally {
    await db.close();
  }
}

async function checkRejectedVariant(label, anchor, extra, expected) {
  const db = await createFixture(anchor, extra);
  try {
    const before = (await db.query("select pg_get_functiondef('public.join_session(uuid)'::regprocedure) as body")).rows[0].body;
    await assert.rejects(db.exec(migration), expected);
    await db.exec("ROLLBACK");
    const after = (await db.query("select pg_get_functiondef('public.join_session(uuid)'::regprocedure) as body")).rows[0].body;
    assert.equal(after, before);
    process.stdout.write(`PASS join lifecycle ${label} rejection\n`);
  } finally {
    await db.close();
  }
}

(async () => {
  await checkVariant(",");
  await checkVariant(", ");
  await checkRejectedVariant("unknown-contract", ",  ", "", /expected guarded-rejoin contract/);
  await checkRejectedVariant("unmarked-guard", ", ", "-- Session is closed or has ended", /unmarked lifecycle guard/);
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
