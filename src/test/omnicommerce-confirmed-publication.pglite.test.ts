// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { beforeAll, afterAll, describe, expect, it } from "vitest";

const db = new PGlite();
const read = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const migration = (p: string) => read("supabase/migrations/" + p + ".sql");
const actor = randomUUID(),
  outsider = randomUUID();
const on = { hitpay: true, whatsapp: false, duitnow: false };
const off = { hitpay: false, whatsapp: false, duitnow: false };
async function rpc<T>(name: string, args: unknown[]) {
  return (
    await db.query<{ result: T }>(
      "select public." + name + "(" + args.map((_, i) => "$" + (i + 1)).join(",") + ") result",
      args,
    )
  ).rows[0].result;
}
type Snapshot = {
  revision: string;
  configuration_revision: string;
  publication_revision: string;
  product: Record<string, unknown>;
};
const snapshot = (id: string) => rpc<Snapshot>("admin_product_publication_snapshot_v1", [id]);
let seq = 0;
function command(id: string, s: Snapshot, effective = on, a: string | null = actor) {
  seq++;
  return [
    id,
    a,
    s.revision,
    s.configuration_revision,
    s.publication_revision,
    JSON.stringify(effective),
    seq.toString(16).padStart(64, "0"),
    a === null
      ? null
      : JSON.stringify({
          nonce: String(seq).padStart(22, "0"),
          tool: "store_publish_product_with_confirmation",
          fingerprint: "a".repeat(64),
          expires_at: Date.now() + 900000,
        }),
  ];
}
const publish = (args: unknown[]) =>
  rpc<{
    ok: boolean;
    reasons?: string[];
    replayed?: boolean;
    changed?: boolean;
    audit_id?: string;
  }>("publish_product_atomic", args);
