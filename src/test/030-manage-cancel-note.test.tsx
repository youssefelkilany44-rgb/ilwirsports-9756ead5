/** @vitest-environment happy-dom */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { ManageSessionSheet } from "@/components/sessions/ManageSessionSheet";
import type { SessionLite } from "@/components/sessions/manage-session-types";
import { renderInLocale } from "./support/locale-provider";

/**
 * Health-audit fix: the cancel form's squad-message box used a MESSAGE as its
 * placeholder ("Thank you brothers — we reschedule next week, in shaa Allah."),
 * which read as a prefilled value: clearing the box could not remove it, and
 * the squad received something other than the visible text. The placeholder is
 * now a hint, and these tests pin the contract: empty means no custom message,
 * and what is submitted is exactly what is visible.
 */

const mocks = vi.hoisted(() => ({
  updateSessionFields: vi.fn(),
  updateSessionSportSettings: vi.fn(),
  getSessionEditableExtras: vi.fn(),
  getSessionLineup: vi.fn(),
  getSessionPrivateLinks: vi.fn(),
  saveSessionLineupSettings: vi.fn(),
  setSessionWhatsappLink: vi.fn(),
  getSessionDeleteEligibility: vi.fn(),
  cancelSessionWithBroadcast: vi.fn(),
  noopServerFn: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
  createServerFn: () => {
    const chain = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (fn: unknown) => fn,
    };
    return chain;
  },
  createMiddleware: () => ({ server: (fn: unknown) => fn }),
}));
vi.mock("sonner", () => ({
  toast: {
    dismiss: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    message: vi.fn(),
    success: vi.fn(),
  },
}));
vi.mock("@/components/ui/ilwir", () => ({
  PremiumSheet: ({ children, open }: { children: React.ReactNode; open: boolean }) =>
    open ? (
      <div role="dialog" aria-label="Manage session">
        {children}
      </div>
    ) : null,
  PremiumButton: ({
    children,
    variant: _variant,
    size: _size,
    loading: _loading,
    ...props
  }: any) => <button {...props}>{children}</button>,
}));
vi.mock("@/components/sessions/SportSettingsPanel", () => ({ SportSettingsPanel: () => null }));
vi.mock("@/components/sessions/SessionVenueField", () => ({ SessionVenueField: () => null }));
vi.mock("@/components/sessions/SessionLinkEditor", () => ({ SessionLinkEditor: () => null }));
vi.mock("@/lib/venue-display", () => ({
  resolveVenueCity: () => ({ city: null, source: null }),
}));
vi.mock("@/lib/session-manage.functions", () => ({
  updateSessionFields: mocks.updateSessionFields,
  cancelSessionWithBroadcast: mocks.cancelSessionWithBroadcast,
  toggleSessionJoinLock: mocks.noopServerFn,
  getSessionChangeHistory: mocks.noopServerFn,
  sendSessionPlayerUpdate: mocks.noopServerFn,
  updateSessionAccess: mocks.noopServerFn,
  getSessionEditableExtras: mocks.getSessionEditableExtras,
  getHostPostableClubs: mocks.noopServerFn,
  updateSessionPaymentQr: mocks.noopServerFn,
  updateSessionClub: mocks.noopServerFn,
  getSessionDeleteEligibility: mocks.getSessionDeleteEligibility,
  deleteSessionForever: mocks.noopServerFn,
}));
vi.mock("@/lib/sessions.functions", () => ({
  updateSessionPrivacy: mocks.noopServerFn,
  updateSessionSportSettings: mocks.updateSessionSportSettings,
}));
vi.mock("@/lib/lineup/lineup.functions", () => ({
  getSessionLineup: mocks.getSessionLineup,
  getSessionPrivateLinks: mocks.getSessionPrivateLinks,
  saveSessionLineupSettings: mocks.saveSessionLineupSettings,
  setSessionWhatsappLink: mocks.setSessionWhatsappLink,
}));
vi.mock("@/hooks/use-user-id", () => ({
  useAuthReady: () => ({ user: null, isReady: false }),
}));
vi.mock("@/lib/current-user", () => ({
  currentUserId: vi.fn(async () => null),
  currentSession: vi.fn(async () => null),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: { refreshSession: vi.fn() } },
}));
vi.mock("@/lib/debug/manage-session-log", () => ({
  logManageSession: vi.fn(),
  installManageSessionHydrationProbe: vi.fn(),
}));

