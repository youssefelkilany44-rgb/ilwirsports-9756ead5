import React from "react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const state = vi.hoisted(() => ({
  settingsFetching: false, settingsError: false, verifiedFetching: false,
  verifiedError: false, verifiedHasData: true,
}));
const stubSettings = { active_mode: "sandbox", mode: "sandbox", modeSource: "settings",
  rails: { hitpay: { enabled: true }, whatsapp: { enabled: true }, duitnow: { enabled: true } } };
const stubVerification = {
  control_plane_version: "vault-control-v1", accepting_new_payments: false,
  mode: "sandbox", revision: "a".repeat(32),
};
vi.mock("@tanstack/react-query", async (importOriginal) => {
  const original = await importOriginal<typeof import("@tanstack/react-query")>();
  return {
    ...original,
    useQueryClient: () => ({ invalidateQueries: vi.fn() }),
    useQuery: (opts: { queryKey: string[] }) => {
      const verified = opts.queryKey[0] === "payment-config-v1";
      return verified ? {
        data: state.verifiedHasData ? stubVerification : undefined,
        isSuccess: !state.verifiedError && state.verifiedHasData,
        isLoading: !state.verifiedHasData,
        isPending: !state.verifiedHasData,
        isError: state.verifiedError,
        isPlaceholderData: false,
        isFetching: state.verifiedFetching,
        refetch: vi.fn(),
      } : {
        data: stubSettings, isSuccess: !state.settingsError, isLoading: false,
        isError: state.settingsError, isFetching: state.settingsFetching,
        isPending: false, isPlaceholderData: false, refetch: vi.fn(),
      };
    },
  };
});
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: "admin-fixture" }, session: { user: { id: "admin-fixture" } },
    authConfirmed: true, loading: false, actorRevision: 1,
  }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/integrations/supabase/safe-channel", () => ({ createSafeChannel: () => () => {} }));
vi.mock("@/lib/hitpay-settings.functions", () => ({ getPaymentOrchestrationSettings: vi.fn() }));
vi.mock("@/lib/store/payment-configuration.functions", () => ({ getPaymentConfiguration: vi.fn() }));
vi.mock("@/components/admin/HitpaySettingsPanel", () => ({ HITPAY_SETTINGS_QUERY_KEY: ["hitpay-settings"] }));
vi.mock("@/components/admin/payments/TelemetryHeader", () => ({
  TelemetryHeader: () => <div data-testid="telemetry" />,
}));
vi.mock("@/components/admin/payments/PaymentConfigurationPanel", () => ({
  PaymentConfigurationPanel: ({ readOnly }: {readOnly:boolean}) =>
    <div data-testid="config-panel" data-read-only={readOnly ? "yes" : "no"}>Verified configuration</div>,
}));
vi.mock("@/components/admin/payments/PaymentRecoveryOverview", () => ({
  PaymentRecoveryOverview: () => <div data-testid="recovery-overview" />,
}));
vi.mock("@/components/admin/payments/SecretCards", () => ({
  SecretCards: ({ suspended }: {suspended:boolean}) =>
    <div data-testid="vault-card" data-suspended={suspended ? "yes" : "no"} />,
}));
vi.mock("@/components/admin/payments/ManualRailsCard", () => ({
  ManualRailsCard: () => <textarea aria-label="Unsaved payment draft" defaultValue="" />,
}));
vi.mock("@/components/admin/payments/TransactionStream", () => ({
  TransactionStream: () => <div data-testid="transactions" />,
}));

import { PaymentCommandCenter } from "@/components/admin/payments/PaymentCommandCenter";
beforeEach(() => Object.assign(state, { settingsFetching: false, settingsError: false,
  verifiedFetching: false, verifiedError: false, verifiedHasData: true }));
afterEach(() => cleanup());

describe("R96 payment settings remain stable during background verification", () => {
  it("keeps the verified panel and draft mounted while both sources refetch", () => {
    const ui = render(<PaymentCommandCenter />);
    fireEvent.change(screen.getByLabelText("Unsaved payment draft"), { target: { value: "Do not erase" } });
    expect(screen.getByTestId("config-panel")).toHaveAttribute("data-read-only", "no");
    state.settingsFetching = true;
    state.verifiedFetching = true;
    ui.rerender(<PaymentCommandCenter />);
    expect(screen.getByTestId("config-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("recovery-overview")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Unsaved payment draft")).toHaveValue("Do not erase");
    expect(screen.getByTestId("vault-card")).toHaveAttribute("data-suspended", "yes");
  });
  it("retains the draft but pauses writes if a settings refresh fails", () => {
    const ui = render(<PaymentCommandCenter />);
    fireEvent.change(screen.getByLabelText("Unsaved payment draft"), { target: { value: "Still here" } });
    state.settingsError = true;
    ui.rerender(<PaymentCommandCenter />);
    expect(screen.getByTestId("config-panel")).toHaveAttribute("data-read-only", "yes");
    expect(screen.getByLabelText("Unsaved payment draft")).toHaveValue("Still here");
    expect(screen.getByRole("alert")).toHaveTextContent(/background settings refresh failed/i);
  });
  it("preserves the last verified panel on a temporary authority refetch error while pausing edits", () => {
    const ui = render(<PaymentCommandCenter />);
    fireEvent.change(screen.getByLabelText("Unsaved payment draft"), { target: { value: "Preserve the draft" } });
    state.verifiedError = true;
    ui.rerender(<PaymentCommandCenter />);
    expect(screen.getByTestId("config-panel")).toHaveAttribute("data-read-only", "yes");
    expect(screen.getByLabelText("Unsaved payment draft")).toHaveValue("Preserve the draft");
    expect(screen.getByTestId("vault-card")).toHaveAttribute("data-suspended", "yes");
    expect(screen.queryByTestId("recovery-overview")).not.toBeInTheDocument();
  });
  it("shows recovery rather than editable controls if no verified read exists", () => {
    state.verifiedHasData = false;
    state.verifiedError = true;
    render(<PaymentCommandCenter />);
    expect(screen.getByTestId("recovery-overview")).toBeInTheDocument();
    expect(screen.queryByTestId("config-panel")).not.toBeInTheDocument();
  });
});
