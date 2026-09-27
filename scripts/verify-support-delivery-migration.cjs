const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const migration = readFileSync(path.join(__dirname, "..", "supabase", "migrations",
  "20260926103000_support_delivery_outbox.sql"), "utf8");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function main() {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE TABLE public.user_roles(user_id uuid, role text);
      CREATE TABLE public.support_threads(id uuid PRIMARY KEY, user_id uuid,
        last_message_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
        admin_unread_count integer NOT NULL DEFAULT 0, user_unread_count integer NOT NULL DEFAULT 0);
      CREATE TABLE public.support_messages(id uuid PRIMARY KEY, thread_id uuid REFERENCES public.support_threads(id),
        sender_id uuid, sender_role text, body text, created_at timestamptz NOT NULL DEFAULT now());
      CREATE TABLE public.notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid,
        type text, title text, body text, link text);
      CREATE TABLE public.notification_deliveries(user_id uuid, notification_id uuid REFERENCES public.notifications(id),
        category text, priority smallint, dedup_key text);
      CREATE TABLE public.notification_history(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid,
        title text, body text, url text, category text, status text,
        delivered_at timestamptz NOT NULL DEFAULT now(), dedupe_key text);
      CREATE FUNCTION public.support_notification_preview(_body text, _audience text)
        RETURNS text LANGUAGE sql AS $$ SELECT 'Open support message'::text $$;
      CREATE FUNCTION public.support_after_message() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RETURN NEW; END $$;
      CREATE TRIGGER support_after_message_trg AFTER INSERT ON public.support_messages
        FOR EACH ROW EXECUTE FUNCTION public.support_after_message();
      INSERT INTO public.user_roles VALUES ('${id(2)}','admin'), ('${id(3)}','super_admin');
      INSERT INTO public.support_threads(id,user_id) VALUES ('${id(10)}','${id(1)}');
    `);
    // The predecessor trigger commits the message but creates no delivery job.
    await db.query(`INSERT INTO public.support_messages(id,thread_id,sender_id,sender_role,body)
      VALUES ($1,$2,$3,'user','before migration')`, [id(19), id(10), id(1)]);
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.notifications")).rows[0].n, 0);
    await db.exec(migration);
    await db.query(`INSERT INTO public.support_messages(id,thread_id,sender_id,sender_role,body)
      VALUES ($1,$2,$3,'user','otp 123456')`, [id(20), id(10), id(1)]);

    let rows = (await db.query(`SELECT channel,count(*)::integer AS n FROM public.support_delivery_jobs
      GROUP BY channel ORDER BY channel`)).rows;
    assert.deepEqual(rows, [{ channel: "email", n: 2 }, { channel: "push", n: 2 }]);
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.notifications")).rows[0].n, 2);
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.notification_deliveries")).rows[0].n, 2);
    assert.equal((await db.query("SELECT bool_and(delivered_at IS NULL) AS queued FROM public.notification_history")).rows[0].queued, true);
    assert.equal((await db.query("SELECT admin_unread_count AS n FROM public.support_threads")).rows[0].n, 1);
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.notifications WHERE body LIKE '%123456%'")).rows[0].n, 0);

    await db.query(`INSERT INTO public.support_messages(id,thread_id,sender_id,sender_role,body)
      VALUES ($1,$2,$3,'admin','reply')`, [id(21), id(10), id(2)]);
    rows = (await db.query("SELECT user_id,channel FROM public.support_delivery_jobs WHERE message_id=$1", [id(21)])).rows;
    assert.deepEqual(rows, [{ user_id: id(1), channel: "push" }]);
    assert.equal((await db.query("SELECT user_unread_count AS n FROM public.support_threads")).rows[0].n, 1);

    await db.exec("SET ROLE authenticated");
    await assert.rejects(db.query("SELECT * FROM public.claim_support_deliveries()"), /permission denied/);
    await assert.rejects(db.query("SELECT * FROM public.support_delivery_jobs"), /permission denied/);
    await db.exec("RESET ROLE");
    await db.exec("SET ROLE service_role");
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.claim_support_deliveries()")).rows[0].n, 5);
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.claim_support_deliveries()")).rows[0].n, 0);
    await db.exec("RESET ROLE");
    await db.exec("UPDATE public.support_delivery_jobs SET lease_until=now()-interval '1 second'");
    await db.exec("SET ROLE service_role");
    assert.equal((await db.query("SELECT count(*)::integer AS n FROM public.claim_support_deliveries()")).rows[0].n, 5);
    await db.exec("RESET ROLE");
    process.stdout.write("PASS support outbox fan-out, role isolation, claim and lease replay\n");
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
