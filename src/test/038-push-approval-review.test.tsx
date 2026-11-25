import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
const action = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/push-campaign-approval.functions", () => ({ approvePushCampaign: action }));
import { PushCampaignApprovalReview } from "@/components/admin/PushCampaignApprovalReview";
const id = "00000000-0000-4000-8000-000000000003";
const preview = {
  state: "preview",
  confirm_token: "signed-preview",
  preview: {
    campaign_id: id,
    revision: 3,
    candidate_recipients: 1,
    eligible_recipients: 1,
    excluded_recipients: 0,
    activation: "enabled",
    payload: {
      title: "Training update",
      body: "See current products.",
      url: "/store",
      category: "promos",
      audience: { type: "tokens", user_ids: [id] },
      icon_url: null,
      image_url: null,
      is_test: false,
      scheduled_at: null,
    },
  },
};
beforeEach(() => action.mockReset());
afterEach(cleanup);
const open = () =>
  render(
    <PushCampaignApprovalReview
      campaignId={id}
      scheduledAt={null}
      onClose={vi.fn()}
      onConfirmed={vi.fn()}
    />,
  );
describe("push approval review", () => {
  it("separates preview from explicit exact-content approval", async () => {
    action.mockResolvedValueOnce(preview);
    open();
    const approve = await screen.findByRole("button", { name: "Approve exact push campaign" });
    expect(action).toHaveBeenCalledExactlyOnceWith({ data: { id, scheduled_at: null } });
    action.mockResolvedValueOnce({
      state: "confirmed",
      campaign_id: id,
      campaign_status: "queued",
      approved_recipients: 1,
      scheduled_at: null,
      replayed: false,
    });
    fireEvent.click(approve);
    await screen.findByText(/Approval receipt recorded/);
    expect(action.mock.calls[1][0]).toEqual({
      data: { id, scheduled_at: null, confirm_token: "signed-preview" },
    });
    expect(
      screen.getByText(/Provider acceptance and device delivery have not been read/),
    ).toBeTruthy();
  });
  it("disables approval while inactive", async () => {
    action.mockResolvedValueOnce({
      ...preview,
      preview: { ...preview.preview, activation: "disabled" },
    });
    open();
    const approve = await screen.findByRole("button", { name: "Approve exact push campaign" });
    expect((approve as HTMLButtonElement).disabled).toBe(true);
    expect(action).toHaveBeenCalledTimes(1);
  });
  it("reconciles an uncertain result using the same capability", async () => {
    action.mockResolvedValueOnce(preview);
    open();
    const approve = await screen.findByRole("button", { name: "Approve exact push campaign" });
    action.mockRejectedValueOnce(new Error("transport"));
    fireEvent.click(approve);
    // Explicit reconciliation must retain the original token.
    const retry = await screen.findByRole("button", { name: "Reconcile this approval" });
    action.mockReset().mockResolvedValueOnce({
      state: "confirmed",
      campaign_id: id,
      campaign_status: "queued",
      approved_recipients: 1,
      scheduled_at: null,
      replayed: true,
    });
    fireEvent.click(retry);
    await screen.findByText(/existing approval receipt/);
    expect(action).toHaveBeenCalledExactlyOnceWith({
      data: { id, scheduled_at: null, confirm_token: "signed-preview" },
    });
  });
  it.each([
    ["mcp_product_launch_cap_reached", "campaign limit is currently reached"],
    ["mcp_product_launch_cap_unavailable", "campaign limit could not be verified"],
    ["mcp_product_launch_source_changed", "product changed after this launch draft"],
    ["mcp_product_launch_source_invalid", "publication state, price or currency"],
    ["mcp_product_launch_draft_immutable", "draft no longer matches"],
  ])(
    "explains definite product rejection %s and retires its confirmation",
    async (code, explanation) => {
      action.mockResolvedValueOnce(preview);
      open();
      const approve = await screen.findByRole("button", { name: "Approve exact push campaign" });
      action.mockRejectedValueOnce(new Error(code));
      fireEvent.click(approve);
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain(explanation);
      expect(action).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole("button", { name: "Reconcile this approval" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Approve exact push campaign" })).toBeNull();
      expect(screen.queryByText(/Approval receipt recorded/)).toBeNull();
    },
  );
  it("explains a missing service without inventing queue success", async () => {
    action.mockRejectedValueOnce(new Error("push_approval_not_deployed"));
    open();
    await screen.findByText(/approval service has not been deployed/);
    expect(screen.queryByText(/Approval receipt recorded/)).toBeNull();
  });
});
