import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = (p: string) => readFileSync(resolve(process.cwd(), "src", p), "utf8");
const migration = (p: string) =>
  readFileSync(resolve(process.cwd(), "supabase", "migrations", p), "utf8");

const ENUM_SQL = "20261213100000_membership_gift_provider_enum.sql";
const GIFT_SQL = "20261213100100_membership_grants_gift_authority_v1.sql";

const GIFT_KEYS = [
  "membership.planCurrent",
  "membership.renewsOn",
  "membership.endsOn",
  "membership.giftFrom",
  "membership.freeTrial",
  "membership.giftNoCharge",
  "membership.noActive",
  "membership.autoRenewOff",
  "membership.cancelAutoRenew",
  "membership.giftTeam",
];

const LOCALES = ["en", "ms", "ar", "id", "tr", "ur", "fr", "zh"];

describe("R191 gifted memberships — SQL", () => {
  it("adds a third entitlement branch and leaves the payment fence alone", () => {
    const sql = migration(GIFT_SQL);
    expect(sql).toContain("_membership_grant_active_v1");
    expect(sql).toContain(
      "public._membership_real_payment_v1(m) OR public._membership_grant_active_v1(m)",
    );
    // The money predicate itself must not be redefined by this patch.
    expect(sql).not.toContain("FUNCTION public._membership_real_payment_v1");
    // A gift only entitles while its evidence row is unrevoked, unexpired and matches.
    expect(sql).toContain("g.expires_at = m.period_end");
    expect(sql).toContain("g.revoked_at IS NULL");
  });

  it("no permanent gifts, no self-gifts", () => {
    const sql = migration(GIFT_SQL);
    expect(sql).toContain("GIFT_EXPIRY_CAP");
    expect(sql).toContain("interval '12 months'");
    expect(sql).toContain("SELF_GIFT_FORBIDDEN");
    expect(sql).toContain("membership_grants_no_self_gift");
  });

  it("the enum value ships alone, because it cannot be used before it commits", () => {
    const statements = migration(ENUM_SQL)
      .split("\n")
      .filter((l) => l.trim() && !l.trim().startsWith("--"))
      .join("\n")
      .trim();
    expect(statements).toBe(
      "ALTER TYPE public.membership_provider ADD VALUE IF NOT EXISTS 'gift';",
    );
  });

  it("splits money that exists from money that does not", () => {
    const sql = migration(GIFT_SQL);
    // four separate figures, never one mixed number
    expect(sql).toContain("'live_revenue_cents'");
    expect(sql).toContain("'live_revenue_currency'");
    expect(sql).toContain("'sandbox_members'");
    expect(sql).toContain("'grant_members'");
    expect(sql).toContain("'unreconciled_members'");
    // live revenue is money received: reconciled live receipts, not rows x list price
    expect(sql).toContain("FROM public.membership_charge_receipts_v2 r");
    expect(sql).toContain("r.payment_mode = 'live'");
    expect(sql).toContain("r.paid_at IS NOT NULL");
    expect(sql).toContain("e.payload->>'authority' = 'membership_charge_v2'");
    expect(sql).toContain("'mrr_basis', 'reconciled_live_receipts'");
    expect(sql).toContain("'mrr_excludes', jsonb_build_array('sandbox','gift','manual','list_price_projection')");
    // mixed currency returns null instead of adding ringgit to dollars
    expect(sql).toContain("IF v_ccy_count > 1 THEN");
  });

  it("the four buckets account for every active row", () => {
    const sql = migration(GIFT_SQL);
    const kpi = sql.slice(sql.indexOf("CREATE OR REPLACE FUNCTION public.admin_membership_kpis"));
    expect(kpi).toContain("WITH active AS (");
    // no list price anywhere in the revenue figure: it is money received
    expect(kpi).not.toContain("price_monthly_cents");
    // legacy totals are the sum of the buckets, so the strip adds up to the list
    expect(kpi).toContain("'active_plus',  v_live_plus  + v_sandbox_plus  + v_gift_plus  + v_manual_plus  + v_unrec_plus");
  });

  it("the member-facing function cannot leak the staff note", () => {
    const sql = migration(GIFT_SQL);
    const start = sql.indexOf("CREATE FUNCTION public.my_membership_gift()");
    expect(start).toBeGreaterThan(-1);
    expect(sql.slice(start, start + 1200)).not.toContain("note_internal");
  });

  it("proves entitlement did not change for anyone across the resolver swap", () => {
    const sql = migration(GIFT_SQL);
    expect(sql).toContain("_r191_tier_before");
    expect(sql).toContain("R191_ENTITLEMENT_DRIFT");
    expect(sql).toContain("R191_PAYMENT_FENCE_ACL_DRIFT");
  });

  it("converts existing rows with the mapping recorded", () => {
    const sql = migration(GIFT_SQL);
    expect(sql).toContain("backfill_membership_grants_v1");
    expect(sql).toContain("membership_grant_conversions");
    expect(sql).toContain("'converted'");
  });
});

