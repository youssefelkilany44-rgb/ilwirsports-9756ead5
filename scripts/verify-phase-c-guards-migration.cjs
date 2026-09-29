// PGlite proof for 20260930100000 (MONEY-01), 20260930101000 (MEM-01) and
// 20260930102000 (MEM-05). Minimal fixtures; the migrations run verbatim.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { PGlite } = require(process.env.ILWIR_PGLITE_MODULE || "@electric-sql/pglite");

const read = (n) => readFileSync(path.join(__dirname, "..", "supabase", "migrations", n), "utf8");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function main() {
  const db = new PGlite();
  const q = (sql, v = []) => db.query(sql, v);
  const one = async (sql, v = []) => Object.values((await q(sql, v)).rows[0])[0];
  const asRole = async (role, claim, run) => {
    await db.exec(`SET ROLE ${role}`);
    await db.exec(`SET request.jwt.claim.role='${claim}'`);
    try { return await run(); } finally { await db.exec("RESET ROLE"); await db.exec("RESET request.jwt.claim.role"); }
  };
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.role', true),'') $$;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
      CREATE TABLE public.orders(id uuid PRIMARY KEY, status text, commerce_quote jsonb,
        user_id uuid, guest_token text, guest_email text, payment_mode text, discount_code_id uuid,
        subtotal_cents int, total_cents int, shipping_cents int, currency text,
        member_tier_snapshot text, member_discount_pct int, member_discount_cents int,
        bundle_discount_cents int, signup_discount_cents int, signup_discount_pct int,
        volume_discount_cents int, reward_percent int, reward_amount_cents int,
        reward_free_shipping boolean, reward_code text, shipping_country text);
      GRANT ALL ON public.orders TO service_role;
      CREATE TYPE public.membership_tier AS ENUM ('free','plus','pro','elite');
      CREATE TYPE public.membership_status AS ENUM ('active','past_due','cancelled','expired');
      CREATE TYPE public.membership_provider AS ENUM ('hitpay','manual');
      CREATE TABLE public.memberships(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid,
        tier public.membership_tier, status public.membership_status, period_start timestamptz,
        period_end timestamptz, provider public.membership_provider, provider_ref text,
        recurring_billing_id text, cancel_at_period_end boolean NOT NULL DEFAULT false,
        updated_at timestamptz, UNIQUE(user_id, tier));
      CREATE TABLE public.membership_billing_events(provider public.membership_provider, event_id text,
        event_type text, provider_ref text, user_id uuid, tier public.membership_tier, payload jsonb,
        provider_time timestamptz, UNIQUE(provider, event_id));
      CREATE TABLE public.membership_provider_subscriptions(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid, tier public.membership_tier, recurring_billing_id text UNIQUE, intent_id uuid,
        status text, created_at timestamptz DEFAULT now(), superseded_at timestamptz,
        superseded_by text, notes text);
      CREATE TABLE public.club_memberships(id uuid PRIMARY KEY, club_id uuid, user_id uuid, plan_id uuid,
        status text, amount_cents int, currency text, payment_ref text, payment_method text,
        payment_url text, started_at timestamptz, expires_at timestamptz);
      GRANT SELECT, UPDATE ON public.club_memberships TO authenticated;
      GRANT ALL ON public.club_memberships TO service_role;
    `);
    // Base guard verbatim from 20260906110000, then the fix.
    const base = read("20260906110000_commerce_quote_snapshot.sql");
    const s = base.indexOf("CREATE OR REPLACE FUNCTION public.guard_commerce_quote()");
    const eTok = "EXECUTE FUNCTION public.guard_commerce_quote();";
    await db.exec(base.slice(s, base.indexOf(eTok, s) + eTok.length));
    await q(`INSERT INTO public.orders(id,status,guest_email,guest_token,total_cents) VALUES ($1,'pending','g@x.test','tok',100)`, [id(1)]);
    await q(`INSERT INTO public.orders(id,status,user_id,total_cents) VALUES ($1,'pending',$2,100)`, [id(2), id(90)]);
    await asRole("service_role", "service_role", async () => {
      await q(`UPDATE public.orders SET commerce_quote='{"q":1}' WHERE id IN ($1,$2)`, [id(1), id(2)]);
      // Negative control: base guard blocks the guest link.
      await assert.rejects(q("UPDATE public.orders SET user_id=$2 WHERE id=$1 AND user_id IS NULL", [id(1), id(91)]), /COMMERCE_QUOTE_IMMUTABLE/);
    });
    await db.exec(read("20260930100000_guest_order_link_guard.sql"));
    await db.exec(read("20260930100000_guest_order_link_guard.sql")); // idempotent
    await asRole("service_role", "service_role", async () => {
      await assert.rejects(q("UPDATE public.orders SET user_id=$2, total_cents=1 WHERE id=$1", [id(1), id(91)]), /COMMERCE_QUOTE_IMMUTABLE/);
      await assert.rejects(q("UPDATE public.orders SET user_id=$2 WHERE id=$1", [id(2), id(91)]), /COMMERCE_QUOTE_IMMUTABLE/);
      await q("UPDATE public.orders SET user_id=$2 WHERE id=$1 AND user_id IS NULL", [id(1), id(91)]);
      assert.equal(await one("SELECT user_id FROM public.orders WHERE id=$1", [id(1)]), id(91));
      await assert.rejects(q("UPDATE public.orders SET user_id=NULL WHERE id=$1", [id(1)]), /COMMERCE_QUOTE_IMMUTABLE/);
    });
    await assert.rejects(asRole("authenticated", "authenticated", () =>
      q("UPDATE public.orders SET user_id=$2 WHERE id=$1", [id(2), id(92)])), /COMMERCE_ORDER_SERVER_ONLY|permission denied/);

    // MEM-01
    await db.exec(read("20260930101000_membership_resubscribe_binding.sql"));
    await db.exec(read("20260930101000_membership_resubscribe_binding.sql"));
    const u = id(50);
    const apply = (ev, rid) => one(`SELECT public.apply_membership_event($1,'completed',$2,'pro','monthly','active','hitpay',$3,'{}'::jsonb,NULL,$3)`, [ev, u, rid]);
    assert.equal((await apply("e1", "RB1")).ok, true);
    await q("INSERT INTO public.membership_provider_subscriptions(user_id,tier,recurring_billing_id,status) VALUES ($1,'pro','RB1','active')", [u]);
    // While active, a foreign id is still superseded (Issue #5 guard kept).
    assert.equal((await apply("e2", "RBX")).skipped, "superseded");
    // Cancel path: status cancelled, id still bound (old callers read it for provider cancel).
    await q("UPDATE public.memberships SET status='cancelled', cancel_at_period_end=true WHERE user_id=$1", [u]);
    assert.equal(await one("SELECT recurring_billing_id FROM public.memberships WHERE user_id=$1", [u]), "RB1");
    const retired = await one("SELECT public.retire_membership_provider_subscription($1,'RB1','switch')", [u]);
    assert.equal(retired.changed, true);
    assert.equal(await one("SELECT recurring_billing_id FROM public.memberships WHERE user_id=$1", [u]), null);
    assert.equal((await one("SELECT public.retire_membership_provider_subscription($1,'RB1','again')", [u])).duplicate, true);
    const r2 = await apply("e3", "RB2");
    assert.equal(r2.skipped, undefined);
    let m = (await q("SELECT status, recurring_billing_id FROM public.memberships WHERE user_id=$1", [u])).rows[0];
    assert.deepEqual([m.status, m.recurring_billing_id], ["active", "RB2"]);
    // Expired row with a stale bound id (admin revoke/reset, no retire) re-binds too.
    await q("UPDATE public.memberships SET status='expired', recurring_billing_id='RB2' WHERE user_id=$1", [u]);
    assert.equal((await apply("e4", "RB3")).ok, true);
    m = (await q("SELECT status, recurring_billing_id FROM public.memberships WHERE user_id=$1", [u])).rows[0];
    assert.deepEqual([m.status, m.recurring_billing_id], ["active", "RB3"]);
    for (const fn of ["apply_membership_event(text,text,uuid,public.membership_tier,text,public.membership_status,public.membership_provider,text,jsonb,timestamptz,text)",
      "retire_membership_provider_subscription(uuid,text,text)"]) {
      assert.equal(await one(`SELECT has_function_privilege('authenticated','public.${fn}','EXECUTE')`), false);
      assert.equal(await one(`SELECT has_function_privilege('service_role','public.${fn}','EXECUTE')`), true);
    }

    // MEM-05
    await db.exec(read("20260930102000_club_membership_self_update_guard.sql"));
    await db.exec(read("20260930102000_club_membership_self_update_guard.sql"));
    await q(`INSERT INTO public.club_memberships(id,club_id,user_id,plan_id,status,amount_cents,currency,payment_ref,payment_method)
      VALUES ($1,$2,$3,$4,'pending_payment',100,'MYR','P1','hitpay')`, [id(60), id(61), id(62), id(63)]);
    for (const [col, val] of [["club_id", id(70)], ["plan_id", id(71)], ["user_id", id(72)], ["amount_cents", "1"],
      ["currency", "SGD"], ["payment_ref", "P2"], ["payment_method", "duitnow_receipt"]]) {
      await assert.rejects(asRole("authenticated", "authenticated", () =>
        q(`UPDATE public.club_memberships SET ${col}=$2 WHERE id=$1`, [id(60), val])), /CLUB_MEMBERSHIP_BINDING_IMMUTABLE/);
    }
    await asRole("authenticated", "authenticated", () =>
      q("UPDATE public.club_memberships SET status='cancelled' WHERE id=$1", [id(60)]));
    assert.equal(await one("SELECT status FROM public.club_memberships WHERE id=$1", [id(60)]), "cancelled");
    await asRole("service_role", "service_role", () =>
      q("UPDATE public.club_memberships SET payment_ref='P9', payment_url='u' WHERE id=$1", [id(60)]));
    assert.equal(await one("SELECT payment_ref FROM public.club_memberships WHERE id=$1", [id(60)]), "P9");
    process.stdout.write("PASS phase-c guards: guest order link, membership re-subscribe binding, club membership self-update\n");
  } finally {
    await db.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