async function seed(status = "draft", paid = true, slug = "publication-test") {
  const id = randomUUID(),
    image = randomUUID(),
    variant = randomUUID(),
    price = paid ? 1000 : 0;
  await db.query(
    "insert into products(id,title,slug,price_cents,status,is_active,catalog_visible,billing_model,payment_rails,publish_at) values($1,'Actual product',$2,$3,$4,false,false,$5,$6,now()-interval '1 hour')",
    [id, slug, price, status, paid ? "one_time" : "free", JSON.stringify(on)],
  );
  await db.query(
    "insert into product_variants(id,product_id,price_cents,stock) values($1,$2,$3,3)",
    [variant, id, price],
  );
  await db.query(
    "insert into product_images(id,product_id,url,alt) values($1,$2,'https://example.invalid/fixture.png','fixture')",
    [image, id],
  );
  return { id, image, variant };
}
async function counts(id: string) {
  const r = await db.query<{ receipts: number; events: number }>(
    "select (select count(*)::int from store_audit_log where entity_id=$1 and action='store.product_publish') receipts,(select count(*)::int from store_omni_events_v1 where aggregate_id=$1 and event_type='product.published') events",
    [id],
  );
  return r.rows[0];
}
beforeAll(async () => {
  await db.exec("create role anon; create role authenticated; create role service_role bypassrls;");
  await db.exec(read("src/test/fixtures/omnicommerce-merchant-native-bootstrap.sql"));
  await db.exec(migration("20261017092000_store_safe_delete_and_audit"));
  await db.exec(migration("20261124223400_omnicommerce_product_replay_binding"));
  await db.exec(migration("20261022099000_mcp_confirm_token_uses"));
  await db.exec(read("src/test/fixtures/r56-publication-base.sql"));
  const assetSql = migration("20261003101000_product_entitlements");
  const assetTable = assetSql.match(
    /CREATE TABLE IF NOT EXISTS public\.product_digital_assets \([\s\S]*?\n\);/,
  );
  if (!assetTable) throw Error("Missing existing digital asset schema");
  await db.exec(assetTable[0]);
  const revision = migration("20261124223500_omnicommerce_payment_config_revision");
  const start = revision.indexOf("CREATE FUNCTION public.hitpay_config_revision_v1()");
  const end = revision.indexOf("$$;", start) + 3;
  await db.exec(revision.slice(start, end));
  await db.exec(migration("20261101102500_store_product_rails_audit_atomic"));
  await db.exec(migration("20261124223700_omnicommerce_product_rail_confirmation"));
  await db.exec(migration("20261003103000_publish_visibility"));
  await db.exec(
    read("src/test/fixtures/omnicommerce-event-native-bootstrap.sql")
      .split("\n")
      .filter((line) =>
        /^CREATE TABLE (payments|refund_requests|product_entitlements)\(/.test(line),
      )
      .join("\n"),
  );
  await db.exec(migration("20261124223200_omnicommerce_canonical_event_producer"));
  // These peripheral media tables are fixture shapes, not native media acceptance.
  // The actual publication migration reads and fences their rows.
  await db.exec(
    "create table store_media_assets(id uuid primary key,path text,archived bool default false); create table store_product_media_slots(id uuid primary key,product_id uuid references products(id),slot_key text,asset_id uuid references store_media_assets(id),gallery_image_id uuid references product_images(id),asset_path text,variant_id uuid references product_variants(id),version int default 1);",
  );
  // R45 is still review-only: exercise its actual advisory lock and supply a
  // controlled nonsecret readiness response. This is NOT a test of R45's full
  // provider, issuer, role-graph or native concurrency acceptance.
  const r45 = read("docs/agentic/omnicommerce/r45-payment-authority-v2-review.sql");
  const lockStart = r45.indexOf("CREATE FUNCTION public._payment_authority_lock_v2()");
  await db.exec(r45.slice(lockStart, r45.indexOf("END $$;", lockStart) + 7));
  await db.exec(
    "create table fixture_readiness(ready boolean not null); insert into fixture_readiness values(true); create function public.admin_payment_readiness_v2() returns jsonb language sql stable as $$ select jsonb_build_object('authority_version','payment-authority-v2','revision',public.hitpay_config_revision_v1(),'ready',jsonb_build_object('hitpay',ready,'whatsapp',false,'duitnow',false),'domain_rules',jsonb_build_object('store',jsonb_build_object('hitpay',true,'whatsapp',false,'duitnow',false),'boosts',jsonb_build_object('hitpay',true))) from public.fixture_readiness $$;",
  );
  await db.exec(migration("20261127101000_omnicommerce_confirmed_publication"));
  await db.query("insert into user_roles values($1,'admin'),($2,'player')", [actor, outsider]);
  await db.exec("set request.jwt.claim.role='service_role'");
}, 30000);
afterAll(async () => db.close());
describe("actual confirmed-publication SQL with isolated dependency fixtures", () => {
  it("commits exact visibility, canonical event and durable receipt once", async () => {
    const { id } = await seed();
    const c = command(id, await snapshot(id));
    const first = await publish(c);
    expect(first).toMatchObject({ ok: true, changed: true, replayed: false });
    expect(await publish(c)).toMatchObject({
      ok: true,
      changed: false,
      replayed: true,
      audit_id: first.audit_id,
    });
    expect((await snapshot(id)).product).toMatchObject({
      status: "published",
      is_active: true,
      catalog_visible: true,
    });
    expect(await counts(id)).toEqual({ receipts: 1, events: 1 });
    expect(
      (
        await db.query<{ allowed: boolean }>(
          "select has_function_privilege('service_role','public.publish_product_atomic(uuid,uuid)','EXECUTE') allowed",
        )
      ).rows[0].allowed,
    ).toBe(false);
  });
  it("refuses changed gallery and media asset/slot versions", async () => {
    const { id, image } = await seed();
    const asset = randomUUID(),
      slot = randomUUID();
    await db.query("insert into store_media_assets(id,path) values($1,'library/fixture.png')", [
      asset,
    ]);
    await db.query(
      "insert into store_product_media_slots(id,product_id,slot_key,asset_id,asset_path) values($1,$2,'primary',$3,'library/fixture.png')",
      [slot, id, asset],
    );
    const c = command(id, await snapshot(id));
    await db.query("update store_media_assets set archived=true where id=$1", [asset]);
    expect(await publish(c)).toMatchObject({ ok: false, reasons: ["publication_preview_stale"] });
    expect(await publish(command(id, await snapshot(id)))).toMatchObject({
      ok: false,
      reasons: ["media_slot_unavailable"],
    });
    await db.query("update store_media_assets set archived=false where id=$1", [asset]);
    const c2 = command(id, await snapshot(id));
    await db.query("update store_product_media_slots set version=2 where id=$1", [slot]);
    expect(await publish(c2)).toMatchObject({ ok: false, reasons: ["publication_preview_stale"] });
    const c3 = command(id, await snapshot(id));
    await db.query("update product_images set alt='changed' where id=$1", [image]);
    expect(await publish(c3)).toMatchObject({ ok: false, reasons: ["publication_preview_stale"] });
    expect(await counts(id)).toEqual({ receipts: 0, events: 0 });
  });
  it("checks effective rail again inside transaction, refuses forged/expired approval and unauthorized actor", async () => {
    const { id } = await seed();
    const c = command(id, await snapshot(id));
    await db.exec("update fixture_readiness set ready=false");
    expect(await publish(c)).toMatchObject({ ok: false, reasons: ["publication_preview_stale"] });
    expect(await publish(command(id, await snapshot(id), off))).toMatchObject({
      ok: false,
      reasons: ["payment_rail_unavailable"],
    });
    await db.exec("update fixture_readiness set ready=true");
    await expect(publish(command(id, await snapshot(id), on, outsider))).rejects.toThrow(
      /PRODUCT_STAFF_REQUIRED/,
    );
    const expired = command(id, await snapshot(id));
    expired[7] = JSON.stringify({
      ...JSON.parse(String(expired[7])),
      expires_at: Date.now() - 1000,
    });
    await expect(publish(expired)).rejects.toThrow(/confirm_token_expired/);
    expect(await counts(id)).toEqual({ receipts: 0, events: 0 });
  });
  it("allows only due scheduled null-actor activation, never a private QA item", async () => {
    const { id } = await seed("scheduled", false);
    const args = command(id, await snapshot(id), off, null);
    expect(await publish(args)).toMatchObject({ ok: true, changed: true });
    expect(await publish(args)).toMatchObject({ ok: true, replayed: true });
    const draft = await seed("draft", false);
    expect(await publish(command(draft.id, await snapshot(draft.id), off, null))).toMatchObject({
      ok: false,
      reasons: ["publication_not_due"],
    });
    const qa = await seed("scheduled", false, " QA-example");
    expect(await publish(command(qa.id, await snapshot(qa.id), off, null))).toMatchObject({
      ok: false,
      reasons: ["qa_fixture_private"],
    });
  });
  it("blocks legacy generic activation and unauthorized rail edits", async () => {
    const { id } = await seed();
    const before = (
      await db.query<{ p: unknown }>("select to_jsonb(p) p from products p where id=$1", [id])
    ).rows[0].p;
    for (const patch of [
      { is_active: true, status: "published", catalog_visible: true },
      { payment_rails: on },
    ]) {
      await expect(
        rpc("confirm_store_product_mutation", [
          id,
          actor,
          "store_set_product_active",
          JSON.stringify(before),
          JSON.stringify(patch),
          randomUUID(),
        ]),
      ).rejects.toThrow(/publication_confirmation_required/);
    }
    expect(await counts(id)).toEqual({ receipts: 0, events: 0 });
  });
  it("rolls back nonce, visibility and event if receipt insert fails", async () => {
    const { id } = await seed();
    const args = command(id, await snapshot(id));
    await db.exec(
      "create function fixture_reject_receipt() returns trigger language plpgsql as $$ begin if new.action='store.product_publish' then raise exception 'fixture_receipt_failure'; end if; return new; end $$; create trigger fixture_reject_receipt before insert on store_audit_log for each row execute function fixture_reject_receipt();",
    );
    try {
      await expect(publish(args)).rejects.toThrow(/fixture_receipt_failure/);
      expect(await counts(id)).toEqual({ receipts: 0, events: 0 });
      expect((await snapshot(id)).product.status).toBe("draft");
    } finally {
      await db.exec(
        "drop trigger fixture_reject_receipt on store_audit_log;drop function fixture_reject_receipt();",
      );
    }
    expect(await publish(args)).toMatchObject({ ok: true, changed: true, replayed: false });
  });
});
