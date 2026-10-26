/**
 * 022 / Phase C W5 — admin feature switches.
 *
 * 1. A quick toggle moves at once, but when the server refuses the switch goes back.
 * 2. A bulk enable/disable asks for confirmation first; cancel changes nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";

const h = vi.hoisted(() => ({
  setFlags: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => h.setFlags }));
vi.mock("sonner", () => ({ toast: { error: h.toastError, success: h.toastSuccess } }));
vi.mock("@/lib/feature-flags.functions", () => ({ setFeatureFlags: {} }));
vi.mock("@/components/admin/AdminSurfaceGuide", () => ({ AdminSurfaceGuide: () => null }));
vi.mock("@/integrations/supabase/safe-channel", () => ({
  safeSubscribe: () => undefined,
  safeRemoveChannel: () => undefined,
}));
vi.mock("@/integrations/supabase/client", () => {
  const channel: any = { on: () => channel };
  const flagRows = [
    { key: "home", enabled: true, status: "coming_soon", title: null, message: null },
    { key: "sessions", enabled: true, status: "coming_soon", title: null, message: null },
  ];
  return {
    supabase: {
      from: (table: string) =>
        table === "feature_flags"
          ? { select: async () => ({ data: flagRows, error: null }) }
          : {
              select: () => ({
                order: () => ({ range: async () => ({ data: [], error: null }) }),
              }),
            },
      channel: () => channel,
    },
  };
});

const { Route } = await import("@/routes/admin.features");
const AdminFeaturesPage = (Route as any).options.component as ComponentType;

async function renderPage() {
  render(<AdminFeaturesPage />);
  await screen.findByText("Feature Control");
  // Switches follow FEATURE_KEYS order; the first is "home".
  const switches = screen.getAllByRole("switch");
  return { switches };
}

beforeEach(() => {
  h.setFlags.mockReset();
  h.toastError.mockReset();
  h.toastSuccess.mockReset();
});
afterEach(cleanup);

describe("quick toggle", () => {
  it("rolls the switch back when the server refuses the write", async () => {
    h.setFlags.mockRejectedValue(new Error("Admin access required"));
    const { switches } = await renderPage();
    expect(switches[0].getAttribute("aria-checked")).toBe("true");

    fireEvent.click(switches[0]);

    await waitFor(() => expect(h.toastError).toHaveBeenCalledWith("Admin access required"));
    expect(h.setFlags).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("switch")[0].getAttribute("aria-checked")).toBe("true");
  });

  it("keeps the new value when the server accepts it", async () => {
    h.setFlags.mockResolvedValue(undefined);
    const { switches } = await renderPage();

    fireEvent.click(switches[0]);

    await waitFor(() => expect(h.toastSuccess).toHaveBeenCalled());
    expect(screen.getAllByRole("switch")[0].getAttribute("aria-checked")).toBe("false");
    expect(h.toastError).not.toHaveBeenCalled();
  });
});

describe("bulk enable / disable", () => {
  it("asks before disabling every module, and does nothing on cancel", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: /Disable all/ }));
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText("Disable all modules?")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(h.setFlags).not.toHaveBeenCalled();
  });

  it("sends one bulk write only after the confirm action", async () => {
    h.setFlags.mockResolvedValue(undefined);
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: /Enable all/ }));
    const dialog = await screen.findByRole("alertdialog");
    expect(h.setFlags).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Enable all" }));

    await waitFor(() => expect(h.setFlags).toHaveBeenCalledTimes(1));
    const payload = h.setFlags.mock.calls[0][0];
    expect(payload.data.flags.every((f: { enabled: boolean }) => f.enabled === true)).toBe(true);
    // Phase C re-review: the switches show the saved state without waiting for realtime.
    // 024 FR-028: "Enable all" switches every module on, and never the policy switch. The policy switch
    // (clubs_may_create_leagues) is registered last, so it is the last switch rendered and must stay off.
    await waitFor(() => {
      const states = screen.getAllByRole("switch").map((s) => s.getAttribute("aria-checked"));
      expect(states.slice(0, -1).every((v) => v === "true")).toBe(true);
      expect(states[states.length - 1]).toBe("false");
    });
  });

  it("a refused bulk write leaves every switch where it was", async () => {
    h.setFlags.mockRejectedValue(new Error("Admin access required"));
    const { switches } = await renderPage();
    const before = switches.map((s) => s.getAttribute("aria-checked"));

    fireEvent.click(screen.getByRole("button", { name: /Disable all/ }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Disable all" }));

    await waitFor(() => expect(h.setFlags).toHaveBeenCalledTimes(1));
    expect(screen.getAllByRole("switch").map((s) => s.getAttribute("aria-checked"))).toEqual(before);
  });
});
