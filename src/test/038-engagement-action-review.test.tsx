import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const action = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/admin-user-engagement.functions", () => ({ adminUserAction: action }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ locale: "en" }) }));
import { EngagementActionReview } from "@/components/admin/EngagementActionReview";
const target = "00000000-0000-4000-8000-000000000002";
const preview = { state: "email_preview", channel: "email", confirm_token: "exact-preview", preview: { title: "An update", body: "View current products.", eligible_recipients: 1, consented_recipients: 1, daily_cap_suppressed: 0, other_suppressed: 0, scheduled_for: null, activation: "enabled" } };
beforeEach(() => action.mockReset());
afterEach(cleanup);
function open(channel: "email" | "push" | "discount") {
  return render(<EngagementActionReview userId={target} channel={channel} onClose={vi.fn()} onPendingChange={vi.fn()} />);
}
async function emailPreview() {
  action.mockResolvedValueOnce(preview);
  open("email");
  expect(action).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Email subject"), { target: { value: "An update" } });
  fireEvent.change(screen.getByLabelText("Email message"), { target: { value: "View current products." } });
  fireEvent.click(screen.getByRole("button", { name: "Preview this email" }));
  await screen.findByRole("button", { name: "Approve and queue this email" });
}
describe("engagement review flow", () => {
  it("separates exact-account preview, approval and queue receipt", async () => {
    await emailPreview();
    expect(action).toHaveBeenCalledTimes(1);
    expect(action.mock.calls[0][0].data).toEqual({ userId: target, channel: "email", title: "An update", body: "View current products.", locale: "en" });
    action.mockResolvedValueOnce({ state: "email_queued", channel: "email", campaign_id: target, status: "queued", approved_recipients: 1, scheduled_for: "2026-12-01T01:00:00Z", audit_failed: false, provider_accepted: 0, inbox_delivered: null });
    fireEvent.click(screen.getByRole("button", { name: "Approve and queue this email" }));
    await screen.findByText(/Queue receipt recorded for 1 account/);
    expect(action.mock.calls[1][0].data.confirmToken).toBe("exact-preview");
    expect(screen.getByText(/Provider acceptance and inbox delivery are not yet recorded/)).toBeTruthy();
  });
  it("invalidates approval as soon as the message changes", async () => {
    await emailPreview();
    fireEvent.change(screen.getByLabelText("Email message"), { target: { value: "Changed after review" } });
    expect(screen.queryByRole("button", { name: "Approve and queue this email" })).toBeNull();
    expect(action).toHaveBeenCalledTimes(1);
  });
  it("does not automatically retry an uncertain confirmation", async () => {
    await emailPreview();
    action.mockRejectedValueOnce(new Error("response lost"));
    fireEvent.click(screen.getByRole("button", { name: "Approve and queue this email" }));
    await screen.findByText(/Queue confirmation could not be verified/);
    expect(screen.queryByRole("button", { name: "Preview this email" })).toBeNull();
    expect(screen.getByRole("link", { name: "Review campaign receipts" })).toBeTruthy();
    expect(action).toHaveBeenCalledTimes(2);
  });
  it("shows a real reward absence without claiming a generated discount", async () => {
    action.mockResolvedValueOnce({ state: "reward_receipt", channel: "discount", reward: { status: "none", amount_cents: 0 } });
    open("discount");
    await screen.findByText(/No account-bound free-product reward is recorded/);
    expect(screen.queryByText(/VIP-|Discount .* issued/)).toBeNull();
  });
  it("hands push off to the exact UUID recipient route", async () => {
    action.mockResolvedValueOnce({ state: "review_required", channel: "push", recipient_id: target, audience: { type: "tokens", user_ids: [target] }, message: "Review the exact recipient." });
    open("push");
    const link = await screen.findByRole("link", { name: "Open exact recipient in Campaign Center" });
    expect(link.getAttribute("href")).toBe("/admin/notifications/campaigns?recipientId=" + target);
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
  });
});