const SESSION: SessionLite = {
  id: "session-cancel-note",
  title: "Futsal training",
  description: null,
  start_at: "2026-10-28T10:00:00.000Z",
  end_at: null,
  venue_name: null,
  venue_address: null,
  venue_type: "outdoor",
  capacity: 28,
  fee_cents: 0,
  currency: "MYR",
  min_skill: null,
  status: "scheduled",
  sport_name: "Futsal",
};

function renderCancelView() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  renderInLocale(
    <QueryClientProvider client={queryClient}>
      <ManageSessionSheet open onClose={vi.fn()} session={SESSION} focusView="cancel" />
    </QueryClientProvider>,
    "en",
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.getSessionEditableExtras.mockResolvedValue({
    game_template: null,
    play_format: "5v5",
    min_games_per_team: null,
    include_host: true,
    sport_settings: {},
  });
  mocks.getSessionLineup.mockResolvedValue({ lineup: { enabled: false } });
  mocks.getSessionPrivateLinks.mockResolvedValue({ ok: true, whatsappUrl: null });
  mocks.getSessionDeleteEligibility.mockResolvedValue({ deletable: false });
  mocks.noopServerFn.mockResolvedValue({ entries: [] });
  mocks.cancelSessionWithBroadcast.mockResolvedValue({ ok: true });
});

afterEach(() => {
  cleanup();
});

async function confirmAndSubmit() {
  fireEvent.click(screen.getByRole("checkbox"));
  const submit = screen
    .getAllByRole("button", { name: "Cancel session" })
    .find((b) => !(b as HTMLButtonElement).disabled)!;
  fireEvent.click(submit);
  await waitFor(() => expect(mocks.cancelSessionWithBroadcast).toHaveBeenCalledTimes(1));
  const call = mocks.cancelSessionWithBroadcast.mock.calls[0][0] as {
    data: { session_id: string; reason: string; note?: string };
  };
  return call.data;
}

describe("ManageSessionSheet CancelView — squad message", () => {
  it("starts empty, and the placeholder is a hint, not a sendable message", async () => {
    renderCancelView();
    const box = (await screen.findByRole("textbox")) as HTMLTextAreaElement;
    expect(box.value).toBe("");
    expect(box.placeholder).toMatch(/^optional:/i);
    expect(box.placeholder).not.toContain("Thank you brothers");
  });

  it("submits exactly the visible text as the squad message", async () => {
    renderCancelView();
    const box = (await screen.findByRole("textbox")) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "Game off, sorry brothers - pitch is flooded." } });
    const data = await confirmAndSubmit();
    expect(data.session_id).toBe(SESSION.id);
    expect(data.note).toBe(box.value);
    expect(data.note).toBe("Game off, sorry brothers - pitch is flooded.");
  });

  it("clearing the box sends no custom message", async () => {
    renderCancelView();
    const box = (await screen.findByRole("textbox")) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "we reschedule next week" } });
    fireEvent.change(box, { target: { value: "" } });
    expect(box.value).toBe("");
    const data = await confirmAndSubmit();
    expect(data.note).toBeUndefined();
  });

  it("whitespace-only counts as empty and sends no custom message", async () => {
    renderCancelView();
    const box = (await screen.findByRole("textbox")) as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: "   " } });
    const data = await confirmAndSubmit();
    expect(data.note).toBeUndefined();
  });
});
