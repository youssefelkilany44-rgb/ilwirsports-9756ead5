import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const migration = readFileSync(
  join(
    process.cwd(),
    "supabase/migrations/20260911055745_c7ed0b31-258b-4f2e-a552-c3365b1d14fe.sql",
  ),
  "utf8",
);

describe("selected security finding regressions", () => {
  it("keeps payment scan analytics writes server-only", () => {
    expect(migration).toContain(
      'DROP POLICY IF EXISTS "auth insert scan analytics" ON public.payment_scan_analytics',
    );
    expect(migration).toContain(
      "REVOKE INSERT ON TABLE public.payment_scan_analytics FROM PUBLIC, anon, authenticated",
    );
    expect(migration).toContain(
      "GRANT ALL ON TABLE public.payment_scan_analytics TO service_role",
    );
  });

  it("does not grant sensitive profile columns to browser roles", () => {
    const browserGrant = migration.match(
      /GRANT SELECT \(([\s\S]*?)\) ON TABLE public\.profiles TO anon, authenticated;/,
    );

    expect(browserGrant).not.toBeNull();
    const grantedColumns = browserGrant?.[1] ?? "";

    for (const sensitiveColumn of [
      "phone",
      "phone_verified_at",
      "gender",
      "payout_bank_name",
      "payout_holder_name",
      "payout_bank_account_last4",
      "payout_bank_account_encrypted",
    ]) {
      expect(grantedColumns).not.toMatch(
        new RegExp(`(^|[,\\s])${sensitiveColumn}([,\\s]|$)`),
      );
    }
  });
});