import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

describe("Project monitoring high-severity fixes", () => {
  it("binds initial membership activation to intent/subscription identity, not charge identity", () => {
    const webhook = read("src/routes/api.public.webhooks.hitpay.ts");
    const checkout = read("src/lib/membership-billing.functions.ts");
    expect(webhook).not.toContain("intent.provider_ref !== providerRef");
    expect(webhook).toContain("persistedRecurringId !== recurringBillingId");
    expect(webhook).toContain("recurringBillingId ?? intent.recurring_billing_id");
    expect(checkout).toContain("const recurringId = intent.recurring_billing_id ?? intent.provider_ref");
  });

  it("refuses known membership money mismatches without rejecting omitted provider fields", () => {
    const webhook = read("src/routes/api.public.webhooks.hitpay.ts");
    const checkout = read("src/lib/membership-billing.functions.ts");
    expect(webhook).toContain('amountVerdict.state === "mismatch"');
    expect(checkout).toContain('amountVerdict.state === "mismatch"');
  });

  it("uses the narrow public Flex projection for visitor-facing Flex enrichment", () => {
    for (const path of [
      "src/components/leagues/flex/FlexLeagueShell.tsx",
      "src/components/leagues/flex/FlexPlayoffs.tsx",
      "src/components/leagues/flex/ProposeMatchTab.tsx",
      "src/components/flex/FlexProfileSection.tsx",
    ]) {
      const source = read(path);
      expect(source).toContain("getPublicFlexPlayers");
    }
    expect(read("src/components/leagues/flex/FlexPlayoffs.tsx")).not.toContain('.from("flex_players")');
    expect(read("src/components/leagues/flex/ProposeMatchTab.tsx")).not.toContain('.from("flex_players")');
    expect(read("src/components/flex/FlexProfileSection.tsx")).not.toContain('.from("flex_players")');
  });

  it("qualifies every repaired secure-token call with the extensions schema", () => {
    const migration = read("supabase/migrations/20260911020935_3be81f2a-9a37-4b32-9c49-35d05694d3fe.sql");
    expect(migration.match(/extensions\.gen_random_bytes/g)).toHaveLength(3);
    expect(migration).not.toMatch(/(?<!extensions\.)gen_random_bytes\(/);
  });
});