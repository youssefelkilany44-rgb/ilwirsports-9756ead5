// 021 T051 / FR-032 — a repeated same-tier membership request is non-destructive.
//
// The claim RPC decides it. This suite runs the SHIPPED claim_membership_checkout_slot body, extracted verbatim from
// supabase/migrations/20261005120000_prelaunch_hardening.sql (its latest definition), in PGlite. The tables around it are
// minimal stubs that hold only the columns the function reads or writes. Every case compares a full before/after snapshot,
// so "non-destructive" means no row changed at all, not just no error.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const MIGRATION = readFileSync(join(__dirname, "../../supabase/migrations/20261005120000_prelaunch_hardening.sql"), "utf8");
const FN_START = "CREATE OR REPLACE FUNCTION public.claim_membership_checkout_slot(";
const FN_END = "$function$;";
const start = MIGRATION.indexOf(FN_START);
if (start < 0) throw new Error("claim_membership_checkout_slot definition not found in the shipped migration");
const CLAIM_FN = MIGRATION.slice(start, MIGRATION.indexOf(FN_END, start) + FN_END.length);

const USER = "11111111-1111-4111-8111-111111111111";
const INTENT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create type public.membership_tier as enum ('free', 'plus', 'pro', 'elite');
    create table public.memberships (
      user_id uuid not null,
      tier public.membership_tier not null,
      status text not null default 'active',
      period_end timestamptz,
      recurring_billing_id text,
      cancel_at_period_end boolean default false,
      primary key (user_id, tier)
    );
    create table public.membership_billing_intents (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null,
      tier public.membership_tier not null,
      cycle text not null,
      provider text not null default 'hitpay',
      amount_cents integer,
      currency text,
      status text not null default 'pending',
      provider_creation_state text,
      provider_creation_token text,
      provider_creation_started_at timestamptz,
      provider_outcome_proven_absent boolean default false,
      checkout_url text,
      created_at timestamptz not null default now()
    );
    create table public.membership_provider_subscriptions (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null,
      tier public.membership_tier not null,
      status text not null default 'active',
      recurring_billing_id text not null,
      intent_id uuid,
      created_at timestamptz not null default now()
    );
  `);
  await db.exec(CLAIM_FN);
});

afterAll(async () => {
  await db?.close();
});

beforeEach(async () => {
  await db.exec("truncate public.memberships, public.membership_billing_intents, public.membership_provider_subscriptions");
});

async function claim(tier: "plus" | "pro" | "elite", cycle = "monthly") {
  const r = await db.query<{ r: Record<string, unknown> }>(
    "select public.claim_membership_checkout_slot($1::uuid, $2::public.membership_tier, $3::text, $4::integer, $5::text, NULL::text) as r",
    [USER, tier, cycle, 2900, "MYR"],
  );
  return r.rows[0]!.r;
}

/** Every row of the three tables the claim can touch, as one comparable value. */
async function snapshot() {
  const pick = async (table: string) =>
    (await db.query<{ s: unknown }>(`select coalesce(jsonb_agg(t order by t::text), '[]'::jsonb) as s from public.${table} t`)).rows[0]!.s;
  return {
    memberships: await pick("memberships"),
    intents: await pick("membership_billing_intents"),
    subs: await pick("membership_provider_subscriptions"),
  };
}

const FUTURE = "now() + interval '30 days'";

describe("021 T051 · a repeated same-tier request changes nothing", () => {
  it("a same-tier checkout already ready (unpaid) is handed back as ready, with no switch and no write", async () => {
    await db.exec(`
      insert into public.membership_billing_intents (id, user_id, tier, cycle, status, provider_creation_state, checkout_url)
      values ('${INTENT}', '${USER}', 'pro', 'monthly', 'pending', 'ready', 'https://hit-pay.com/checkout/rb_pro');
      insert into public.membership_provider_subscriptions (user_id, tier, status, recurring_billing_id, intent_id)
      values ('${USER}', 'pro', 'active', 'rb_pro', '${INTENT}');
    `);
    const before = await snapshot();

    const r = await claim("pro");

    expect(r).toMatchObject({ ok: true, state: "ready", intent_id: INTENT, checkout_url: "https://hit-pay.com/checkout/rb_pro" });
    expect(await snapshot()).toEqual(before);
  });

  it("a same-tier membership that is paid and renewing is refused as already_subscribed, with no switch and no write", async () => {
    await db.exec(`
      insert into public.memberships (user_id, tier, status, period_end, recurring_billing_id, cancel_at_period_end)
      values ('${USER}', 'pro', 'active', ${FUTURE}, 'rb_pro_paid', false);
      insert into public.membership_provider_subscriptions (user_id, tier, status, recurring_billing_id)
      values ('${USER}', 'pro', 'active', 'rb_pro_paid');
    `);
    const before = await snapshot();

    const r = await claim("pro");

    expect(r).toMatchObject({ ok: false, reason: "already_subscribed", tier: "pro" });
    expect(await snapshot()).toEqual(before);
  });

  it("a same-tier attempt still in progress returns in_progress for the same intent and creates no second intent", async () => {
    await db.exec(`
      insert into public.membership_billing_intents (id, user_id, tier, cycle, status, provider_creation_state, provider_creation_token, provider_creation_started_at)
      values ('${INTENT}', '${USER}', 'pro', 'monthly', 'pending', 'in_progress', 'tok_live', now());
    `);
    const before = await snapshot();

    const r = await claim("pro");

    expect(r).toMatchObject({ ok: true, state: "in_progress", intent_id: INTENT });
    expect(await snapshot()).toEqual(before);
  });

  it("NEGATIVE CONTROL: an active subscription on a DIFFERENT tier is reported as switch_required and is not retired by the claim", async () => {
    await db.exec(`
      insert into public.membership_provider_subscriptions (user_id, tier, status, recurring_billing_id)
      values ('${USER}', 'plus', 'active', 'rb_plus');
    `);
    const before = await snapshot();

    const r = await claim("pro");

    expect(r).toMatchObject({ ok: false, reason: "switch_required", sibling_tier: "plus", sibling_recurring_id: "rb_plus" });
    expect(await snapshot()).toEqual(before);
  });
});
