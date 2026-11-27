import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HitpayAdminSettingsView } from "@/lib/hitpay-settings.types";

const h = vi.hoisted(() => ({
  load: vi.fn(),
  adopt: vi.fn(),
  save: vi.fn(),
  legacySave: vi.fn(),
  actor: "a",
  revision: 1,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (f: unknown) => f }));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: {
    getState: () => ({
      authConfirmed: true,
      user: { id: h.actor },
      session: { user: { id: h.actor } },
      actorRevision: h.revision,
    }),
  },
}));
vi.mock("@/lib/store/initial-sandbox-setup.functions", () => ({
  getInitialSandboxSetupStatus: h.load,
  getInitialSandboxSetupAccess: h.load,
  copyExistingSandboxCredentials: h.adopt,
  saveInitialSandboxCredentials: h.save,
}));
vi.mock("@/lib/hitpay-settings.functions", () => ({ saveHitpayCredentials: h.legacySave }));
vi.mock("@/components/admin/HitpaySettingsPanel", () => ({
  HITPAY_SETTINGS_QUERY_KEY: ["hitpay-settings"],
}));
vi.mock("@/lib/clipboard", () => ({ copyTextWithFallback: vi.fn() }));
import { SecretCards } from "@/components/admin/payments/SecretCards";

const view = {
  active_mode: "sandbox",
  mode: "sandbox",
  liveReady: true,
  sandboxReady: false,
  secrets: {
    sandbox: { key_last4: null, salt_last4: null },
    live: { key_last4: "1234", salt_last4: "5678" },
  },
  webhook_urls: {
    sandbox: "https://example.invalid/webhook",
    live: "https://example.invalid/webhook",
  },
} as HitpayAdminSettingsView;
let qc: QueryClient;
function mount(settings = view) {
  qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <SecretCards settings={settings} scope="a:1" recovery />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  h.actor = "a";
  h.revision = 1;
  h.load.mockReset().mockResolvedValue("not_eligible");
  h.adopt.mockReset().mockImplementation(async () => {
    h.load.mockResolvedValue("not_eligible");
    return true;
  });
  h.save.mockReset().mockImplementation(async () => {
    h.load.mockResolvedValue("not_eligible");
    return true;
  });
  h.legacySave.mockReset();
});
afterEach(() => {
  cleanup();
  qc?.clear();
});
describe("actual initial Sandbox recovery cards", () => {
  it("shows original fields but refuses all saves without exact setup access", async () => {
    mount();
    await screen.findByText(
      /Initial Sandbox setup is unavailable for the current database configuration/,
    );
    expect(
      (screen.getByRole("button", { name: "Save Sandbox Credentials" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole("button", {
          name: "Save Live Production Credentials",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(screen.getAllByText("Provider unverified")).toHaveLength(2);
    expect(
      (screen.getByLabelText("Update API Key") as HTMLInputElement).closest("fieldset")?.disabled,
    ).toBe(true);
    expect(h.save).not.toHaveBeenCalled();
  });
  it("reports completed one-time setup without suggesting a retry or provider verification", async () => {
    mount({ ...view, secrets: { ...view.secrets, sandbox: { key_last4: "1234", salt_last4: "5678" } } } as HitpayAdminSettingsView);
    await screen.findByText(/Sandbox credentials are already stored in the Vault/);
    expect(screen.queryByRole("button", { name: "Retry Sandbox setup" })).toBeNull();
    expect(screen.getByRole("button", { name: "Save Sandbox Credentials" })).toBeDisabled();
    expect(screen.getAllByText("Provider unverified")).toHaveLength(2);
  });
  it("exposes a deliberate copy action for an existing environment pair, not manual replacement", async () => {
    h.load.mockResolvedValue("existing_environment_pair");
    mount();
    await screen.findByText(/Existing Sandbox environment credentials detected/);
    expect(screen.getByRole("button", { name: "Save Sandbox Credentials" })).toBeDisabled();
    const button = screen.getByRole("button", { name: "Copy existing Sandbox credentials" });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Sandbox copy confirmation"), {
      target: { value: "COPY EXISTING SANDBOX CREDENTIALS" },
    });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() =>
      expect(h.adopt).toHaveBeenCalledExactlyOnceWith({
        data: { confirm_phrase: "COPY EXISTING SANDBOX CREDENTIALS" },
      }),
    );
    await screen.findByText(
      /Initial Sandbox setup is unavailable for the current database configuration/,
    );
    expect(h.save).not.toHaveBeenCalled();
    expect(h.legacySave).not.toHaveBeenCalled();
  });
  it("distinguishes a conflict and a database error and retries without a page refresh", async () => {
    h.load.mockResolvedValue("environment_conflict");
    mount();
    await screen.findByText(/Sandbox environment credentials are incomplete or ambiguous/);
    expect(screen.queryByRole("button", { name: "Copy existing Sandbox credentials" })).toBeNull();
    h.load.mockResolvedValue("database_unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry Sandbox setup" }));
    await screen.findByText(/Sandbox setup database verification failed/);
    h.load.mockResolvedValue("manual_ready");
    fireEvent.click(screen.getByRole("button", { name: "Retry Sandbox setup" }));
    await screen.findByText(/Enter both missing Sandbox credentials/);
    expect(screen.getByRole("button", { name: "Save Sandbox Credentials" })).toBeEnabled();
  });
  it("only saves the initial Sandbox pair and refreshes access; no live or legacy write", async () => {
    h.load.mockResolvedValue("manual_ready");
    mount();
    await screen.findByText(/Enter both missing Sandbox credentials/);
    const button = screen.getByRole("button", { name: "Save Sandbox Credentials" });
    expect((button as HTMLButtonElement).disabled).toBe(false);
    fireEvent.change(screen.getByLabelText("Update API Key"), {
      target: { value: "fixture-sandbox-key" },
    });
    fireEvent.change(screen.getByLabelText("Update Webhook Salt"), {
      target: { value: "fixture-sandbox-salt" },
    });
    fireEvent.click(button);
    await waitFor(() =>
      expect(h.save).toHaveBeenCalledExactlyOnceWith({
        data: {
          api_key: "fixture-sandbox-key",
          salt: "fixture-sandbox-salt",
          standby_salt: undefined,
        },
      }),
    );
    await waitFor(() =>
      expect((screen.getByLabelText("Update API Key") as HTMLInputElement).value).toBe(""),
    );
    expect(h.legacySave).not.toHaveBeenCalled();
    expect(
      (
        screen.getByRole("button", {
          name: "Save Live Production Credentials",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });
});
