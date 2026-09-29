const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || '@electric-sql/pglite');

const ids = {
  actor: '11111111-1111-4111-8111-111111111111',
  stranger: '22222222-2222-4222-8222-222222222222',
  product: '33333333-3333-4333-8333-333333333333',
  variant: '44444444-4444-4444-8444-444444444444',
};
const uuid = (n) => `55555555-5555-4555-8555-${String(n).padStart(12, '0')}`;
const snap = (name, number) => ({ schema_version: 1, config_revision: uuid(99),
  values: { personalization_mode: 'name_number', printed_name: name, player_number: number },
  display: [{ id: 'printed_name', label: 'Printed name', value: name },
    { id: 'player_number', label: 'Number', value: number }], restock_policy: 'blank_only_v1' });
const noPrint = { schema_version: 1, config_revision: uuid(99),
  values: { personalization_mode: 'standard' }, display: [], restock_policy: 'blank_only_v1' };
const readMigration = (name) => readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', name), 'utf8');

async function main() {
  const db = new PGlite();
  const q = (sql, values = []) => db.query(sql, values);
  const scalar = async (sql, values = []) => Object.values((await q(sql, values)).rows[0])[0];
  const as = async (role, run) => {
    await db.exec(`set role ${role}`);
    try { return await run(); } finally { await db.exec('reset role'); }
  };
  const addOrder = async (number, name, playerNumber, status = 'paid', customization = undefined) => {
    const order = uuid(number);
    const item = uuid(number + 1000);
    const custom = customization === undefined ? (name ? snap(name, playerNumber) : null) : customization;
    await q('insert into public.orders(id,status) values ($1,$2)', [order, 'pending']);
    await q(`insert into public.order_items(id,order_id,variant_id,quantity,unit_price_cents,
      product_title,variant_label,package_snapshot,line_key,customer_input_snapshot)
      values ($1,$2,$3,1,9900,'Obsidian','L','{}'::jsonb,$4,$5::jsonb)`,
    [item, order, ids.variant, custom ? `line-${number}` : '', custom ? JSON.stringify(custom) : null]);
    const line = { variant_id: ids.variant, line_key: custom ? `line-${number}` : '', quantity: 1,
      unit_price_cents: 9900,
      product_kind: 'physical', inventory_policy: 'stock', customization: custom };
    await q('update public.orders set commerce_quote=$2::jsonb,status=$3 where id=$1',
      [order, JSON.stringify({ lines: [line] }), status]);
    return { order, item };
  };
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table public.user_roles(user_id uuid, role text);
      create table public.products(id uuid primary key,product_kind text,preorder boolean);
      create table public.product_variants(id uuid primary key,product_id uuid,stock integer);
      create table public.orders(id uuid primary key,status text,stock_restored boolean not null default false,
        commerce_quote jsonb,reservation_expires_at timestamptz);
      create table public.order_items(id uuid primary key,order_id uuid,variant_id uuid,
        quantity integer,unit_price_cents integer,product_title text,variant_label text,
        package_snapshot jsonb,line_key text,customer_input_snapshot jsonb);
      create table public.payments(id uuid primary key,order_id uuid,status text,
        amount_cents integer,provider_ref text,created_at timestamptz default now());
      create table public.refund_requests(id uuid primary key default gen_random_uuid(),
        order_id uuid,status text,amount_cents integer,idempotency_key text unique,
        rail_id text,provider_ref text,reason text,created_at timestamptz default now(),
        updated_at timestamptz default now());
      create function public.create_order_refund_reversal(_order_id uuid)
        returns void language plpgsql as $$ declare v_orig public.orders%rowtype; begin
          SELECT * INTO v_orig FROM public.orders WHERE id = _order_id;
          if v_orig.id is null then raise exception 'REVERSAL_ORDER_MISSING'; end if;
        end $$;
      create table public.store_audit_log(actor uuid,action text,entity text,entity_id uuid,
        before jsonb,after jsonb,created_at timestamptz default now());
      create function public.guard_store_order_line_configuration() returns trigger
        language plpgsql as $$ begin return new; end $$;
      create trigger guard_store_order_line_configuration before insert or update on public.order_items
        for each row execute function public.guard_store_order_line_configuration();
      grant select,update on public.order_items to authenticated;
      grant all on public.order_items,public.orders,public.products,public.product_variants,
        public.user_roles,public.refund_requests,public.payments,public.store_audit_log to service_role;
    `);
    // Install the LIVE 20260906 guard_quoted_order_items verbatim (SQL-01): the
    // train must work with it, not with a fixture that omits it.
    const base = readMigration('20260906110000_commerce_quote_snapshot.sql');
    const guardStart = base.indexOf('CREATE OR REPLACE FUNCTION public.guard_quoted_order_items()');
    const guardEnd = base.indexOf('EXECUTE FUNCTION public.guard_quoted_order_items();', guardStart);
    assert.ok(guardStart > 0 && guardEnd > guardStart, 'base guard_quoted_order_items not found');
    await db.exec(base.slice(guardStart, guardEnd + 'EXECUTE FUNCTION public.guard_quoted_order_items();'.length));
    await q('insert into public.user_roles values ($1,$2)', [ids.actor, 'store_manager']);
    await q("insert into public.products values ($1,'physical',false)", [ids.product]);
    await q('insert into public.product_variants values ($1,$2,10)', [ids.variant, ids.product]);
    const old = await addOrder(1, 'LEGACY', '07');
    await db.exec(readMigration('20260923093000_restock_purchase_snapshot_repair.sql'));
    assert.equal(await scalar('select public.restock_order_items($1)', [old.order]), 1,
      'Baseline must reproduce unauthorized customized restock');
    assert.equal(await scalar('select stock from public.product_variants where id=$1', [ids.variant]), 11);
    const unknown = await addOrder(2, 'UNKNOWN', '08');
    const unknownPlain = await addOrder(20, null, null);
    await db.exec(readMigration('20260926102000_refund_local_settlement.sql'));
    await db.exec(readMigration('20260926162000_store_personalization_manufacturing.sql'));
    assert.equal(await scalar('select manufacturing_tracked from public.order_items where id=$1', [unknown.item]), false);
    assert.equal(await scalar('select public.restock_order_items($1)', [unknown.order]), 0);
    assert.equal(await scalar('select restock_disposition from public.order_items where id=$1', [unknown.item]), 'manufacturing_unknown');
    // SQL-02: a legacy plain physical line on a quoted order restocks as before.
    const stockBeforePlain = await scalar('select stock from public.product_variants where id=$1', [ids.variant]);
    assert.equal(await scalar('select public.restock_order_items($1)', [unknownPlain.order]), 1);
    assert.equal(await scalar('select restock_disposition from public.order_items where id=$1', [unknownPlain.item]), 'restored');
    assert.equal(await scalar('select stock from public.product_variants where id=$1', [ids.variant]), stockBeforePlain + 1);

    const printed = await addOrder(3, 'YUSUF', '07');
    const blank = await addOrder(4, 'ALI', '10');
    const uninspected = await addOrder(5, 'KHALID', '11');
    const ordinary = await addOrder(6, null, null);
    const plainNoInspection = await addOrder(8, null, null);
    const standard = await addOrder(7, 'STANDARD', '12', 'paid', noPrint);
    // An already-frozen line cannot be rewritten to avoid its printed identity.
    // Commercial columns on a quoted order stay frozen by the base guard (SQL-01 keeps this).
    for (const [col, val] of [['quantity', '2'], ['unit_price_cents', '1'], ['variant_id', `'${ids.product}'`],
      ['customer_input_snapshot', `'{}'::jsonb`]]) {
      await assert.rejects(q(`update public.order_items set ${col}=${val} where id=$1`, [printed.item]),
        /COMMERCE_QUOTE_ITEMS_IMMUTABLE/);
    }
    await assert.rejects(q('update public.order_items set quantity=2, restock_disposition=null where id=$1',
      [ordinary.item]), /COMMERCE_QUOTE_ITEMS_IMMUTABLE/);
    await assert.rejects(as('authenticated', () => q('select public.restock_order_items($1)', [printed.order])), /permission denied/);
    await assert.rejects(as('authenticated', () => q('select public.record_store_item_manufacturing($1,$2,$3)',
      [ids.actor, printed.item, 'start_printing'])), /permission denied/);
    await assert.rejects(as('service_role', () => q('update public.order_items set printing_started_at=now() where id=$1',
      [printed.item])), /MANUFACTURING_RPC_REQUIRED/);
    await assert.rejects(as('service_role', () => q('select public.record_store_item_manufacturing($1,$2,$3)',
      [ids.stranger, printed.item, 'start_printing'])), /MANUFACTURING_FORBIDDEN/);
    await assert.rejects(as('service_role', () => q('select public.record_store_item_manufacturing($1,$2,$3,$4,$5,$6)',
      [ids.actor, blank.item, 'inspect_blank', true, false, true])), /BLANK_INSPECTION_ATTESTATION_REQUIRED/);
    const action = async (item, name, flags = [false, false, false]) => as('service_role', async () =>
      scalar('select public.record_store_item_manufacturing($1,$2,$3,$4,$5,$6)',
        [ids.actor, item, name, ...flags]));
    assert.equal((await action(printed.item, 'start_printing')).already, false);
    assert.equal((await action(printed.item, 'start_printing')).already, true);
    await assert.rejects(action(printed.item, 'inspect_blank', [true, true, true]), /PRINTED_ITEM_NOT_RESTOCKABLE/);
    assert.equal((await action(blank.item, 'inspect_blank', [true, true, true])).already, false);
    assert.equal((await action(blank.item, 'inspect_blank', [true, true, true])).already, true);
    await assert.rejects(action(blank.item, 'start_printing'), /ITEM_ALREADY_INSPECTED_FOR_RETURN/);
    await assert.rejects(action(standard.item, 'start_printing'), /MANUFACTURING_PRINT_MODE_UNSUPPORTED/);
    await action(standard.item, 'inspect_blank', [true, true, true]);
    await assert.rejects(action(ordinary.item, 'start_printing'), /MANUFACTURING_PRINT_MODE_UNSUPPORTED/);
    await action(ordinary.item, 'inspect_blank', [true, true, true]);
    await assert.rejects(q('update public.order_items set printing_started_at=null where id=$1', [printed.item]),
      /MANUFACTURING_HISTORY_IMMUTABLE/);
    await assert.rejects(q('delete from public.order_items where id=$1', [printed.item]),
      /COMMERCE_QUOTE_ITEMS_IMMUTABLE|MANUFACTURING_HISTORY_IMMUTABLE/);
    await assert.rejects(as('service_role', () => q('update public.order_items set blank_inspected_at=now() where id=$1',
      [uninspected.item])), /MANUFACTURING_RPC_REQUIRED/);

    const before = await scalar('select stock from public.product_variants where id=$1', [ids.variant]);
    for (const [order, expected] of [[printed.order, 0], [blank.order, 1], [uninspected.order, 0],
      [ordinary.order, 1], [plainNoInspection.order, 1], [standard.order, 1]]) {
      assert.equal(await scalar('select public.restock_order_items($1)', [order]), expected);
      assert.equal(await scalar('select public.restock_order_items($1)', [order]), 0);
    }
    // Plain physical lines restock without a blank inspection (SQL-02).
    assert.equal(await scalar('select stock from public.product_variants where id=$1', [ids.variant]), before + 4);
    assert.equal(await scalar('select restock_disposition from public.order_items where id=$1', [plainNoInspection.item]), 'restored');
    // MONEY-07: the uninspected personalized line restored nothing and did not latch the order.
    assert.equal(await scalar('select stock_restored from public.orders where id=$1', [uninspected.order]), false);
    assert.equal(await scalar('select stock_restored from public.orders where id=$1', [printed.order]), true);
    assert.equal(await scalar('select restock_disposition from public.order_items where id=$1', [printed.item]), 'printing_started');
    assert.equal(await scalar('select restock_disposition from public.order_items where id=$1', [blank.item]), 'restored');
    assert.equal(await scalar('select restock_disposition from public.order_items where id=$1', [uninspected.item]), 'inspection_required');
    assert.equal(await scalar("select count(*)::integer from public.store_audit_log where action like 'manufacturing.%'"), 4);
    await assert.rejects(action(unknown.item, 'start_printing'), /MANUFACTURING_STATE_UNKNOWN/);
    const mixedOrder = uuid(30);
    const mixedItems = [
      { id: uuid(1030), custom: snap('YUSUF', '07'), key: 'mixed-yusuf', quantity: 2 },
      { id: uuid(1031), custom: snap('ALI', '10'), key: 'mixed-ali', quantity: 1 },
      { id: uuid(1032), custom: snap('HADI', '09'), key: 'mixed-hadi', quantity: 1 },
    ];
    await q("insert into public.orders(id,status) values ($1,'pending')", [mixedOrder]);
    for (const entry of mixedItems) {
      await q(`insert into public.order_items(id,order_id,variant_id,quantity,unit_price_cents,
        product_title,variant_label,package_snapshot,line_key,customer_input_snapshot)
        values ($1,$2,$3,$4,9900,'Obsidian','L','{}'::jsonb,$5,$6::jsonb)`,
      [entry.id, mixedOrder, ids.variant, entry.quantity, entry.key, JSON.stringify(entry.custom)]);
    }
    await q("update public.orders set status='paid',commerce_quote=$2::jsonb where id=$1",
      [mixedOrder, JSON.stringify({ lines: mixedItems.map((entry) => ({
        variant_id: ids.variant, line_key: entry.key, quantity: entry.quantity,
        product_kind: 'physical', inventory_policy: 'stock', customization: entry.custom,
        unit_price_cents: 9900,
      })) })]);
    await action(mixedItems[0].id, 'start_printing');
    await action(mixedItems[1].id, 'inspect_blank', [true, true, true]);
    const stockBeforeMixed = await scalar('select stock from public.product_variants where id=$1', [ids.variant]);
    assert.equal(await scalar('select public.restock_order_items($1)', [mixedOrder]), 1);
    assert.equal(await scalar('select stock from public.product_variants where id=$1', [ids.variant]), stockBeforeMixed + 1);
    assert.deepEqual((await q('select restock_disposition from public.order_items where order_id=$1 order by id',
      [mixedOrder])).rows.map((row) => row.restock_disposition),
    ['printing_started', 'restored', 'inspection_required']);
    await assert.rejects(action(mixedItems[1].id, 'start_printing'), /ITEM_ALREADY_INSPECTED_FOR_RETURN|MANUFACTURING_ORDER_NOT_ELIGIBLE/);
    const refundCase = await addOrder(40, 'NOOR', '07');
    await action(refundCase.item, 'start_printing');
    const payment = uuid(2040);
    await q("insert into public.payments values ($1,$2,'succeeded',9900,'sandbox-proof')",
      [payment, refundCase.order]);
    await q(`insert into public.refund_requests(order_id,payment_id,status,amount_cents,
      idempotency_key,rail_id,restock_requested,reason) values
      ($1,$2,'processing',9900,'qa-full-refund','hitpay-online',true,'QA')`,
    [refundCase.order, payment]);
    await q("update public.refund_requests set status='refunded',provider_ref='sandbox-refund' where idempotency_key='qa-full-refund'");
    const beforeRefund = await scalar('select stock from public.product_variants where id=$1', [ids.variant]);
    const settlement = await scalar("select public.settle_order_refund('qa-full-refund')");
    assert.equal(settlement.restored, 0);
    assert.equal(settlement.full, true);
    assert.equal(await scalar('select stock from public.product_variants where id=$1', [ids.variant]), beforeRefund);
    assert.equal(await scalar('select status from public.orders where id=$1', [refundCase.order]), 'refunded');
    assert.equal(await scalar('select status from public.payments where id=$1', [payment]), 'refunded');
    assert.equal((await scalar("select public.settle_order_refund('qa-full-refund')")).already, true);
    console.log('PASS: D4 executable migration, baseline defect, roles, print/inspection, legacy, stock and replay');
  } finally { await db.close(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
