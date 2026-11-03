/**
 * R028-40 SQL integration contract. PGlite exercises the forward migration and
 * policy outcomes; real cross-connection locking is covered only by the
 * qa-tools/pg17 harness and is not claimed from this single-connection test.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const root = join(__dirname, "..", "..");
const migration = readFileSync(
  join(root, "supabase/migrations/20261102170000_s040_atomic_promo_reservations_and_product_metadata.sql"),
  "utf8",
);
const USER = "00000000-0000-4000-8000-000000000401";
const PRODUCT = "00000000-0000-4000-8000-000000000402";
const CAMPAIGN = "00000000-0000-4000-8000-000000000403";

const baseSchema = `
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE authenticated NOLOGIN;
  CREATE ROLE service_role NOLOGIN BYPASSRLS;
  GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
  CREATE TYPE public.notification_category AS ENUM (
    'system','session_reminder','host_op','club','tournament','mvp','weather',
    'admin_broadcast','promo','security','achievement'
  );
  CREATE TABLE public.profiles (id uuid PRIMARY KEY, timezone text);
  CREATE TABLE public.profiles_private (
    id uuid PRIMARY KEY,
    notif_promos boolean,
    notif_minimal_mode boolean,
    notif_quiet_start time,
    notif_quiet_end time,
    reminder_timezone text,
    notif_ignored_streak integer,
    notif_sessions boolean,
    notif_clubs boolean,
    notif_achievements boolean,
    notif_drops boolean
  );
  CREATE TABLE public.notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL, type text NOT NULL, title text NOT NULL,
    body text, link text
  );
  CREATE TABLE public.notification_deliveries (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL, notification_id uuid,
    category public.notification_category NOT NULL,
    priority smallint NOT NULL DEFAULT 5, dedup_key text,
    sent_at timestamptz NOT NULL DEFAULT now(), skipped_reason text,
    campaign_id uuid, metadata jsonb NOT NULL DEFAULT '{}'::jsonb
  );
  CREATE TABLE public.push_campaigns (id uuid PRIMARY KEY, deep_link_target jsonb);
  CREATE TABLE public.notification_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
    campaign_id uuid, dedupe_key text, category text,
    status text NOT NULL DEFAULT 'delivered', created_at timestamptz NOT NULL DEFAULT now()
  );
  CREATE TABLE public.products (
    id uuid PRIMARY KEY, metadata jsonb, faq jsonb, pillars jsonb
  );
`;

let db: PGlite;

async function asService<T>(fn: () => Promise<T>): Promise<T> {
  await db.exec("RESET ROLE; SET request.jwt.claim.role='service_role'; SET ROLE service_role;");
  try {
    return await fn();
  } finally {
    await db.exec("RESET ROLE; SET request.jwt.claim.role='';");
  }
}

async function reserve(
  eventKey: string,
  source = "campaign_dispatch",
  campaignId: string | null = null,
  requireStoreDrops = false,
  userId = USER,
) {
  return asService(async () => {
    const result = await db.query<{ result: Array<{ allowed: boolean; reason: string; user_id: string }> }>(
      `SELECT public.reserve_promo_delivery_slots(ARRAY[$1::uuid],$2,$3,$4::uuid,$5::boolean) AS result`,
      [userId, eventKey, source, campaignId, requireStoreDrops],
    );
    return { ...result, rows: result.rows[0].result };
  });
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(baseSchema);
  await db.exec(migration);
}, 30_000);

beforeEach(async () => {
  await db.exec("RESET ROLE; SET request.jwt.claim.role='';");
  await db.exec(`
    DELETE FROM public.promo_delivery_reservations;
    DELETE FROM public.notification_deliveries;
    DELETE FROM public.notification_history;
    DELETE FROM public.notifications;
    DELETE FROM public.push_campaigns;
    DELETE FROM public.products;
    DELETE FROM public.profiles_private;
    DELETE FROM public.profiles;
    INSERT INTO public.profiles(id,timezone) VALUES ('${USER}','Asia/Kuala_Lumpur');
    INSERT INTO public.profiles_private(
      id,notif_promos,notif_minimal_mode,reminder_timezone,notif_ignored_streak
    ) VALUES ('${USER}',true,false,'Asia/Kuala_Lumpur',0);
    INSERT INTO public.products(id,metadata,faq,pillars)
    VALUES ('${PRODUCT}','{"owner_note":"before","seo_title":""}'::jsonb,null,null);
  `);
});

afterAll(async () => {
  await db?.close();
});

describe("R028-40 durable promo reservations", () => {
  it("requires explicit consent and rejects minimal mode, quiet hours, invalid zones, and missing preference rows", async () => {
    await db.exec(`UPDATE profiles_private SET notif_promos=false WHERE id='${USER}'`);
    expect((await reserve("no-consent")).rows[0]).toMatchObject({ allowed: false, reason: "preference_disabled" });
    await db.exec(`UPDATE profiles_private SET notif_promos=null WHERE id='${USER}'`);
    expect((await reserve("null-consent")).rows[0]).toMatchObject({ allowed: false, reason: "preference_disabled" });
    await db.exec(`UPDATE profiles_private SET notif_promos=true,notif_minimal_mode=true WHERE id='${USER}'`);
    expect((await reserve("minimal")).rows[0]).toMatchObject({ allowed: false, reason: "minimal_mode" });
    await db.exec(`UPDATE profiles_private SET notif_minimal_mode=false,notif_quiet_start='00:00',notif_quiet_end='23:59' WHERE id='${USER}'`);
    expect((await reserve("quiet")).rows[0]).toMatchObject({ allowed: false, reason: "quiet_hours" });
    await db.exec(`UPDATE profiles_private SET notif_quiet_start='22:00',notif_quiet_end='07:00',reminder_timezone='No/Such_Zone' WHERE id='${USER}'`);
    expect((await reserve("invalid-zone")).rows[0]).toMatchObject({ allowed: false, reason: "invalid_timezone" });
    const missing = "00000000-0000-4000-8000-000000000499";
    const missingResult = await reserve("missing", "campaign_dispatch", null, false, missing);
    expect(missingResult.rows[0]).toMatchObject({ allowed: false, reason: "preference_disabled" });
    expect(
      (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM promo_delivery_reservations"))
        .rows[0].n,
    ).toBe(0);
  });

  it("deduplicates the same store-launch event across direct and campaign sources", async () => {
    const event = `store_launch:${PRODUCT}`;
    await db.exec(`UPDATE profiles_private SET notif_drops=true WHERE id='${USER}'`);
    expect((await reserve(event, "store_launch_direct")).rows[0]).toMatchObject({
      allowed: true,
      reason: "reserved",
    });
    expect((await reserve(event, "campaign_dispatch", CAMPAIGN)).rows[0]).toMatchObject({
      allowed: false,
      reason: "duplicate",
    });
    expect(
      (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM promo_delivery_reservations"))
        .rows[0].n,
    ).toBe(1);
  });

  it("caps a recipient at two rolling events and retains reservations after uncertain outcomes", async () => {
    expect((await reserve("event-one")).rows[0].allowed).toBe(true);
    expect((await reserve("event-two")).rows[0].allowed).toBe(true);
    expect((await reserve("event-three")).rows[0]).toMatchObject({ allowed: false, reason: "cap_reached" });
    // There is intentionally no release/update call when the provider outcome is unknown.
    expect(
      (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM promo_delivery_reservations"))
        .rows[0].n,
    ).toBe(2);
  });

  it("counts legacy store-drop campaign history against the shared promo cap", async () => {
    await db.exec(`
      INSERT INTO notification_history(user_id,category,dedupe_key,status)
      VALUES
        ('${USER}','store','campaign:legacy-store-a','delivered'),
        ('${USER}','drops','campaign:legacy-drop-b','delivered');
    `);

    expect((await reserve("new-event")).rows[0]).toMatchObject({
      allowed: false,
      reason: "cap_reached",
    });
    expect(
      (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM promo_delivery_reservations"))
        .rows[0].n,
    ).toBe(0);
  });

  it("checks the store-drop opt-in inside the serialized reservation", async () => {
    await db.exec(`UPDATE profiles_private SET notif_drops=false WHERE id='${USER}'`);
    expect((await reserve("store-one", "campaign_dispatch", CAMPAIGN, true)).rows[0]).toMatchObject({
      allowed: false,
      reason: "preference_disabled",
    });
    await db.exec(`UPDATE profiles_private SET notif_drops=true WHERE id='${USER}'`);
    expect((await reserve("store-two", "campaign_dispatch", CAMPAIGN, true)).rows[0]).toMatchObject({
      allowed: true,
      reason: "reserved",
    });
  });

  it("derives store-drop consent from a store-launch event or source", async () => {
    await db.exec(`UPDATE profiles_private SET notif_drops=false WHERE id='${USER}'`);
    expect((await reserve(`store_launch:${PRODUCT}`, "store_launch_direct")).rows[0]).toMatchObject({
      allowed: false,
      reason: "preference_disabled",
    });
    expect((await reserve(`store_launch:${PRODUCT}`, "campaign_dispatch", CAMPAIGN)).rows[0]).toMatchObject({
      allowed: false,
      reason: "preference_disabled",
    });
    expect((await reserve("ordinary-promo")).rows[0]).toMatchObject({ allowed: true, reason: "reserved" });
  });

  it("routes legacy enqueue_notification promo sends through the same reservation", async () => {
    const event = `store_launch:${PRODUCT}`;
    await db.exec(`UPDATE profiles_private SET notif_drops=true WHERE id='${USER}'`);
    const enqueue = await asService(() =>
      db.query<{ result: { sent: boolean; notification_id: string } }>(
        `SELECT public.enqueue_notification(
          $1::uuid,'promo'::public.notification_category,'store_launch'::text,'Launch'::text,
          'Body'::text,'/product/test'::text,$2::text,5::smallint,NULL::uuid,'{}'::jsonb
        ) AS result`,
        [USER, event],
      ),
    );
    expect(enqueue.rows[0].result.sent).toBe(true);
    expect((await reserve(event)).rows[0]).toMatchObject({ allowed: false, reason: "duplicate" });
    expect(
      (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM promo_delivery_reservations"))
        .rows[0].n,
    ).toBe(1);
  });

  it("requires drops consent for any legacy store_launch event", async () => {
    await db.exec(`UPDATE profiles_private SET notif_drops=false WHERE id='${USER}'`);
    const enqueue = await asService(() =>
      db.query<{ result: { sent: boolean; reason: string } }>(
        `SELECT public.enqueue_notification(
          $1::uuid,'promo'::public.notification_category,'store_launch'::text,'Launch'::text,
          'Body'::text,'/product/test'::text,$2::text,5::smallint,NULL::uuid,'{}'::jsonb
        ) AS result`,
        [USER, "launch-notice:legacy-product"],
      ),
    );
    expect(enqueue.rows[0].result).toMatchObject({ sent: false, reason: "preference_disabled" });
    expect(
      (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM promo_delivery_reservations"))
        .rows[0].n,
    ).toBe(0);
    expect(
      (await db.query<{ n: number }>("SELECT count(*)::int AS n FROM notification_history")).rows[0]
        .n,
    ).toBe(0);
  });

  it("returns the whole recipient result as one JSON value rather than a capped row set", async () => {
    const contract = await db.query<{ proretset: boolean; result_type: string }>(`
      SELECT p.proretset, pg_catalog.pg_get_function_result(p.oid) AS result_type
      FROM pg_catalog.pg_proc p
      JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname='reserve_promo_delivery_slots'
    `);
    expect(contract.rows).toEqual([{ proretset: false, result_type: "jsonb" }]);

    const ids = Array.from({ length: 1205 }, (_, index) =>
      `00000000-0000-4000-8000-${String(index + 5000).padStart(12, "0")}`,
    );
    await db.exec(`INSERT INTO profiles_private(id,notif_promos,notif_minimal_mode,notif_drops)
      SELECT value::uuid,true,false,true FROM jsonb_array_elements_text('${JSON.stringify(ids)}'::jsonb)`);
    const result = await asService(() => db.query<{ result: Array<{ user_id: string; allowed: boolean }> }>(
      `SELECT public.reserve_promo_delivery_slots($1::uuid[],'large-result','campaign_dispatch') AS result`,
      [ids],
    ));
    expect(result.rows[0].result).toHaveLength(ids.length);
    expect(result.rows[0].result.every((row) => row.allowed)).toBe(true);
  });

  it("merges generated SEO and launch fields without replacing owner metadata", async () => {
    const seo = await asService(() =>
      db.query<{ result: { ok: boolean; applied: string[] } }>(
        `SELECT public.apply_product_seo_patch($1::uuid,$2::jsonb,NULL,NULL) AS result`,
        [PRODUCT, JSON.stringify({ seo_title: "Generated title" })],
      ),
    );
    expect(seo.rows[0].result).toMatchObject({ ok: true, applied: ["seo_title"] });
    await asService(() =>
      db.query(`SELECT public.claim_product_launch_announcement($1::uuid)`, [PRODUCT]),
    );
    const product = await db.query<{ metadata: Record<string, unknown> }>(
      "SELECT metadata FROM products WHERE id=$1::uuid",
      [PRODUCT],
    );
    expect(product.rows[0].metadata).toMatchObject({
      owner_note: "before",
      seo_title: "Generated title",
    });
    expect(typeof product.rows[0].metadata.launched_at).toBe("string");
  });

  it("keeps the reservation RPC service-role only", async () => {
    await db.exec("SET request.jwt.claim.role='authenticated'; SET ROLE authenticated;");
    await expect(
      db.query(
        `SELECT public.reserve_promo_delivery_slots(ARRAY['${USER}'::uuid],'forbidden','campaign_dispatch',NULL)`,
      ),
    ).rejects.toThrow(/permission denied/i);
  });
});
