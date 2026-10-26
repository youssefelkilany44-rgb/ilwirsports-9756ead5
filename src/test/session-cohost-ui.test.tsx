/**
 * SB-C — CoHostSection behaviour (session settings co-host grant/revoke).
 *
 * Behaviour tests on the rendered DOM with mocked server fns. Plain assertions
 * only (jest-dom matchers are not registered in this repo).
 */
import { describe, expect, it, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const listMock = vi.fn<(...a: unknown[]) => Promise<unknown>>();
const grantMock = vi.fn<(...a: unknown[]) => Promise<unknown>>();
const revokeMock = vi.fn<(...a: unknown[]) => Promise<unknown>>();

vi.mock("@tanstack/react-start", () => ({
  useServerFn: <T,>(fn: T) => fn,
}));
vi.mock("@/lib/session-cohosts.functions", () => ({
  listSessionCoHosts: (...a: unknown[]) => listMock(...a),
}));
vi.mock("@/lib/sessions.functions", () => ({
  grantSessionCoHost: (...a: unknown[]) => grantMock(...a),
  revokeSessionCoHost: (...a: unknown[]) => revokeMock(...a),
}));
vi.mock("@/components/identity/PlayerChip", () => ({
  PlayerChip: () => null,
}));
vi.mock("sonner", () => ({
  toast: Object.assign(() => {}, { success: () => {}, error: () => {} }),
}));

import { CoHostSection } from "@/components/sessions/CoHostSection";
import { LocaleStoreProvider } from "@/lib/i18n";

const SESSION_ID = "33333333-3333-4333-8333-333333333333";
const CO = "44444444-4444-4444-8444-444444444444";
const PLAYER = "55555555-5555-4555-8555-555555555555";

function renderSection(isHost = true) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <LocaleStoreProvider initial="en">
      <QueryClientProvider client={qc}>
        <CoHostSection sessionId={SESSION_ID} isHost={isHost} />
      </QueryClientProvider>
    </LocaleStoreProvider>,
  );
}

beforeEach(() => {
  listMock.mockReset();
  grantMock.mockReset();
  revokeMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("SB-C — CoHostSection", () => {
  it("sb-c-ui-nonhost-renders-nothing: a non-host never sees or fetches the co-host panel", () => {
    const { container } = renderSection(false);
    expect(container.textContent).toBe("");
    expect(listMock).not.toHaveBeenCalled();
  });

  it("sb-c-ui-loading-state: shows a polite loading status while the list is pending", () => {
    listMock.mockReturnValue(new Promise(() => {}));
    renderSection(true);
    const status = screen.getByText(/Loading co-hosts/);
    expect(status.closest("[role='status']")).toBeTruthy();
  });

  it("sb-c-ui-empty-states: no co-hosts and no candidates show the empty copy", async () => {
    listMock.mockResolvedValue({ coHosts: [], candidates: [] });
    renderSection(true);
    await waitFor(() =>
      expect(
        screen.getByText("No co-hosts yet. Add a joined player below to share check-in duty."),
      ).toBeTruthy(),
    );
    expect(
      screen.getByText("Only joined or attended players can be added as co-hosts."),
    ).toBeTruthy();
  });

  it("sb-c-ui-error-retry: a failed load shows the error copy and a retry button that refetches", async () => {
    listMock.mockRejectedValueOnce(new Error("network down"));
    listMock.mockResolvedValueOnce({ coHosts: [], candidates: [] });
    renderSection(true);
    await waitFor(() => expect(screen.getByText("We could not load co-hosts")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(
        screen.getByText("No co-hosts yet. Add a joined player below to share check-in duty."),
      ).toBeTruthy(),
    );
    expect(listMock).toHaveBeenCalledTimes(2);
  });

  it("sb-c-ui-refusal-visible: a FORBIDDEN load shows the host-only refusal, not a retry", async () => {
    listMock.mockRejectedValue(new Error("FORBIDDEN: Only the session host can manage co-hosts."));
    renderSection(true);
    await waitFor(() =>
      expect(screen.getByText("Only the session host can manage co-hosts.")).toBeTruthy(),
    );
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("sb-c-ui-revoke-confirm-gate: revoke asks first; cancelling never calls the server", async () => {
    listMock.mockResolvedValue({
      coHosts: [{ user_id: CO, display_name: "Co", avatar_url: null }],
      candidates: [],
    });
    renderSection(true);
    const removeBtn = await screen.findByRole("button", { name: /Remove co-host: Co/ });
    fireEvent.click(removeBtn);
    expect(screen.getByText("Remove this co-host?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(revokeMock).not.toHaveBeenCalled();
  });

  it("sb-c-ui-revoke-confirmed: confirming revoke calls the server with session and target", async () => {
    listMock.mockResolvedValue({
      coHosts: [{ user_id: CO, display_name: "Co", avatar_url: null }],
      candidates: [],
    });
    revokeMock.mockResolvedValue({ success: true });
    renderSection(true);
    fireEvent.click(await screen.findByRole("button", { name: /Remove co-host: Co/ }));
    fireEvent.click(screen.getByRole("button", { name: "Yes, remove" }));
    await waitFor(() => expect(revokeMock).toHaveBeenCalledTimes(1));
    expect(revokeMock.mock.calls[0][0]).toEqual({
      data: { sessionId: SESSION_ID, targetUserId: CO },
    });
  });

  it("sb-c-ui-grant-picker: a candidate is granted through the server fn with the target id", async () => {
    listMock.mockResolvedValue({
      coHosts: [],
      candidates: [{ user_id: PLAYER, display_name: "Ali", avatar_url: null }],
    });
    grantMock.mockResolvedValue({ success: true });
    renderSection(true);
    fireEvent.click(await screen.findByRole("button", { name: /Add as co-host: Ali/ }));
    await waitFor(() => expect(grantMock).toHaveBeenCalledTimes(1));
    expect(grantMock.mock.calls[0][0]).toEqual({
      data: { sessionId: SESSION_ID, targetUserId: PLAYER },
    });
  });

  it("sb-c-ui-refusal-on-action: a FORBIDDEN grant is shown as the refusal copy in the live region", async () => {
    listMock.mockResolvedValue({
      coHosts: [],
      candidates: [{ user_id: PLAYER, display_name: "Ali", avatar_url: null }],
    });
    grantMock.mockRejectedValue(
      new Error("FORBIDDEN: Only the session host can grant co-host permissions."),
    );
    renderSection(true);
    fireEvent.click(await screen.findByRole("button", { name: /Add as co-host: Ali/ }));
    await waitFor(() =>
      expect(
        screen.getAllByText("Only the session host can manage co-hosts.").length,
      ).toBeGreaterThan(0),
    );
  });

  it("sb-c-ui-no-extra-powers-copy: only check-in is described; no other co-host ability is promised", async () => {
    listMock.mockResolvedValue({ coHosts: [], candidates: [] });
    const { container } = renderSection(true);
    await waitFor(() => expect(container.textContent).toContain("attendance scanner"));
    const text = container.textContent ?? "";
    for (const forbidden of ["refund", "delete", "payment", "ownership", "transfer"]) {
      expect(text.toLowerCase()).not.toContain(forbidden);
    }
  });
});
