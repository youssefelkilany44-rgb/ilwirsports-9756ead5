// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";

const ROOT = resolve(process.cwd());
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("R141: Membership Sandbox Checkout Recovery, Paid-At Backfill & Motivation Polish", () => {
  it("membership-billing.functions uses Cloudflare-safe redirect: manual (never redirect: error), normalizes currency/cycle case-insensitively, and marks sandbox 4xx failures absent", () => {
    const src = read("src/lib/membership-billing.functions.ts");
    expect(src).not.toContain('redirect:"error"');
    expect(src).not.toContain('redirect: "error"');
    expect(src).toContain('redirect:"manual"');
    expect(src).toContain("res.status>=300&&res.status<400");
    expect(src).toContain("rawCurrency!==expected.currency.toUpperCase()");
    expect(src).toContain("rawCycle!==expected.cycle.toLowerCase()");
    expect(src).toContain('mode === "sandbox" && err instanceof ProviderHttpError && err.status >= 400 && err.status < 500');
    expect(src).toContain("provider_outcome_proven_absent: true");
  });

  it("membership.tsx dismisses pre-intent failures cleanly, avoids duplicate charge copy, and scrolls error banner into view", () => {
    const clientSrc = read("src/lib/membership-checkout-client.ts");
    const routeSrc = read("src/routes/membership.tsx");
    expect(clientSrc).toContain("export function dismissMembershipAttempt");
    expect(routeSrc).toContain("dismissMembershipAttempt(window.sessionStorage, checkoutError)");
    expect(routeSrc).toContain('/not been charged/i.test(t("membership.checkoutUnavailable"))');
    expect(routeSrc).toContain('el.scrollIntoView({ behavior: "smooth", block: "center" })');
  });

  it("personal-motivation enforces <= 2/day reroll cap and PersonalMotivation hides reroll on compact /store ribbon", () => {
    const fnSrc = read("src/lib/personal-motivation.functions.ts");
    const uiSrc = read("src/components/PersonalMotivation.tsx");
    expect(fnSrc).toContain("reroll: z.boolean().optional()");
    expect(fnSrc).toContain("usedRerolls >= 2");
    expect(fnSrc).toContain("rerollCapped: isReroll && usedRerolls >= 2");
    expect(uiSrc).toContain('const isCompactStore = surface === "store"');
    expect(uiSrc).toContain("{!isCompactStore && (");
    expect(uiSrc).toContain('background: "var(--surface-card-emerald)"');
  });

  it("admin-order-paid notification copy covers both DuitNow and WhatsApp", () => {
    const src = read("src/lib/admin-order-paid.server.ts");
    expect(src).toContain("A manual payment (DuitNow / WhatsApp) was approved.");
  });

  it("SQL migration 20261129231500 unblocks sandbox historical/stale intents, keeps Live strict, and backfills orders.paid_at", async () => {
    const db = new PGlite();
    await db.exec(`
      DO $$ BEGIN
        CREATE ROLE anon NOLOGIN;
        CREATE ROLE authenticated NOLOGIN;
        CREATE ROLE service_role NOLOGIN;
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
      CREATE SCHEMA IF NOT EXISTS auth;
      CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'service_role'::text $$;
      CREATE TYPE public.membership_tier AS ENUM ('free', 'plus', 'pro', 'elite');
      CREATE OR REPLACE FUNCTION public._membership_sandbox_actor_allowed_v1(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
      CREATE TABLE public.membership_tiers (
        tier public.membership_tier PRIMARY KEY,
        price_monthly_cents integer NOT NULL,
        price_yearly_cents integer NOT NULL,
        currency text NOT NULL,
        active boolean NOT NULL DEFAULT true
      );
      INSERT INTO public.membership_tiers VALUES ('pro', 2900, 29000, 'MYR', true);
      CREATE TABLE public.membership_cancel_operations_v2 (id uuid PRIMARY KEY, user_id uuid, state text);
      CREATE TABLE public.membership_provider_subscriptions (
        id uuid PRIMARY KEY, intent_id uuid, user_id uuid, tier public.membership_tier, recurring_billing_id text, status text
      );
      CREATE TABLE public.memberships (
        id uuid PRIMARY KEY, user_id uuid, tier public.membership_tier, provider text, recurring_billing_id text, status text, payment_mode text
      );
      CREATE TABLE public.membership_billing_intents (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid, tier public.membership_tier, cycle text, provider text,
        amount_cents integer, currency text, status text, payment_mode text,
        provider_creation_state text, provider_creation_token text,
        provider_creation_started_at timestamptz,
        recurring_billing_id text, provider_ref text, checkout_url text,
        provider_outcome_proven_absent boolean DEFAULT false,
        created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
      );
      CREATE TABLE public.orders (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        status text, paid_at timestamptz, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now()
      );

      -- Seed historical sandbox membership + stale in_progress intent + paid order missing paid_at
      INSERT INTO public.memberships VALUES (
        gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'plus', 'hitpay', 'a207fd30-5651-400e-803c-44843b47ba1d', 'active', 'sandbox'
      );
      INSERT INTO public.membership_billing_intents(user_id, tier, cycle, provider, amount_cents, currency, status, payment_mode, provider_creation_state, provider_creation_token, provider_creation_started_at, created_at)
      VALUES ('11111111-1111-1111-1111-111111111111', 'pro', 'monthly', 'hitpay', 2900, 'MYR', 'pending', 'sandbox', 'in_progress', 'old-tok', now() - interval '20 minutes', now() - interval '20 minutes');
      INSERT INTO public.orders(status, paid_at) VALUES ('paid', NULL);
    `);

    const sql = read("supabase/migrations/20261129231500_spec038_r141_membership_checkout_recovery_and_paid_at_v1.sql");
    await db.exec(sql);

    // 1. orders.paid_at backfilled
    const paidOrders = await db.query<{ paid_at: string | null }>(`SELECT paid_at FROM public.orders WHERE status = 'paid'`);
    expect(paidOrders.rows[0]?.paid_at).not.toBeNull();

    // 2. Sandbox checkout succeeds with fresh create_provider slot despite historical sandbox row & stale intent
    const sandboxClaim = await db.query<{ res: any }>(
      `SELECT public.claim_membership_checkout_slot_v2('11111111-1111-1111-1111-111111111111', 'pro', 'monthly', 2900, 'MYR', 'sandbox') AS res`,
    );
    expect(sandboxClaim.rows[0]?.res?.ok).toBe(true);
    expect(sandboxClaim.rows[0]?.res?.state).toBe("create_provider");

    // 3. Live checkout STILL enforces strict historical_subscription_reconciliation
    const liveClaim = await db.query<{ res: any }>(
      `SELECT public.claim_membership_checkout_slot_v2('11111111-1111-1111-1111-111111111111', 'pro', 'monthly', 2900, 'MYR', 'live') AS res`,
    );
    expect(liveClaim.rows[0]?.res?.ok).toBe(false);
    expect(liveClaim.rows[0]?.res?.reason).toBe("historical_subscription_reconciliation");

    await db.close();
  });
});