describe("R191 gifted memberships — the member is told, honestly", () => {
  it("every grant path notifies, and never with the note", () => {
    const email = src("lib/membership-emails.server.ts");
    expect(email).toContain("sendMembershipGiftNotice");
    expect(email).toContain('type: "membership_gift"');
    expect(email).toContain("/membership/billing");
  });

  it("every staff grant path notifies and every end path audits", () => {
    const fn = src("lib/membership-admin.functions.ts");
    expect(fn).toContain("sendMembershipGiftNotice");
    expect(fn).toContain('"admin_end_gift_v2"');
    expect(fn).toContain('"admin_list_membership_grants"');
    expect(fn).toContain('"membership.gift_end"');
  });

  it("a gift is never described as renewing, including in the T-3 reminder", () => {
    const email = src("lib/membership-emails.server.ts");
    expect(email).toContain('opts.provider === "gift"');
    expect(email).toContain('"reminder-gift"');
    expect(email).toContain("Nothing is charged when it ends.");
    const route = src("routes/api.public.hooks.membership-reminders.ts");
    expect(route).toContain("provider");
    expect(route).toContain("provider: (row.provider as string) ?? null");
  });
});

describe("R191 gifted memberships — the billing card speaks every language", () => {
  it("uses the dictionary, never a hard-coded gift string", () => {
    const page = src("routes/membership.billing.tsx");
    expect(page).toContain('m?.provider === "gift"');
    expect(page).toContain('t("membership.giftFrom"');
    expect(page).toContain('t("membership.endsOn"');
    expect(page).toContain('t("membership.giftNoCharge")');
    expect(page).toContain('t("membership.renewsOn"');
    expect(page).toContain('m?.cancel_at_period_end && m?.provider !== "gift"');
  });

  it("has every gift key in every locale block", () => {
    const i18n = src("lib/i18n/domains/membership.ts");
    for (const locale of LOCALES) {
      expect(i18n, `locale block ${locale}`).toContain(`${locale}: {`);
    }
    for (const key of GIFT_KEYS) {
      const hits = i18n.split(`"${key}"`).length - 1;
      expect(hits, `${key} present in all ${LOCALES.length} locales`).toBe(LOCALES.length);
    }
  });
});

describe("R191 gifted memberships — admin surface and template", () => {
  it("shows live revenue, sandbox, grants and unreconciled, and can end a gift", () => {
    const ui = src("routes/admin.memberships.tsx");
    expect(ui).toContain("End gift now");
    expect(ui).toContain("adminEndGift");
    expect(ui).toContain("k.live_revenue_amount");
    expect(ui).toContain("k.sandbox_members");
    expect(ui).toContain("k.grant_members");
    expect(ui).toContain("k.unreconciled_members");
    expect(ui).not.toContain('["MRR", "Not reconciled"]');
  });

  it("the strip never presents a mixed number as revenue", () => {
    const fin = src("lib/membership-finance-read.ts");
    expect(fin).toContain("live_revenue_amount");
    expect(fin).toContain('mrr_basis: "reconciled_live_receipts"');
    expect(fin).not.toContain("unavailable_no_reconciled_recurring_payment_ledger");
  });

  it("a gift-provider trial still reads as a trial", () => {
    const fn = src("lib/membership.functions.ts");
    expect(fn).toContain('provider === "gift"');
    expect(fn).toContain('.in("provider", ["manual", "gift"])');
  });

  it("the receipt template has gift, trial and reminder-gift modes with no amount", () => {
    const tpl = src("lib/email-templates/membership-receipt.tsx");
    expect(tpl).toContain('mode === "gift"');
    expect(tpl).toContain('mode === "reminder-gift"');
    expect(tpl).toContain("gifterName");
    expect(tpl).toContain("No charge and no auto-renew");
  });
});
