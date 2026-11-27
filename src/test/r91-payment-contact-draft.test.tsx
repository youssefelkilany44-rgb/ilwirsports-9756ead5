import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HitpayAdminSettingsView } from "@/lib/hitpay-settings.types";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/hitpay-settings.functions", () => ({
  updateWhatsAppAndDuitNowSettings: vi.fn(),
  createStoreDuitNowQrUploadUrl: vi.fn(),
  uploadStoreDuitNowQr: vi.fn(),
  confirmStoreDuitNowQr: vi.fn(),
  restoreStoreDuitNowQr: vi.fn(),
  removeStoreDuitNowQr: vi.fn(),
}));
vi.mock("@/components/admin/HitpaySettingsPanel", () => ({
  HITPAY_SETTINGS_QUERY_KEY: ["hitpay-settings"],
}));
import { ManualRailsCard } from "@/components/admin/payments/ManualRailsCard";

const makeSettings = (phone: string, merchant: string) =>
  ({
    active_mode: "sandbox",
    mode: "sandbox",
    whatsapp_number: phone,
    whatsappNumber: phone,
    sandboxReady: true,
    liveReady: false,
    whatsappEnabled: true,
    duitnowEnabled: true,
    hitpayEnabled: true,
    duitnow: { account_name: merchant, qr_image_url: null, history: [] },
    duitnowAccountName: merchant,
    webhookUrl: "https://example.invalid/webhook",
  }) as unknown as HitpayAdminSettingsView;

let client: QueryClient;
function mount(settings: HitpayAdminSettingsView) {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ManualRailsCard scope="staff:1" settings={settings} revision={"a".repeat(32)} />
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  client?.clear();
});

describe("payment destination editor incoming realtime snapshots", () => {
  it("preserves unsaved WhatsApp input while applying an external change to untouched merchant name", () => {
    const original = makeSettings("+60110000000", "Old Merchant");
    const view = mount(original);
    fireEvent.change(screen.getByLabelText("WhatsApp Order Phone (E.164)"), {
      target: { value: "+60179999999" },
    });
    const updated = makeSettings("+60112222222", "Updated Merchant");
    view.rerender(
      <QueryClientProvider client={client}>
        <ManualRailsCard scope="staff:1" settings={updated} />
      </QueryClientProvider>,
    );
    expect(screen.getByLabelText("WhatsApp Order Phone (E.164)")).toHaveValue("+60179999999");
    expect(screen.getByLabelText("DuitNow Account Name")).toHaveValue("Updated Merchant");
  });
  it("blocks stale manual-destination saves until the administrator explicitly adopts the latest values", () => {
    const view = mount(makeSettings("+60110000000", "Initial Merchant"));
    fireEvent.change(screen.getByLabelText("WhatsApp Order Phone (E.164)"), {
      target: { value: "+60179999999" },
    });
    view.rerender(
      <QueryClientProvider client={client}>
        <ManualRailsCard
          scope="staff:1"
          settings={makeSettings("+60118888888", "Other Merchant")}
          revision={"b".repeat(32)}
        />
      </QueryClientProvider>,
    );
    expect(
      screen.getByText(/Payment details changed in another admin session/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save Account Details" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Use latest details" }));
    expect(screen.getByLabelText("WhatsApp Order Phone (E.164)")).toHaveValue("+60118888888");
    expect(screen.getByRole("button", { name: "Save Account Details" })).toBeEnabled();
  });
  it("preserves unsaved merchant name while applying an external phone update", () => {
    const view = mount(makeSettings("+60110000000", "Old Merchant"));
    fireEvent.change(screen.getByLabelText("DuitNow Account Name"), {
      target: { value: "My Draft Merchant" },
    });
    view.rerender(
      <QueryClientProvider client={client}>
        <ManualRailsCard
          scope="staff:1"
          settings={makeSettings("+60114444444", "Other Merchant")}
        />
      </QueryClientProvider>,
    );
    expect(screen.getByLabelText("DuitNow Account Name")).toHaveValue("My Draft Merchant");
    expect(screen.getByLabelText("WhatsApp Order Phone (E.164)")).toHaveValue("+60114444444");
  });
});
