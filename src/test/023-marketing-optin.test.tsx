/**
 * Spec 023 T27 — marketing email opt-in switch on the notifications settings page.
 * Default OFF, never pre-ticked, reflects the saved value, saves through the
 * server function with the right boolean, and shows saved / error states.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";

const h = vi.hoisted(() => ({
  get: vi.fn(),
  set: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: ({
    children,
    to,
    ...props
  }: { children?: React.ReactNode; to?: string } & Record<string, unknown>) =>
    React.createElement("a", { href: to, ...props }, children),
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));
vi.mock("@/lib/email/marketing-consent.functions", () => ({
  getMyMarketingConsent: (...args: unknown[]) => h.get(...args),
  setMyMarketingConsent: (...args: unknown[]) => h.set(...args),
}));
vi.mock("@/lib/require-auth-client", () => ({ requireAuthClient: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => "user-1" }));
vi.mock("@/lib/fcm", () => ({
  requestPushPermission: vi.fn(),
  getDeviceToken: vi.fn(),
  reRegisterDevice: vi.fn(),
  unregisterDevice: vi.fn(),
}));
vi.mock("@/lib/push-test.functions", () => ({ sendTestPushToSelf: vi.fn() }));
vi.mock("@/components/notifications/PushSubscribeCard", () => ({ PushSubscribeCard: () => null }));
vi.mock("@/hooks/use-push-state", () => ({ usePushState: () => ({}) }));
vi.mock("@/components/navigation/BackButton", () => ({ BackButton: () => null }));
vi.mock("@/lib/chat-system-notif-prefs", () => ({
  useChatSystemNotifEnabled: () => false,
  setChatSystemNotifEnabled: vi.fn(),
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/i18n", async (importOriginal) => {
  // Spec 023 T20: components translate through useI18n. Give the mock the real English copy so
  // assertions keep their English text.
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) => actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

import { MarketingEmailRow } from "@/routes/settings.notifications";

const SWITCH_NAME = "Marketing emails";

function getSwitch() {
  return screen.getByRole("switch", { name: SWITCH_NAME }) as HTMLButtonElement;
}

afterEach(cleanup);
beforeEach(() => {
  h.get.mockReset();
  h.set.mockReset();
});

describe("T27 marketing email opt-in switch", () => {
  it("is OFF by default and never pre-ticked while loading or after an absent row", async () => {
    h.get.mockResolvedValue({ opted_in: false });
    render(<MarketingEmailRow />);
    expect(getSwitch().getAttribute("aria-checked")).toBe("false");
    await waitFor(() => expect(h.get).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(getSwitch().disabled).toBe(false));
    expect(getSwitch().getAttribute("aria-checked")).toBe("false");
  });

  it("states what it is and that transactional mail is always sent", async () => {
    h.get.mockResolvedValue({ opted_in: false });
    render(<MarketingEmailRow />);
    expect(
      screen.getByText(
        /news, offers and new features from ILWIR SPORTS\. Booking and payment emails are always sent\./i,
      ),
    ).toBeTruthy();
    await waitFor(() => expect(getSwitch().disabled).toBe(false));
  });

  it("reflects a saved opt-in", async () => {
    h.get.mockResolvedValue({ opted_in: true });
    render(<MarketingEmailRow />);
    await waitFor(() => expect(getSwitch().getAttribute("aria-checked")).toBe("true"));
  });

  it("turning it on calls the server function with opt_in true and shows a saved state", async () => {
    h.get.mockResolvedValue({ opted_in: false });
    h.set.mockResolvedValue({ opted_in: true });
    render(<MarketingEmailRow />);
    await waitFor(() => expect(getSwitch().disabled).toBe(false));

    fireEvent.click(getSwitch());

    await waitFor(() => expect(h.set).toHaveBeenCalledWith({ data: { opt_in: true } }));
    await waitFor(() => expect(getSwitch().getAttribute("aria-checked")).toBe("true"));
    expect(await screen.findByRole("status")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/saved/i);
  });

  it("turning it off calls the server function with opt_in false", async () => {
    h.get.mockResolvedValue({ opted_in: true });
    h.set.mockResolvedValue({ opted_in: false });
    render(<MarketingEmailRow />);
    await waitFor(() => expect(getSwitch().getAttribute("aria-checked")).toBe("true"));

    fireEvent.click(getSwitch());

    await waitFor(() => expect(h.set).toHaveBeenCalledWith({ data: { opt_in: false } }));
    await waitFor(() => expect(getSwitch().getAttribute("aria-checked")).toBe("false"));
  });

  it("a failed save reverts the switch and shows an error alert", async () => {
    h.get.mockResolvedValue({ opted_in: false });
    h.set.mockRejectedValue(new Error("MARKETING_CONSENT_WRITE_FAILED"));
    render(<MarketingEmailRow />);
    await waitFor(() => expect(getSwitch().disabled).toBe(false));

    fireEvent.click(getSwitch());

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/couldn't save/i);
    expect(getSwitch().getAttribute("aria-checked")).toBe("false");
  });

  it("a failed load shows an error and disables the switch rather than guessing", async () => {
    h.get.mockRejectedValue(new Error("MARKETING_CONSENT_READ_FAILED"));
    render(<MarketingEmailRow />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(getSwitch().disabled).toBe(true);
    expect(h.set).not.toHaveBeenCalled();
  });

  it("the control is a 44px touch target with an accessible name and description", async () => {
    h.get.mockResolvedValue({ opted_in: false });
    render(<MarketingEmailRow />);
    const sw = getSwitch();
    expect(sw.parentElement?.className).toMatch(/\bh-11\b/);
    expect(sw.parentElement?.className).toMatch(/\bw-11\b/);
    expect(sw.getAttribute("aria-describedby")).toBeTruthy();
    await waitFor(() => expect(sw.disabled).toBe(false));
  });
});
