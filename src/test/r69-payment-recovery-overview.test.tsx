import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => ({ kpis: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/membership-admin.functions", () => ({ adminMembershipKpis: h.kpis }));
import { PaymentRecoveryOverview } from "@/components/admin/payments/PaymentRecoveryOverview";
import type { HitpayAdminSettingsView } from "@/lib/hitpay-settings.types";
const settings = {
  mode: "sandbox",
  slots: { sandbox_api_key: { set: true, last4: "TEST" } },
  rails: { hitpay: { enabled: true }, whatsapp: { enabled: false } },
  domain_rules: {
    memberships: { hitpay: true, whatsapp: false, duitnow: false },
    store: { hitpay: true, whatsapp: true, duitnow: true },
    boosts: { hitpay: true, whatsapp: false, duitnow: false },
    flex_league: { hitpay: true, whatsapp: true, duitnow: true },
    team_league: { hitpay: true, whatsapp: true, duitnow: true },
  },
} as unknown as HitpayAdminSettingsView;
let qc: QueryClient;
function mount() {
  qc = new QueryClient({ defaultOptions: { queries: { throwOnError: true, retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <PaymentRecoveryOverview settings={settings} scope="fixture:1" />
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  qc?.clear();
  h.kpis.mockReset();
});
describe("incident payment overview", () => {
  it("renders real membership counts, never list-price MRR or secret fragments, and every mode/rail control is disabled", async () => {
    h.kpis.mockResolvedValue({
      active_plus: 3,
      active_pro: 7,
      active_elite: 2,
      past_due: 1,
      pending_intents: 0,
      mrr_cents: 999999,
    });
    mount();
    expect(await screen.findByText("7")).toBeTruthy();
    expect(screen.getByText("Not reconciled")).toBeTruthy();
    expect(screen.queryByText("TEST")).toBeNull();
    for (const button of screen.getAllByRole("button"))
      expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getAllByText("HitPay-only policy", { exact: true })).toHaveLength(2);
    for (const domain of ["Store", "Memberships", "Boost XP", "Flex League", "Team League"])
      expect(screen.getByText(domain, { exact: true })).toBeTruthy();
  });
  it("drops previously loaded counts on a failed background refresh", async () => {
    h.kpis.mockResolvedValue({
      active_plus: 3,
      active_pro: 7,
      active_elite: 2,
      past_due: 1,
      pending_intents: 0,
    });
    mount();
    expect(await screen.findByText("7")).toBeTruthy();
    h.kpis.mockRejectedValue(new Error("refresh failed"));
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ["admin-mem-kpi-recovery"] });
    });
    expect(await screen.findByText("Membership metrics unavailable after refresh.")).toBeTruthy();
    expect(screen.queryByText("7")).toBeNull();
    expect(screen.getAllByText("Unavailable")).toHaveLength(5);
  });
  it("reports unavailable counts when data is missing; no page crash", async () => {
    h.kpis.mockRejectedValue(new Error("missing RPC"));
    mount();
    expect(await screen.findByRole("button", { name: "Retry membership metrics" })).toBeTruthy();
    expect(screen.getAllByText("Unavailable")).toHaveLength(5);
  });
});
