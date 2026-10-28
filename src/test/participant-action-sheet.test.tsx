/**
 * 022 T292 / spec 007 T031 (contract C3) — every participant action persists,
 * and the same action is refused for a non-host, proven from the denied side.
 *
 * Behaviour tests on the rendered DOM with mocked server fns. Plain assertions
 * only (jest-dom matchers are not registered in this repo).
 *
 * "Survives a full reload" is pinned as: the action is a server-fn call carrying
 * the real ids (not local state), and success invalidates the dashboard query,
 * so a fresh read sees the row.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

const attendMock = vi.fn<(args: unknown) => Promise<unknown>>();
const noShowMock = vi.fn<(args: unknown) => Promise<unknown>>();
const refundMock = vi.fn<(args: unknown) => Promise<unknown>>();
const removeMock = vi.fn<(args: unknown) => Promise<unknown>>();
const navigateMock = vi.fn();

vi.mock("@tanstack/react-start", () => ({
  useServerFn: <T,>(fn: T) => fn,
}));

vi.mock("@/lib/host-ops.functions", () => ({
  markParticipantAttended: (args: unknown) => attendMock(args),
  markParticipantNoShow: (args: unknown) => noShowMock(args),
  issueManualRefund: (args: unknown) => refundMock(args),
  removeParticipant: (args: unknown) => removeMock(args),
}));

vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigateMock,
}));

vi.mock("@/components/identity/AvatarTier", () => ({
  AvatarTier: () => null,
  asDisplayTier: () => "rookie",
}));

vi.mock("sonner", () => ({
  toast: Object.assign(() => {}, { success: () => {}, error: () => {}, info: () => {} }),
}));

import { ParticipantActionSheet } from "@/components/sessions/ParticipantActionSheet";

const SESSION_ID = "33333333-3333-4333-8333-333333333333";
const PLAYER = "44444444-4444-4444-8444-444444444444";
const PARTICIPANT_ID = "55555555-5555-4555-8555-555555555555";

const PAYMENT = {
  label: "Paid",
  tone: "emerald" as const,
  status: "approved",
  method: "hitpay",
  plain: "Paid in full",
};

function renderSheet(options: { isHost?: boolean; status?: string; isFreeSession?: boolean } = {}) {
  const { isHost = true, status = "joined", isFreeSession = false } = options;
  const onSuccess = vi.fn();
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const utils = render(
    <QueryClientProvider client={qc}>
      <ParticipantActionSheet
        participant={{
          id: PARTICIPANT_ID,
          user_id: PLAYER,
          status,
          no_show: false,
          profiles: { display_name: "Aiman", username: "aiman", avatar_url: null },
        }}
        sessionId={SESSION_ID}
        isHost={isHost}
        isFreeSession={isFreeSession}
        paymentState={PAYMENT}
        attendanceChip={{ label: "Joined", cls: "" }}
        paymentChipClass=""
        open
        onOpenChange={() => {}}
        onSuccess={onSuccess}
      />
    </QueryClientProvider>,
  );
  return { ...utils, onSuccess };
}

function buttonByText(text: string): HTMLButtonElement {
  const el = screen.getByText(text, { exact: false }).closest("button");
  if (!el) throw new Error(`no button for ${text}`);
  return el as HTMLButtonElement;
}

beforeEach(() => {
  attendMock.mockReset().mockResolvedValue({ ok: true });
  noShowMock.mockReset().mockResolvedValue({ ok: true });
  refundMock.mockReset().mockResolvedValue({ ok: true });
  removeMock.mockReset().mockResolvedValue({ ok: true });
  navigateMock.mockReset();
});

afterEach(() => cleanup());

describe("ParticipantActionSheet — each action persists", () => {
  it("records a host attendance override with the real ids and a reason", async () => {
    const { onSuccess } = renderSheet();

    fireEvent.click(screen.getByTestId(`attend-cta-${PLAYER}`));
    fireEvent.change(screen.getByTestId(`attend-reason-${PLAYER}`), {
      target: { value: "QR scanner failed at the gate" },
    });
    fireEvent.click(screen.getByTestId(`attend-confirm-${PLAYER}`));

    await waitFor(() => expect(attendMock).toHaveBeenCalledTimes(1));
    expect(attendMock.mock.calls[0][0]).toEqual({
      data: { sessionId: SESSION_ID, userId: PLAYER, note: "QR scanner failed at the gate" },
    });
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });

  it("records a no-show against the session and player", async () => {
    const { onSuccess } = renderSheet();

    fireEvent.click(buttonByText("Mark no-show"));

    await waitFor(() => expect(noShowMock).toHaveBeenCalledTimes(1));
    expect(noShowMock.mock.calls[0][0]).toEqual({
      data: { sessionId: SESSION_ID, userId: PLAYER, note: undefined },
    });
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });

  it("logs a manual refund with a reason", async () => {
    const { onSuccess } = renderSheet();

    fireEvent.click(screen.getByTestId(`refund-cta-${PLAYER}`));
    fireEvent.change(screen.getByTestId(`refund-reason-${PLAYER}`), {
      target: { value: "Player double-paid" },
    });
    fireEvent.click(buttonByText("Confirm refund"));

    await waitFor(() => expect(refundMock).toHaveBeenCalledTimes(1));
    expect(refundMock.mock.calls[0][0]).toEqual({
      data: { sessionId: SESSION_ID, userId: PLAYER, reason: "Player double-paid" },
    });
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });

  it("removes the participant by participant id after confirmation", async () => {
    const { onSuccess } = renderSheet();

    fireEvent.click(buttonByText("Remove from session"));
    fireEvent.click(await screen.findByText("Remove participant"));

    await waitFor(() => expect(removeMock).toHaveBeenCalledTimes(1));
    expect(removeMock.mock.calls[0][0]).toEqual({
      data: { session_id: SESSION_ID, participant_id: PARTICIPANT_ID, note: undefined },
    });
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });
});

describe("ParticipantActionSheet — denied side (control)", () => {
  it("refuses every destructive action for a non-host and calls nothing", async () => {
    renderSheet({ isHost: false });

    const attend = screen.getByTestId(`attend-cta-${PLAYER}`) as HTMLButtonElement;
    const noshow = buttonByText("Mark no-show");
    const remove = buttonByText("Remove from session");
    const refund = screen.getByTestId(`refund-cta-${PLAYER}`) as HTMLButtonElement;

    expect(attend.disabled).toBe(true);
    expect(noshow.disabled).toBe(true);
    expect(remove.disabled).toBe(true);
    expect(refund.disabled).toBe(true);

    fireEvent.click(attend);
    fireEvent.click(noshow);
    fireEvent.click(remove);
    fireEvent.click(refund);

    expect(attendMock).not.toHaveBeenCalled();
    expect(noShowMock).not.toHaveBeenCalled();
    expect(removeMock).not.toHaveBeenCalled();
    expect(refundMock).not.toHaveBeenCalled();
  });

  it("keeps the non-destructive message and profile actions available", () => {
    renderSheet({ isHost: false });

    expect(buttonByText("Message").disabled).toBe(false);
    expect(buttonByText("View profile").disabled).toBe(false);
  });
});
