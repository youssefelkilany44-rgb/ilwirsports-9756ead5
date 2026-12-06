/**
 * Pre-launch hardening 2026-10-05 — pins every Phase D fix so a later merge
 * (or a Lovable bot commit) cannot silently undo it.
 *
 * F-010 ACL revoke · F-009/F-009b Flex confirm · F-011 notification index +
 * logger column · F-008 same-tier re-click · F-014 anti-grind · F-012 anon
 * power-up PDP · owner: 3 trust icons above Buy · email 409 run_failed retry.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({ locale: "en", t: (k: string) => `T(${k})` }),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));
vi.mock("@/lib/email-templates/send-email", () => ({ sendTemplateEmail: vi.fn() }));
vi.mock("@/lib/email-templates/registry", () => ({ TEMPLATES: {} }));

import { buyTrustItems, BuyTrustStrip } from "@/components/store/BuyTrustStrip";
import { isRunFailedConflict } from "@/lib/email/send.server";

const root = resolve(__dirname, "../..");
const read = (p: string) => readFileSync(resolve(root, p), "utf8");
const MIG = read("supabase/migrations/20261005120000_prelaunch_hardening.sql");
const PDP = read("src/components/store/ProductDetail.tsx");
const NOTIFY = read("src/lib/notify.server.ts");
const FCM = read("src/lib/fcm.ts");
const QUOTE_HOOK = read("src/hooks/useCommerceQuote.ts");
const I18N = read("src/lib/i18n.tsx");

describe("F-010 live ACL revoke migration", () => {
  for (const fn of [
    "get_cron_secret", "award_golden_session_tier_bonus", "post_order_support_message",
    "create_order_refund_reversal", "record_honours", "flex_apply_confirmed_result",
    "refresh_leaderboards", "claim_membership_checkout_slot",
  ]) {
    it(`revokes client EXECUTE on ${fn}`, () => {
      expect(MIG).toContain(`'${fn}'`);
    });
  }
  it("revokes from PUBLIC, anon and authenticated and keeps service_role", () => {
    expect(MIG).toContain("REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated");
    expect(MIG).toContain("GRANT EXECUTE ON FUNCTION %s TO service_role");
    expect(MIG).toContain("ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public");
  });
});

describe("F-009 / F-009b Flex confirm", () => {
  it("rating guard lets the rating system through only with the tx-local flag", () => {
    expect(MIG).toContain("current_setting('ilwir.flex_rating_apply', true)");
    expect(MIG).toContain("RAISE EXCEPTION 'Only organizers or the rating system can change player ratings'");
  });
  it("confirm triggers raise and clear the flag around the apply", () => {
    expect(MIG).toContain("PERFORM set_config('ilwir.flex_rating_apply', 'on', true);");
    expect(MIG).toContain("PERFORM set_config('ilwir.flex_rating_apply', '', true);");
  });
  it("honours game totals come from a real FROM jsonb_array_elements (no stray `s`)", () => {
    expect(MIG).toContain("INTO v_winner_games, v_loser_games");
    expect(MIG).toContain("FROM jsonb_array_elements(COALESCE(r.sets, '[]'::jsonb)) s;");
  });
});

describe("F-011 notifications", () => {
  it("unique index is non-partial so PostgREST onConflict resolves", () => {
    expect(MIG).toMatch(/CREATE UNIQUE INDEX IF NOT EXISTS notification_history_user_dedupe_full_uidx\s+ON public\.notification_history \(user_id, dedupe_key\);/);
    expect(MIG).toContain("DROP INDEX IF EXISTS public.notification_history_user_dedupe_uidx;");
    expect(NOTIFY).toContain('onConflict: "user_id,dedupe_key"');
  });
  it("failure logger writes client_errors.context (metadata does not exist)", () => {
    expect(NOTIFY).toContain("context: (ctx ?? {}) as never");
    expect(NOTIFY).not.toMatch(/\bmetadata: \(ctx \?\? \{\}\)/);
  });
  it("FCM token failure logger writes route (url does not exist)", () => {
    expect(FCM).not.toMatch(/\burl: typeof window/);
    expect(FCM).toContain("route: typeof window");
  });
});

describe("F-008 / F-014", () => {
  it("same tier+cycle own unpaid checkout is never treated as a sibling to cancel", () => {
    expect(MIG).toMatch(/IF _sib\.tier = _tier AND EXISTS \(/);
    expect(MIG).toContain("AND bi.cycle = _cycle");
  });
  it("anti-grind cap counts every non-void match", () => {
    expect(MIG).toContain("AND fm.status <> 'void'");
  });
});

describe("F-012 anon power-up PDP", () => {
  it("quote refusals never escalate to the error boundary or the global toast", () => {
    expect(QUOTE_HOOK).toContain("throwOnError: false");
    expect(QUOTE_HOOK).toContain("errorHandledLocally: true");
  });
  it("PDP turns the CTA into Sign in to buy for signed-out account-bound lines", () => {
    expect(PDP).toContain('parseQuoteRefusal(effectiveQuote.error) === "QUOTE_SIGN_IN_REQUIRED"');
    expect(PDP).toContain('t("store.pdp.signInToBuy")');
    expect(PDP).toContain("signInToBuy ? goSignInToBuy() : addSelected(e.currentTarget)");
  });
});

describe("Owner request — 3 trust icons above Buy", () => {
  it("is rendered on desktop above the CTA and on mobile in the page flow", () => {
    expect(PDP).toContain("<BuyTrustStrip kind={kind} hideReturns={hideReturnsPromise} />");
    expect(PDP).toContain('data-testid="pdp-buy-trust-strip-mobile"');
    expect(PDP).toContain("<BuyTrustStrip kind={kind} compact hideReturns={hideReturnsPromise} />");
  });
  it("is honest per product kind", () => {
    expect(buyTrustItems("physical").map((i) => i.key)).toEqual([
      "store.pdp.trustStrip.secure", "store.pdp.trustStrip.trackedDelivery", "store.pdp.trustStrip.easyReturns",
    ]);
    expect(buyTrustItems("digital_download").map((i) => i.key)).toContain("store.pdp.trustStrip.instantDownload");
    expect(buyTrustItems("power_up").map((i) => i.key)).toContain("store.pdp.trustStrip.accountBound");
    expect(buyTrustItems("digital_download").map((i) => i.key)).not.toContain("store.pdp.trustStrip.trackedDelivery");
  });
  it("renders three items and nothing for external links", () => {
    const html = renderToStaticMarkup(<BuyTrustStrip kind="physical" />);
    expect(html).toContain('data-testid="pdp-buy-trust-strip"');
    expect(html.match(/<li/g)?.length).toBe(3);
    expect(html).toContain("T(store.pdp.trustStrip.secure)");
    expect(html).toContain("T(store.pdp.trustStrip.trackedDelivery)");
    expect(renderToStaticMarkup(<BuyTrustStrip kind="external_link" />)).toBe("");
  });
  it("every new key has all 7 locales", () => {
    for (const k of [
      "store.pdp.trustStrip.label", "store.pdp.trustStrip.secure", "store.pdp.trustStrip.trackedDelivery",
      "store.pdp.trustStrip.easyReturns", "store.pdp.trustStrip.instantDownload", "store.pdp.trustStrip.library",
      "store.pdp.trustStrip.activatesInstantly", "store.pdp.trustStrip.accountBound", "store.pdp.signInToBuy",
    ]) {
      const line = I18N.split("\n").find((l) => l.includes(`"${k}": [`));
      expect(line, k).toBeTruthy();
      const arr = JSON.parse(line!.slice(line!.indexOf("["), line!.lastIndexOf("]") + 1));
      expect(arr, k).toHaveLength(7);
      for (const v of arr) expect(String(v).trim().length, k).toBeGreaterThan(0);
    }
  });
});

describe("email 409 run_failed retry", () => {
  it("detects only the provider's failed-run conflict", () => {
    expect(isRunFailedConflict(new Error('Email API error: 409 {"status":409,"type":"run_failed","title":"This email send already failed. Send again with a new id"}'))).toBe(true);
    expect(isRunFailedConflict(new Error("Email API error: 409 conflict duplicate"))).toBe(false);
    expect(isRunFailedConflict(new Error("Email API error: 500 run_failed"))).toBe(false);
  });
});
