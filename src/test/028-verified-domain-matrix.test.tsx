import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DomainMatrix, GlobalRailMasterSwitches } from "@/components/admin/payments/DomainMatrix";
import type { PaymentConfigView } from "@/lib/store/payment-configuration";
import { PAYMENT_DOMAINS } from "@/lib/hitpay-settings.types";

const flags = { hitpay: true, whatsapp: true, duitnow: true };
const locked = { hitpay: true, whatsapp: false, duitnow: false };
function fixture(): PaymentConfigView {
  const domain_rules = Object.fromEntries(
    PAYMENT_DOMAINS.map((d) => [d, d === "memberships" || d === "boosts" ? locked : flags]),
  );
  const enabled = { ...flags, whatsapp: false };
  return {
    revision: "a".repeat(32),
    mode: "sandbox",
    mode_source: "settings",
    sandbox: { configured: true, source: "vault" },
    live: { configured: false, source: null },
    enabled,
    ready: enabled,
    domain_rules,
    effective_domain_rails: Object.fromEntries(
      PAYMENT_DOMAINS.map((d) => [d, { ...domain_rules[d], whatsapp: false }]),
    ),
    webhook: {
      diagnostics_available: true,
      configured_url_matches: true,
      recent_valid: 0,
      recent_invalid: 0,
      live_order_deliveries: 0,
      scope: "recent_100_local_deliveries_not_provider_proof",
    },
    live_probe: "not_run",
  };
}
afterEach(cleanup);

describe("Spec 028 verified master switches and domain matrix", () => {
  it("renders all three master switches and all fifteen domain controls", () => {
    const view = fixture();
    render(
      <>
        <GlobalRailMasterSwitches view={view} disabled={false} onPreview={vi.fn()} />
        <DomainMatrix view={view} disabled={false} onPreview={vi.fn()} />
      </>,
    );
    expect(
      within(screen.getByRole("region", { name: "Global Rail Master Switches" })).getAllByRole(
        "switch",
      ),
    ).toHaveLength(3);
    expect(
      within(screen.getByRole("region", { name: "Domain Flexibility Matrix" })).getAllByRole(
        "switch",
      ),
    ).toHaveLength(15);
  });
  it("uses verified master override while preserving the domain's saved setting", () => {
    const callback = vi.fn();
    render(<DomainMatrix view={fixture()} disabled={false} onPreview={callback} />);
    const store = screen.getByRole("switch", {
      name: "Store Physical & Digital Products WhatsApp",
    });
    expect(store.getAttribute("aria-checked")).toBe("true");
    expect(screen.getAllByText("Master switch off").length).toBe(3);
    fireEvent.click(store);
    expect(callback).toHaveBeenCalledExactlyOnceWith({
      kind: "domain",
      domain: "store",
      rail: "whatsapp",
      enabled: false,
    });
    expect(store.getAttribute("aria-checked")).toBe("true"); // no optimistic write
  });
  it("requests exact master-switch preview without mutating displayed configuration", () => {
    const callback = vi.fn();
    render(<GlobalRailMasterSwitches view={fixture()} disabled={false} onPreview={callback} />);
    const button = screen.getByRole("switch", { name: "Global WhatsApp" });
    fireEvent.click(button);
    expect(callback).toHaveBeenCalledExactlyOnceWith({
      kind: "rail",
      rail: "whatsapp",
      enabled: true,
    });
    expect(button.getAttribute("aria-checked")).toBe("false");
  });
  it("locks all membership and boost switches, but permits standalone league controls", () => {
    const callback = vi.fn();
    render(<DomainMatrix view={fixture()} disabled={false} onPreview={callback} />);
    for (const button of screen.getAllByRole("switch", {
      name: /Tier Memberships|Boost XP Products/,
    })) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(button);
    }
    expect(callback).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("switch", { name: "Flex League Entry DuitNow QR + OCR" }));
    expect(callback).toHaveBeenCalledExactlyOnceWith({
      kind: "domain",
      domain: "flex_league",
      rail: "duitnow",
      enabled: false,
    });
  });
  it("never accepts a click when authority is unavailable or mutation pending", () => {
    const callback = vi.fn();
    render(
      <>
        <GlobalRailMasterSwitches view={fixture()} disabled onPreview={callback} />
        <DomainMatrix view={fixture()} disabled onPreview={callback} />
      </>,
    );
    for (const button of screen.getAllByRole("switch")) {
      expect((button as HTMLButtonElement).disabled).toBe(true);
      fireEvent.click(button);
    }
    expect(callback).not.toHaveBeenCalled();
  });
});
