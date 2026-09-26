const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { PGlite } = require('@electric-sql/pglite');

(async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema extensions;
      create function extensions.digest(text,text) returns bytea language sql immutable as
        'select sha256(convert_to($1,''UTF8''))';
      create table user_roles(user_id uuid,role text);
      create table preview_carts(id uuid primary key default gen_random_uuid(),user_id uuid not null);
      create table preview_cart_items(id uuid primary key default gen_random_uuid(),cart_id uuid references preview_carts(id),variant_id uuid,quantity integer);
      create table preview_orders(id uuid primary key default gen_random_uuid(),user_id uuid,status text,
        subtotal_cents integer,shipping_cents integer,discount_cents integer,total_cents integer,currency text,
        payment_method text,shipping_name text,shipping_phone text,shipping_address text,shipping_city text,
        shipping_postcode text,shipping_country text,notes text);
      create table preview_order_items(id uuid primary key default gen_random_uuid(),order_id uuid references preview_orders(id),
        variant_id uuid,product_title text not null,variant_label text,unit_price_cents integer,quantity integer);
      grant all on all tables in schema public to authenticated,service_role;
    `);
    const migration = fs.readFileSync(path.join(__dirname, '../supabase/migrations/20260926161500_store_personalized_preview_lines.sql'), 'utf8');
    await db.exec(migration);
    await db.exec(migration);
    const actor = '11111111-1111-4111-8111-111111111111';
    const other = '22222222-2222-4222-8222-222222222222';
    const variant = '33333333-3333-4333-8333-333333333333';
    const revision = '44444444-4444-4444-8444-444444444444';
    await db.query('insert into user_roles values ($1,$2),($3,$2)', [actor,'admin',other]);
    const call = async (sql, args) => (await db.query(sql, args)).rows[0];
    await assert.rejects(()=>call('select ensure_store_preview_cart($1)',[variant]),/PREVIEW_FORBIDDEN/);
    await db.exec('set role service_role');
    const cart = (await call('select ensure_store_preview_cart($1) as id', [actor])).id;
    await db.exec('reset role');
    assert.equal((await call('select ensure_store_preview_cart($1) as id',[actor])).id,cart);
    const line = (name,number) => {
      const values = { personalization_mode:'name_number',player_number:number,printed_name:name };
      const key = createHash('sha256').update(`${variant}\n${revision}\n` + Object.entries(values).map(([k,v])=>`${k}=${v}`).join('\n')).digest('hex');
      return { key, snapshot:{ schema_version:1,config_revision:revision,values,
        display:[{id:'player_number',label:'Number',value:number}],restock_policy:'blank_only_v1' } };
    };
    const a=line('YUSUF','07'), b=line('ALI','10');
    const add = (who, details) => call('select add_store_preview_line($1,$2,$3,1,$4,$5) as id',
      [who,cart,variant,details.key,JSON.stringify(details.snapshot)]);
    await add(actor,a); await add(actor,b); await add(actor,a);
    const rows=(await db.query('select * from preview_cart_items order by id')).rows;
    assert.equal(rows.length,2); assert.equal(rows.reduce((n,r)=>n+r.quantity,0),3);
    assert.equal(rows.find(r=>r.line_key===a.key).customer_input_snapshot.values.player_number,'07');
    await assert.rejects(()=>add(other,a),/PREVIEW_CART_NOT_FOUND/);
    await assert.rejects(()=>add(actor,{...a,key:'0'.repeat(64)}),/PREVIEW_INVALID_LINE/);
    await assert.rejects(()=>call('select mutate_store_preview_cart($1,$2,$3,2)',[other,cart,rows[0].id]),/PREVIEW_CART_NOT_FOUND/);
    for (const role of ['anon','authenticated']) {
      await db.exec(`set role ${role}`);
      await assert.rejects(()=>db.query('select ensure_store_preview_cart($1)',[actor]),/permission denied/);
      await assert.rejects(()=>add(actor,a),/permission denied/);
      await assert.rejects(()=>db.query('update preview_cart_items set quantity=20'),/permission denied/);
      await assert.rejects(()=>db.query('truncate preview_order_items'),/permission denied/);
      await assert.rejects(()=>db.query('select mutate_store_preview_cart($1,$2,null,null)',[actor,cart]),/permission denied/);
      await assert.rejects(()=>db.query("select checkout_store_preview_cart($1,$2,'[]','{}','[]','{}')",[actor,cart]),/permission denied/);
      await db.exec('reset role');
    }
    const quote={quote_hash:'a'.repeat(64),lines:rows.map(r=>({variant_id:variant,quantity:r.quantity})),
      base_subtotal_cents:23700,merchandise_total_cents:23700,payable_shipping_cents:1700,grand_total_cents:25400,currency:'MYR'};
    const items=rows.map(r=>({variant_id:variant,quantity:r.quantity,product_title:'Obsidian',variant_label:'L',
      unit_price_cents:7900,line_key:r.line_key,customer_input_snapshot:r.customer_input_snapshot}));
    const expectedRows=rows.map(({cart_id,...row})=>row);
    const checkout=(expected, lines=items)=>call('select checkout_store_preview_cart($1,$2,$3,$4,$5,$6) as id',
      [actor,cart,JSON.stringify(expected),JSON.stringify(quote),JSON.stringify(lines),JSON.stringify({shipping_name:'QA',payment_method:'manual'})]);
    await assert.rejects(()=>checkout(expectedRows.map((r,i)=>i===0?{...r,quantity:9}:r)),/PREVIEW_CART_CHANGED/);
    await assert.rejects(()=>checkout(expectedRows,items.map((it,i)=>i===0?{...it,product_title:null}:it)),/null value/);
    assert.equal((await db.query('select * from preview_orders')).rows.length,0);
    assert.equal((await db.query('select * from preview_cart_items')).rows.length,2);
    const order=await checkout(expectedRows);
    assert.ok(order.id);
    const frozen=(await db.query('select commerce_quote,total_cents from preview_orders where id=$1',[order.id])).rows[0];
    assert.deepEqual(frozen.commerce_quote,quote);
    assert.equal(frozen.total_cents,25400);
    assert.equal((await db.query('select * from preview_cart_items')).rows.length,0);
    assert.equal((await db.query('select * from preview_order_items')).rows.length,2);
    assert.equal((await db.query('select customer_input_snapshot from preview_order_items where line_key=$1',[a.key])).rows[0].customer_input_snapshot.values.player_number,'07');
    await assert.rejects(()=>checkout(expectedRows),/PREVIEW_CART_CHANGED/);
    console.log('PASS: preview staff/owner boundary, distinct prints, atomic add, cart CAS, rollback, frozen receipt and replay refusal');
  } finally { await db.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
