import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ legacy: vi.fn(), verified: vi.fn(), actor: "a", revision: 1, events: {} as Record<string,()=>void> }));
vi.mock("@/integrations/supabase/safe-channel",()=>({createSafeChannel:(_topic:string,setup:(ch:any)=>void)=>{const ch={on:(_event:string,filter:{table:string},cb:()=>void)=>{h.events[filter.table]=cb;return ch;}};setup(ch);return ()=>{};}}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: { id: h.actor },
    session: { user: { id: h.actor } },
    loading: false,
    authConfirmed: true,
    actorRevision: h.revision,
  }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/hitpay-settings.functions", () => ({ getPaymentOrchestrationSettings: h.legacy }));
vi.mock("@/lib/store/payment-configuration.functions", () => ({
  getPaymentConfiguration: h.verified,
}));
vi.mock("@/components/admin/HitpaySettingsPanel", () => ({
  HITPAY_SETTINGS_QUERY_KEY: ["legacy-payment-settings"],
}));
vi.mock("@/components/admin/payments/TelemetryHeader", () => ({
  TelemetryHeader: () => <div>Telemetry</div>,
}));
vi.mock("@/components/admin/payments/PaymentConfigurationPanel", () => ({
  PaymentConfigurationPanel: ({ readOnly }: {readOnly?: boolean}) => (
    <>
      <button disabled={readOnly}>Confirm payment change</button>
      {readOnly && <p role="alert">Payment configuration authority is unavailable. Previous values are shown for reference.</p>}
    </>
  ),
}));
vi.mock("@/components/admin/payments/SecretCards", () => ({
  SecretCards: ({ recovery, suspended }: { recovery?: boolean; suspended?: boolean }) => {const [draft,setDraft]=React.useState("");return <><input aria-label="Credential draft" value={draft} onChange={e=>setDraft(e.target.value)} /><button disabled={recovery || suspended}>Save credentials</button></>;},
}));
vi.mock("@/components/admin/payments/ManualRailsCard", () => ({
  ManualRailsCard: ({ readOnly }: { readOnly?: boolean }) => (
    <button disabled={readOnly}>Save payment destination</button>
  ),
}));
vi.mock("@/components/admin/payments/TransactionStream", () => ({
  TransactionStream: () => <div>Transactions</div>,
}));
vi.mock("@/components/admin/payments/PaymentRecoveryOverview", () => ({
  PaymentRecoveryOverview: () => <div>Configured payment overview</div>,
}));

import { PaymentCommandCenter } from "@/components/admin/payments/PaymentCommandCenter";

const legacy = {
  mode: "sandbox",
  active_mode: "sandbox",
  modeSource: "settings",
  rails: { hitpay: { enabled: true }, whatsapp: { enabled: false }, duitnow: { enabled: false } },
};
const verified = { revision: "a".repeat(32), mode: "sandbox" };
const unavailable = new Error(
  "Payment configuration revision unavailable; reload after the required migration.",
);
let qc: QueryClient;

function mount() {
  qc = new QueryClient({ defaultOptions: { queries: { throwOnError: true, retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <div>Store settings sentinel</div>
      <PaymentCommandCenter />
    </QueryClientProvider>,
  );
}
function writesAbsent() {
  for (const name of ["Confirm payment change", "Save credentials", "Save payment destination"]) {
    const button = screen.queryByRole("button", { name });
    expect(button === null || (button as HTMLButtonElement).disabled).toBe(true);
  }
}
beforeEach(() => {
  h.events={};
  h.actor = "a";
  h.revision = 1;
  h.legacy.mockReset().mockResolvedValue(legacy);
  h.verified.mockReset().mockRejectedValue(unavailable);
});
afterEach(() => {
  cleanup();
  qc?.clear();
});

describe("R66 Store Settings incident recovery", () => {
  it("keeps the page alive under the production global throwOnError default and restores original restricted editor layout without admitting unsafe legacy writes", async () => {
    mount();
    expect(await screen.findByText(/Payment configuration authority is unavailable/)).toBeTruthy();
    expect(screen.getByText("Store settings sentinel")).toBeTruthy();
    expect(screen.getByRole("heading", { name: /Payment Command Center.*recovery/ })).toBeTruthy();
    expect(screen.getByText(/hitpay: legacy reported enabled; readiness unverified/)).toBeTruthy();
    writesAbsent();
    expect(screen.getByText("Telemetry")).toBeTruthy();
    expect(screen.getByText("Transactions")).toBeTruthy();
    expect(screen.getByText("Configured payment overview")).toBeTruthy();
    expect(h.legacy).toHaveBeenCalledOnce();
  });
  it("does not reveal the previous actor settings across A to B to A switches", async () => {
    const ui = mount();
    await screen.findByText(/hitpay: legacy reported enabled/);
    let finish: (value: unknown) => void = () => {};
    h.legacy.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    h.actor = "b";
    h.revision = 2;
    ui.rerender(
      <QueryClientProvider client={qc}>
        <PaymentCommandCenter />
      </QueryClientProvider>,
    );
    expect(screen.queryByText(/hitpay: legacy reported enabled/)).toBeNull();
    await waitFor(() => expect(h.legacy).toHaveBeenCalledTimes(2));
    h.legacy.mockRejectedValueOnce(new Error("forbidden"));
    h.actor = "a";
    h.revision = 3;
    ui.rerender(
      <QueryClientProvider client={qc}>
        <PaymentCommandCenter />
      </QueryClientProvider>,
    );
    finish(legacy);
    expect(await screen.findByText("Failed to Load Payment Architecture")).toBeTruthy();
    expect(screen.queryByText(/hitpay: legacy reported enabled/)).toBeNull();
  });
  it("keeps the incident freeze even after a successful verification retry", async () => {
    mount();
    await screen.findByRole("button", { name: "Retry verification" });
    h.verified.mockResolvedValue(verified);
    fireEvent.click(screen.getByRole("button", { name: "Retry verification" }));
    expect(await screen.findByText(/Configuration read verified/)).toBeTruthy();
    writesAbsent();
  });
  it("unlocks the configuration editors only for an explicit control-plane receipt while customer acceptance is paused", async () => {
    h.verified.mockResolvedValue({ ...verified, control_plane_version: "vault-control-v1", accepting_new_payments: false });
    mount();
    expect(await screen.findByRole("button", { name: "Confirm payment change" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Save credentials" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Save payment destination" })).toBeEnabled();
    h.verified.mockRejectedValue(unavailable);
    await qc.invalidateQueries({ queryKey: ["payment-config-v1"] });
    await screen.findByText(/Payment configuration authority is unavailable/);
    writesAbsent();
  });
  it("refreshes cross-tab projection changes while preserving typed credential draft and disabling writes",async()=>{
    const control={...verified,control_plane_version:"vault-control-v1",accepting_new_payments:false};
    h.verified.mockResolvedValue(control);
    mount();
    expect(await screen.findByRole("button",{name:"Save credentials"})).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Credential draft"),{target:{value:"fixture-draft"}});
    let finish:(v:unknown)=>void=()=>{};
    h.verified.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}));
    expect(h.events.public_payment_methods).toBeTypeOf("function");
    act(()=>h.events.public_payment_methods());
    await waitFor(()=>expect(screen.getByRole("button",{name:"Save credentials"})).toBeDisabled());
    expect(screen.getByLabelText("Credential draft")).toHaveValue("fixture-draft");
    await act(async()=>finish({...control,revision:"b".repeat(32)}));
    await waitFor(()=>expect(screen.getByRole("button",{name:"Save credentials"})).toBeEnabled());
    expect(screen.getByLabelText("Credential draft")).toHaveValue("fixture-draft");
    expect(h.legacy.mock.calls.length).toBeGreaterThan(1);
  });
  it("removes cached writer controls when verification later fails", async () => {
    h.verified.mockResolvedValue(verified);
    mount();
    await screen.findByText(/Configuration read verified/);
    writesAbsent();
    h.verified.mockRejectedValue(unavailable);
    await qc.invalidateQueries({ queryKey: ["payment-config-v1"] });
    await screen.findByText(/Payment configuration authority is unavailable/);
    writesAbsent();
  });
  it("does not throw or request authority after the legacy read fails", async () => {
    h.legacy.mockRejectedValue(new Error("Legacy view unavailable"));
    mount();
    expect(await screen.findByText("Failed to Load Payment Architecture")).toBeTruthy();
    expect(screen.getByText("Store settings sentinel")).toBeTruthy();
    expect(h.verified).not.toHaveBeenCalled();
    writesAbsent();
  });
});
