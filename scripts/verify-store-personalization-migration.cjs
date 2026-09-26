const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const root = path.resolve(__dirname, "..");
const sql = (name) => readFileSync(path.join(root, "supabase", "migrations", name), "utf8");
const LIVE = "11111111-1111-1111-1111-111111111111";
const DRAFT = "22222222-2222-2222-2222-222222222222";
const STAFF = "33333333-3333-3333-3333-333333333333";
const config = JSON.stringify({ version: 1, enabled: true, fields: [{
  id: "player_number", type: "digit_text", label: { en: "Number" },
  order: 0, required: true, maxLength: 2, minValue: 0, maxValue: 99,
}] });

async function main() {
  const db = new PGlite();
  const query = (statement, params) => db.query(statement, params);
  const role = async (name, action) => {
    await db.exec(`set role ${name}`);
    try { return await action(); } finally { await db.exec("reset role"); }
  };
  try {
    await db.exec(`
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create type public.store_entity_status as enum ('draft','published','archived');
      create table public.products (
        id uuid primary key, slug text, title text, description text, price_cents integer,
        compare_at_price_cents integer, currency text, club_id uuid, collection_id uuid,
        is_active boolean, status public.store_entity_status, publish_at timestamptz,
        preorder boolean, drop_at timestamptz, sort integer, spin_frames jsonb,
        early_access_until timestamptz, upsell_product_id uuid, video_url text,
        video_poster_url text, video_aspect numeric, video_width integer,
        video_height integer, unlock_level integer, faq jsonb, pillars jsonb,
        primary_media text, product_kind text, catalog_visible boolean, thumb_url text,
        created_at timestamptz, updated_at timestamptz, metadata jsonb,
        archived_at timestamptz, draft_of uuid
      );
      create table public.product_seo_drafts (product_id uuid primary key, faq jsonb);
      create function public.store_public_product_metadata(jsonb, text) returns jsonb
        language sql immutable as $$ select '{}'::jsonb $$;
    `);
    const prior = sql("20260914114939_22f2e8ff-759f-4aab-84d4-1906077d83ad.sql")
      .split("comment on view public.store_public_products")[0];
    await db.exec(prior);
    await db.exec("create view public.catalogue_child_probe as select id from public.store_public_products");
    await db.exec(`grant select on public.store_public_products to anon, authenticated, service_role;
      grant select on public.products to service_role;
      grant select on public.product_seo_drafts to service_role;
      insert into public.products (id,slug,title,price_cents,currency,is_active,status,
        product_kind,catalog_visible,metadata,created_at,updated_at)
      values ('${LIVE}','live','Live',9900,'MYR',true,'published','physical',true,
        '{"importer_provenance":"private"}',now(),now()),
        ('${DRAFT}','draft','Draft',9900,'MYR',false,'draft','physical',false,
        '{"importer_provenance":"private"}',now(),now());
      insert into public.product_seo_drafts values ('${LIVE}', '[{"q":"Q","a":"A"}]');`);
    await db.exec(sql("20260926160000_store_personalization_configuration.sql"));
    assert.equal((await query("select count(*)::int as n from public.catalogue_child_probe")).rows[0].n, 1);

    for (const name of ["anon", "authenticated"]) {
      await role(name, async () => {
        const rows = (await query("select id, customer_input_schema, metadata from public.store_public_products")).rows;
        assert.deepEqual(rows.map((r) => r.id), [LIVE]);
        assert.equal(rows[0].customer_input_schema, null);
        assert.deepEqual(rows[0].metadata, {});
        await assert.rejects(query("select * from public.products"), /permission denied/);
        await assert.rejects(query("select * from public.store_product_input_drafts"), /permission denied/);
        await assert.rejects(query("select public.save_store_product_input_draft($1,'live',null,$2::jsonb,$3)",
          [LIVE, config, STAFF]), /permission denied/);
      });
    }
    const first = await role("service_role", async () =>
      query("select public.save_store_product_input_draft($1,'live',null,$2::jsonb,$3) as revision",
        [LIVE, config, STAFF]));
    const revision = first.rows[0].revision;
    assert.match(revision, /^[0-9a-f-]{36}$/);
    await role("anon", async () => {
      const row = (await query("select customer_input_schema from public.store_public_products where id=$1", [LIVE])).rows[0];
      assert.equal(row.customer_input_schema, null);
    });
    await role("service_role", async () => {
      const draft = (await query("select draft from public.store_product_input_drafts where product_id=$1", [LIVE])).rows[0];
      assert.equal(draft.draft.fields[0].id, "player_number");
      await assert.rejects(query("select public.save_store_product_input_draft($1,'live',null,$2::jsonb,$3)",
        [LIVE, config, STAFF]), /changed/);
      await assert.rejects(query("select public.publish_store_product_input_draft($1,'wrong',$2,$3)",
        [LIVE, revision, STAFF]), /Product changed/);
      const seo = (await query("select faq from public.product_seo_drafts where product_id=$1", [LIVE])).rows[0];
      assert.equal(seo.faq[0].q, "Q");
      const privateRow = (await query("select metadata from public.products where id=$1", [LIVE])).rows[0];
      assert.equal(privateRow.metadata.importer_provenance, "private");
    });
    const second = await role("service_role", async () =>
      query("select public.save_store_product_input_draft($1,'live',$2,$3::jsonb,$4) as revision",
        [LIVE, revision, config, STAFF]));
    const currentRevision = second.rows[0].revision;
    assert.notEqual(currentRevision, revision);
    await role("service_role", async () => {
      await assert.rejects(query("select public.publish_store_product_input_draft($1,'live',$2,$3)",
        [LIVE, revision, STAFF]), /changed/);
    });
    const published = await role("service_role", async () =>
      query("select public.publish_store_product_input_draft($1,'live',$2,$3) as schema",
        [LIVE, currentRevision, STAFF]));
    assert.equal(published.rows[0].schema.fields[0].id, "player_number");
    await role("service_role", async () => {
      await assert.rejects(query("select public.publish_store_product_input_draft($1,'live',$2,$3)",
        [LIVE, currentRevision, STAFF]), /changed/);
    });
    await role("authenticated", async () => {
      const rows = (await query("select id, customer_input_schema from public.store_public_products")).rows;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].customer_input_schema.fields[0].id, "player_number");
    });
    assert.equal((await query("select count(*)::int as n from public.store_product_input_drafts")).rows[0].n, 0);
    assert.equal((await query("select count(*)::int as n from public.product_seo_drafts")).rows[0].n, 1);
    console.log("PASS: public/private projection, draft isolation, CAS, publish and SEO survival");
  } finally {
    await db.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
