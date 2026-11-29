// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { isMembershipSandboxActorAllowed } from "@/lib/membership-sandbox-actor";
import { parsePaymentAuthority, authorityAllows } from "@/lib/store/payment-authority";

const migrationSql = readFileSync(
  "supabase/migrations/20261129190000_spec038_all_domain_payment_parity_v1.sql",
  "utf8",
);

const REV = "a".repeat(32);

function controlPayload(mode: "sandbox" | "live", domainOverrides: Record<string, { hitpay: boolean; whatsapp: boolean; duitnow: boolean }> = {}) {
  const allOn = { hitpay: true, whatsapp: true, duitnow: true };
  const hitpayOnly = { hitpay: true, whatsapp: false, duitnow: false };
  return {
    control_plane_version: "vault-control-v1",
    authority_version: "payment-authority-v2",
    revision: REV,
    mode,
    enabled: { hitpay: true, whatsapp: true, duitnow: true },
    configured: { hitpay: true, whatsapp: true, duitnow: true },
    ready: { hitpay: true, whatsapp: true, duitnow: true },
    hitpay_evidence: { source: "vault", mode, revision: REV },
    domain_rules: {
      store: allOn,
      memberships: hitpayOnly,
      boosts: hitpayOnly,
      flex_league: allOn,
      team_league: allOn,
      ...domainOverrides,
    },
  };
}

describe("R137 all-domain payment parity & actor-scoped sandbox membership guard", () => {
  it("computes identical accepting_domains in Sandbox and Live and gates memberships on R136 V2 RPCs", async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
        CREATE TYPE public.membership_tier AS ENUM ('free','plus','pro','elite');
        CREATE TABLE public.store_manual_mode_parity_v1 (id integer PRIMARY KEY, enabled boolean NOT NULL);
        INSERT INTO public.store_manual_mode_parity_v1 VALUES (1, true);
        CREATE TABLE public.store_sandbox_release_v1 (id integer PRIMARY KEY, enabled boolean NOT NULL);
        INSERT INTO public.store_sandbox_release_v1 VALUES (1, true);
        CREATE TABLE public.test_control (payload jsonb);
        INSERT INTO public.test_control VALUES ('${JSON.stringify(controlPayload("sandbox"))}'::jsonb);
        CREATE FUNCTION public.admin_payment_configuration_authority_v2() RETURNS jsonb LANGUAGE sql STABLE AS $$
          SELECT payload FROM public.test_control LIMIT 1
        $$;
      `);
      await db.exec(migrationSql);

      // Before R136 V2 RPCs exist, memberships must fail closed while other 4 domains open.
      const beforeR136 = (await db.query<{ v: unknown }>("SELECT public.admin_payment_readiness_v2() AS v")).rows[0].v;
      const parsedBefore = parsePaymentAuthority(beforeR136);
      expect(parsedBefore.acceptingDomains).toEqual(["store", "boosts", "flex_league", "team_league"]);
      expect(authorityAllows(parsedBefore, "memberships", "hitpay")).toBe(false);
      expect(authorityAllows(parsedBefore, "store", "hitpay")).toBe(true);

      // Install R136 V2 RPC signatures.
      await db.exec(`
        CREATE FUNCTION public.claim_membership_checkout_slot_v2(uuid, public.membership_tier, text, integer, text, text) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
        CREATE FUNCTION public.apply_membership_charge_v2(text, text, uuid, text, integer, text, timestamptz, text) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
        CREATE FUNCTION public.membership_paid_return_v2(uuid, uuid) RETURNS jsonb LANGUAGE sql AS $$ SELECT '{}'::jsonb $$;
      `);

      // Sandbox parity: all 5 domains open.
      const sandboxRes = (await db.query<{ v: unknown }>("SELECT public.admin_payment_readiness_v2() AS v")).rows[0].v;
      const parsedSandbox = parsePaymentAuthority(sandboxRes);
      expect(parsedSandbox.mode).toBe("sandbox");
      expect(parsedSandbox.acceptingDomains).toEqual(["store", "memberships", "boosts", "flex_league", "team_league"]);
      expect(authorityAllows(parsedSandbox, "memberships", "hitpay")).toBe(true);
      expect(authorityAllows(parsedSandbox, "memberships", "duitnow")).toBe(false);

      // Live parity: identical accepting_domains when switched to live.
      await db.query("UPDATE public.test_control SET payload = $1::jsonb", [JSON.stringify(controlPayload("live"))]);
      const liveRes = (await db.query<{ v: unknown }>("SELECT public.admin_payment_readiness_v2() AS v")).rows[0].v;
      const parsedLive = parsePaymentAuthority(liveRes);
      expect(parsedLive.mode).toBe("live");
      expect(parsedLive.acceptingDomains).toEqual(parsedSandbox.acceptingDomains);
      expect(authorityAllows(parsedLive, "memberships", "hitpay")).toBe(true);

      // Disabling flex_league removes only flex_league.
      await db.query("UPDATE public.test_control SET payload = $1::jsonb", [
        JSON.stringify(controlPayload("live", { flex_league: { hitpay: false, whatsapp: false, duitnow: false } })),
      ]);
      const partialRes = (await db.query<{ v: unknown }>("SELECT public.admin_payment_readiness_v2() AS v")).rows[0].v;
      const parsedPartial = parsePaymentAuthority(partialRes);
      expect(parsedPartial.acceptingDomains).toEqual(["store", "memberships", "boosts", "team_league"]);

      // Verify service_role-only EXECUTE ACL.
      for (const role of ["anon", "authenticated"]) {
        const priv = (await db.query<{ ok: boolean }>(`SELECT has_function_privilege('${role}', 'public.admin_payment_readiness_v2()', 'EXECUTE') AS ok`)).rows[0].ok;
        expect(priv).toBe(false);
      }
      const svcPriv = (await db.query<{ ok: boolean }>("SELECT has_function_privilege('service_role', 'public.admin_payment_readiness_v2()', 'EXECUTE') AS ok")).rows[0].ok;
      expect(svcPriv).toBe(true);
    } finally {
      await db.close();
    }
  });

  it("enforces actor-scoped Sandbox allowlist when configured and allows all in Live", () => {
    const actorA = "11111111-1111-4111-8111-111111111111";
    const actorB = "22222222-2222-4222-8222-222222222222";
    expect(isMembershipSandboxActorAllowed(actorA, "live", actorB)).toBe(true);
    expect(isMembershipSandboxActorAllowed(actorA, "sandbox", "")).toBe(true);
    expect(isMembershipSandboxActorAllowed(actorA, "sandbox", "*")).toBe(true);
    expect(isMembershipSandboxActorAllowed(actorA, "sandbox", `${actorA}, ${actorB}`)).toBe(true);
    expect(isMembershipSandboxActorAllowed(actorA, "sandbox", actorB)).toBe(false);
    expect(isMembershipSandboxActorAllowed(actorA, "sandbox", "not-a-uuid")).toBe(false);
    expect(isMembershipSandboxActorAllowed("bad-id", "live", "")).toBe(false);
  });
});
