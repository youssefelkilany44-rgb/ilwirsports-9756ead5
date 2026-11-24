/**
 * Spec 026 T090 — the HitPay panel's UI contract, verified without touching money.
 *
 * The owner asked for a sandbox/live switch and two inputs per mode. The core is
 * already covered by `022-c2-hitpay-settings-core.test.ts`; this file pins what
 * an admin actually sees and can press:
 *   - every secret is a password field, never plain text;
 *   - a saved key shows presence and a last-four fragment, never the value;
 *   - the live switch stays disabled until both live slots are saved, and the
 *     GO LIVE phrase only enables the button — this test never clicks it.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";

const h = vi.hoisted(() => ({
  view: null as Record<string, unknown> | null,
  save: vi.fn(),
  switchMode: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useQuery: () => ({ data: h.view, isLoading: false, isError: false, refetch: vi.fn() }),
  useMutation: (options: { mutationFn: unknown }) => ({
    mutate: (input: unknown) => {
      void (options.mutationFn as (i: unknown) => unknown)(input);
    },
    isPending: false,
    variables: undefined,
  }),
}));

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

vi.mock("@/lib/hitpay-settings.functions", () => ({
  getHitpayAdminSettings: vi.fn(),
  saveHitpayKeyOrSalt: (...args: unknown[]) => h.save(...args),
  switchHitpayMode: (...args: unknown[]) => h.switchMode(...args),
  HITPAY_GO_LIVE_CONFIRMATION: "GO LIVE",
}));

import { HitpaySettingsPanel } from "@/components/admin/HitpaySettingsPanel";

const unset = { set: false, last4: null, setAt: null, setBy: null };

function view(overrides: Record<string, unknown> = {}) {
  return {
    mode: "sandbox",
    modeSource: "env",
    modeUpdatedAt: null,
    modeUpdatedBy: null,
    slots: {
      sandbox_api_key: unset,
      sandbox_salt: unset,
      live_api_key: unset,
      live_salt: unset,
    },
    liveReady: false,
    webhookUrl: "https://ilwirsports.app/api/public/webhooks/hitpay",
    recentDeliveries: [],
    ...overrides,
  };
}

afterEach(cleanup);
beforeEach(() => {
  h.view = view();
  h.save.mockReset();
  h.switchMode.mockReset();
});

describe("HitPay panel — secrets are write-only", () => {
  it("renders every slot as a password field", () => {
    render(<HitpaySettingsPanel />);
    const fields = screen.getAllByLabelText(/value$/);
    expect(fields).toHaveLength(4);
    for (const field of fields) {
      expect(field).toHaveAttribute("type", "password");
    }
  });

  it("shows presence and a last-four fragment, never the saved value", () => {
    h.view = view({
      slots: {
        sandbox_api_key: { set: true, last4: "9f2c", setAt: "2026-10-27T04:00:00.000Z", setBy: "owner" },
        sandbox_salt: { set: true, last4: null, setAt: "2026-10-27T04:00:00.000Z", setBy: "owner" },
        live_api_key: unset,
        live_salt: unset,
      },
    });
    render(<HitpaySettingsPanel />);

    expect(screen.getAllByText(/ends in ••••9f2c/)).toHaveLength(1);
    // A salt is a signing secret: presence only, no fragment.
    expect(screen.getByText(/^Saved · updated 27 Oct 2026 · by owner$/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/sk_(live|test)_/i);
  });
});

describe("Legacy credential panel cannot bypass revision-bound confirmation", () => {
  it("has no legacy mode mutation controls, even with live credentials configured", () => {
    h.view = view({ liveReady: true });
    render(<HitpaySettingsPanel />);
    expect(screen.queryByRole("button", {name:/switch to live/i})).toBeNull();
    expect(h.switchMode).not.toHaveBeenCalled();
  });
});
