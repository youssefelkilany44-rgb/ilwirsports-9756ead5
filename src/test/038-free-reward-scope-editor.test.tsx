// @vitest-environment happy-dom
// Exercise the real editor, schemas and QueryClient. Only authenticated server
// transport is mocked; the SQL authority has its own native regression proposal.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@testing-library/jest-dom/vitest";
const transport = vi.hoisted(() => ({
  read: vi.fn(),
  write: vi.fn(),
  resolve: vi.fn(),
  products: vi.fn(),
  collections: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store/free-reward.functions", () => ({
  getFreeProductRewardPolicy: transport.read,
  manageFreeProductRewardPolicy: transport.write,
  resolveFreeProductRewardScope: transport.resolve,
}));
vi.mock("@/lib/admin.functions", () => ({ listProducts: transport.products }));
vi.mock("@/lib/store-admin.functions", () => ({ listCollections: transport.collections }));
import { FreeRewardControls } from "@/routes/admin.store.products/-free-reward-controls";
import { FreeRewardError } from "@/lib/store/free-reward-errors";
import type { FreeRewardPolicy, FreeRewardPolicyResult } from "@/lib/store/free-reward-policy";
import {
  approvedPolicy,
  policyRecord,
  resolution,
  resolvedTarget,
  SOURCE,
  OTHER_SOURCE,
  PRODUCT,
  OTHER_PRODUCT,
  COLLECTION,
  VARIANT,
  OTHER_VARIANT,
  REVISION,
  NEXT_REVISION,
  AUDIT,
  TOKEN,
} from "./fixtures/free-reward-scope";

const clients: QueryClient[] = [];
const warning =
  "Eligible items are fixed when this policy is approved. Issued rewards retain their original scope and costs.";
function preview(policy: FreeRewardPolicy): FreeRewardPolicyResult {
  return {
    state: "preview",
    current: policyRecord(),
    proposed: policy,
    expected_revision: REVISION,
    confirm_token: TOKEN,
    warning,
  };
}
function confirmed(
  policy: FreeRewardPolicy,
  readBack: "verified" | "superseded" | "unavailable" = "verified",
): FreeRewardPolicyResult {
  return {
    state: "confirmed",
    audit_id: AUDIT,
    policy: { ...policyRecord(policy), revision: NEXT_REVISION },
    replayed: false,
    read_back: readBack,
  };
}
function mount(source = SOURCE) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  const tree = (id: string) => (
    <QueryClientProvider client={client}>
      <FreeRewardControls productId={id} />
    </QueryClientProvider>
  );
  const view = render(tree(source));
  return { client, changeProduct: (id: string) => view.rerender(tree(id)) };
}
async function click(element: HTMLElement) {
  await act(async () => {
    fireEvent.click(element);
  });
}
async function enter(element: HTMLElement, value: string) {
  await act(async () => {
    fireEvent.change(element, { target: { value } });
  });
}
async function open() {
  await click(screen.getByRole("button", { name: "Free-to-paid reward +" }));
  await screen.findByLabelText("Cost evidence / approved calculation reference");
}
async function scopeCost() {
  return screen.findByLabelText(/^Approved unit cost for Training shirt/);
}
async function editAndPreview() {
  await enter(await scopeCost(), "900");
  await click(screen.getByRole("button", { name: "Preview policy" }));
  await screen.findByRole("button", { name: "Confirm policy" });
}
async function approve() {
  await enter(
    screen.getByLabelText("Type APPROVE REWARD COSTS to confirm"),
    "APPROVE REWARD COSTS",
  );
}

beforeEach(() => {
  transport.read
    .mockReset()
    .mockImplementation(async ({ data }) => policyRecord(approvedPolicy(), data.source_product_id));
  transport.write
    .mockReset()
    .mockImplementation(async ({ data }) =>
      data.confirm_token ? confirmed(data.policy) : preview(data.policy),
    );
  transport.resolve.mockReset().mockResolvedValue(resolution());
  transport.products.mockReset().mockResolvedValue([
    {
      id: PRODUCT,
      title: "Training shirt",
      currency: "MYR",
      status: "draft",
      draft_of: null,
      billing_model: "one_time",
      product_kind: "physical",
      price_cents: 5900,
    },
    {
      id: OTHER_PRODUCT,
      title: "Training guide",
      currency: "MYR",
      status: "published",
      draft_of: null,
      billing_model: "one_time",
      product_kind: "digital_download",
      price_cents: 2900,
    },
  ]);
  transport.collections.mockReset().mockResolvedValue([
    {
      id: COLLECTION,
      title: "Training essentials",
      slug: "training-essentials",
      status: "draft",
      draft_of: PRODUCT,
    },
  ]);
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
});

describe("reward scope editor", () => {
  it("chooses real products/collections, resolves their complete overlap once, keeps costs blank and requires exact owner approval", async () => {
    const legacy = approvedPolicy({ enabled: false, targets: [] });
    delete legacy.scope;
    transport.read.mockResolvedValue(policyRecord(legacy));
    mount();
    await open();
    expect(transport.products).not.toHaveBeenCalled();
    await enter(screen.getByLabelText("Selection method"), "scope");
    await screen.findByRole("option", { name: "Training shirt · MYR · draft" });
    await screen.findByRole("option", { name: "Training essentials · draft · revision draft" });
    await enter(screen.getByLabelText("Add eligible product"), PRODUCT);
    await enter(screen.getByLabelText("Add eligible collection"), COLLECTION);
    await click(screen.getByRole("button", { name: "Resolve eligible variants" }));
    const cost = await screen.findByLabelText(
      "Approved unit cost for Training shirt · M · Black (cents)",
    );
    expect(transport.resolve).toHaveBeenCalledWith({
      data: {
        source_product_id: SOURCE,
        currency: "MYR",
        scope: { version: 1, product_ids: [PRODUCT], collection_ids: [COLLECTION] },
      },
    });
    expect(screen.getAllByRole("group", { name: /Reward target/ })).toHaveLength(1);
    expect(cost).toHaveValue(null);
    expect(screen.getByText(/Resolved: 1 of 50 eligible variants/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview policy" })).toBeDisabled();
    expect(transport.write).not.toHaveBeenCalled();
    await enter(cost, "0");
    await click(screen.getByRole("checkbox", { name: "Enable for future eligible free claims" }));
    await click(screen.getByRole("button", { name: "Preview policy" }));
    expect(await screen.findByRole("button", { name: "Confirm policy" })).toBeDisabled();
    const proposed = approvedPolicy({ targets: [{ variant_id: VARIANT, unit_cost_cents: 0 }] });
    expect(transport.write).toHaveBeenNthCalledWith(1, {
      data: { source_product_id: SOURCE, policy: proposed },
    });
    expect(screen.getByText("Cost evidence: Owner-approved invoice 1234")).toBeInTheDocument();
    expect(screen.getByText(`Saved revision: ${REVISION}`)).toBeInTheDocument();
    await approve();
    await click(screen.getByRole("button", { name: "Confirm policy" }));
    expect(transport.write).toHaveBeenNthCalledWith(2, {
      data: {
        source_product_id: SOURCE,
        policy: proposed,
        expected_revision: REVISION,
        confirm_token: TOKEN,
        approval: "APPROVE REWARD COSTS",
      },
    });
  });

  it("preserves an explicit zero only for the same variant and original product, leaving new and reparented costs unknown", async () => {
    transport.read.mockResolvedValue(
      policyRecord(approvedPolicy({ targets: [{ variant_id: VARIANT, unit_cost_cents: 0 }] })),
    );
    transport.resolve.mockResolvedValueOnce(
      resolution(
        [resolvedTarget(), resolvedTarget({ variant_id: OTHER_VARIANT, variant_size: "L" })],
        undefined,
        "b".repeat(64),
      ),
    );
    mount();
    await open();
    await click(screen.getByRole("button", { name: "Refresh eligible variants" }));
    const costs = await screen.findAllByLabelText(/^Approved unit cost for Training shirt/);
    expect(costs).toHaveLength(2);
    expect(costs[0]).toHaveValue(0);
    expect(costs[1]).toHaveValue(null);
    expect(screen.getByRole("button", { name: "Preview policy" })).toBeDisabled();
    transport.resolve.mockResolvedValueOnce(
      resolution(
        [resolvedTarget({ product_id: OTHER_PRODUCT, product_title: "Training guide" })],
        undefined,
        "c".repeat(64),
      ),
    );
    await click(screen.getByRole("button", { name: "Refresh eligible variants" }));
    expect(await screen.findByLabelText(/^Approved unit cost for Training guide/)).toHaveValue(
      null,
    );
    expect(transport.write).not.toHaveBeenCalled();
  });

  it("disables using the unchanged saved scope/costs even when a refresh has unknown new members, while cancel preserves the local draft", async () => {
    const original = approvedPolicy({
      targets: [{ variant_id: VARIANT, unit_cost_cents: 0 }],
      cost_evidence: "  approved supplier invoice  ",
    });
    transport.read.mockResolvedValue(policyRecord(original));
    transport.resolve.mockResolvedValue(
      resolution(
        [resolvedTarget(), resolvedTarget({ variant_id: OTHER_VARIANT, variant_size: "L" })],
        undefined,
        "b".repeat(64),
      ),
    );
    mount();
    await open();
    await click(screen.getByRole("button", { name: "Refresh eligible variants" }));
    await screen.findByLabelText("Approved unit cost for Training shirt · L · Black (cents)");
    expect(screen.getByRole("button", { name: "Preview policy" })).toBeDisabled();
    await click(screen.getByRole("button", { name: "Review stopping future rewards" }));
    await screen.findByRole("button", { name: "Confirm policy" });
    expect(transport.write).toHaveBeenNthCalledWith(1, {
      data: { source_product_id: SOURCE, policy: { ...original, enabled: false } },
    });
    expect(transport.resolve).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Type APPROVE REWARD COSTS to confirm")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm policy" })).toBeEnabled();
    expect(
      screen.getByLabelText("Approved unit cost for Training shirt · L · Black (cents)"),
    ).toHaveAccessibleDescription(/Your unsaved draft has costs that still need review/);
    await click(screen.getByRole("button", { name: "Cancel" }));
    expect(
      screen.getByLabelText("Approved unit cost for Training shirt · L · Black (cents)"),
    ).toHaveValue(null);
    await click(screen.getByRole("button", { name: "Review stopping future rewards" }));
    await screen.findByRole("button", { name: "Confirm policy" });
    await click(screen.getByRole("button", { name: "Confirm policy" }));
    expect(transport.write).toHaveBeenLastCalledWith({
      data: {
        source_product_id: SOURCE,
        policy: { ...original, enabled: false },
        expected_revision: REVISION,
        confirm_token: TOKEN,
      },
    });
    expect(transport.resolve).toHaveBeenCalledTimes(1);
  });

  it("preserves a saved scope on ordinary edits and never offers an implicit legacy downgrade", async () => {
    mount();
    await open();
    expect(screen.getByRole("option", { name: "Explicit variants (legacy)" })).toBeDisabled();
    await enter(screen.getByLabelText("Expiry (days)"), "30");
    await click(screen.getByRole("button", { name: "Preview policy" }));
    await screen.findByRole("button", { name: "Confirm policy" });
    expect(transport.write.mock.calls[0][0].data.policy).toEqual(
      approvedPolicy({ expiry_days: 30 }),
    );
    expect(transport.resolve).not.toHaveBeenCalled();
    await click(screen.getByRole("button", { name: "Cancel" }));
    await enter(screen.getByLabelText("Currency"), "SGD");
    expect(screen.getByRole("button", { name: "Preview policy" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Confirm policy" })).not.toBeInTheDocument();
  });

  it.each([
    "FREE_REWARD_SCOPE_TARGET_LIMIT",
    "FREE_REWARD_SCOPE_COLLECTION_UNAVAILABLE",
    "FREE_REWARD_SCOPE_CATALOG_BUSY",
  ])("keeps the draft and refuses a partial approval after %s", async (code) => {
    mount();
    await open();
    await enter(await scopeCost(), "0");
    transport.resolve.mockRejectedValueOnce(new FreeRewardError(code));
    await click(screen.getByRole("button", { name: "Refresh eligible variants" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Refresh eligible variants" })).toBeEnabled(),
    );
    expect(await scopeCost()).toHaveValue(0);
    expect(screen.getByRole("button", { name: "Preview policy" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Confirm policy" })).not.toBeInTheDocument();
    expect(transport.write).not.toHaveBeenCalled();
  });

  it("rejects an incomplete resolver envelope instead of labelling it a complete scope", async () => {
    mount();
    await open();
    transport.resolve.mockResolvedValueOnce({ ...resolution(), targets: [] });
    await click(screen.getByRole("button", { name: "Refresh eligible variants" }));
    await screen.findByText(/The complete eligible scope could not be read/);
    expect(screen.getByRole("button", { name: "Preview policy" })).toBeDisabled();
    expect(transport.write).not.toHaveBeenCalled();
  });

  it("clears a refused stale approval, retains entered costs and requires an explicit fresh resolution", async () => {
    mount();
    await open();
    await editAndPreview();
    await approve();
    transport.write.mockRejectedValueOnce(new FreeRewardError("FREE_REWARD_SCOPE_STALE"));
    await click(screen.getByRole("button", { name: "Confirm policy" }));
    await screen.findByText(/Eligible items changed after resolution/);
    expect(await scopeCost()).toHaveValue(900);
    expect(screen.queryByRole("button", { name: "Confirm policy" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview policy" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Refresh eligible variants" })).toBeEnabled();
    expect(transport.resolve).not.toHaveBeenCalled();
    expect(transport.write).toHaveBeenCalledTimes(2);
  });

  it("keeps a stale-policy draft until the owner explicitly loads the latest saved terms without another write", async () => {
    mount();
    await open();
    await editAndPreview();
    await approve();
    transport.write.mockRejectedValueOnce(new FreeRewardError("FREE_REWARD_STALE_POLICY"));
    await click(screen.getByRole("button", { name: "Confirm policy" }));
    await screen.findByText(/The saved reward policy changed after this preview/);
    expect(await scopeCost()).toHaveValue(900);
    expect(await scopeCost()).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Confirm policy" })).not.toBeInTheDocument();
    expect(transport.read).toHaveBeenCalledTimes(1);
    expect(
      screen.getByText(/Loading the current saved policy replaces unsaved edits/),
    ).toBeInTheDocument();
    transport.read.mockResolvedValueOnce({
      ...policyRecord(
        approvedPolicy({ targets: [{ variant_id: VARIANT, unit_cost_cents: 1200 }] }),
      ),
      revision: NEXT_REVISION,
    });
    await click(screen.getByRole("button", { name: "Load saved policy" }));
    await screen.findByText(/Loaded the current saved policy/);
    expect(await scopeCost()).toHaveValue(1200);
    expect(await scopeCost()).toBeEnabled();
    expect(screen.getByRole("button", { name: "Preview policy" })).toBeDisabled();
    expect(transport.read).toHaveBeenCalledTimes(2);
    expect(transport.write).toHaveBeenCalledTimes(2);
    expect(transport.resolve).not.toHaveBeenCalled();
  });

  it("retains the same exact approval across a lost response and a close/reopen, with no new automatic approval", async () => {
    mount();
    await open();
    await editAndPreview();
    await approve();
    transport.write.mockRejectedValueOnce(
      new FreeRewardError("FREE_REWARD_CONFIRMATION_UNCERTAIN"),
    );
    await click(screen.getByRole("button", { name: "Confirm policy" }));
    await screen.findByRole("button", { name: "Retry exact approval" });
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(await scopeCost()).toBeDisabled();
    await click(screen.getByRole("button", { name: "Free-to-paid reward -" }));
    await open();
    expect(screen.getByRole("button", { name: "Retry exact approval" })).toBeEnabled();
    expect(transport.write).toHaveBeenCalledTimes(2);
    await click(screen.getByRole("button", { name: "Retry exact approval" }));
    await waitFor(() => expect(transport.write).toHaveBeenCalledTimes(3));
    expect(transport.write.mock.calls[2][0]).toEqual(transport.write.mock.calls[1][0]);
    expect(transport.resolve).not.toHaveBeenCalled();
  });

  it.each(["malformed receipt", "unexpected preview"])(
    "does not turn a confirmation response containing %s into permission to prepare a new approval",
    async (responseKind) => {
      mount();
      await open();
      await editAndPreview();
      await approve();
      transport.write.mockResolvedValueOnce(
        responseKind === "malformed receipt"
          ? { state: "confirmed", audit_id: AUDIT }
          : preview(approvedPolicy()),
      );
      await click(screen.getByRole("button", { name: "Confirm policy" }));
      await screen.findByRole("button", { name: "Retry exact approval" });
      expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
      expect(transport.write).toHaveBeenCalledTimes(2);
    },
  );

  it.each(["unavailable", "superseded"] as const)(
    "reports committed %s read-back truthfully and does not make another write",
    async (readBack) => {
      mount();
      await open();
      await editAndPreview();
      await approve();
      transport.write.mockImplementationOnce(async ({ data }) => confirmed(data.policy, readBack));
      await click(screen.getByRole("button", { name: "Confirm policy" }));
      await screen.findByText(new RegExp(`Audit ${AUDIT}.*read-back ${readBack}`));
      expect(screen.getByRole("button", { name: "Preview policy" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Load saved policy" })).toBeEnabled();
      expect(screen.queryByRole("button", { name: "Confirm policy" })).not.toBeInTheDocument();
      expect(transport.write).toHaveBeenCalledTimes(2);
    },
  );

  it("blocks double confirmation and cancellation while the exact approval is pending", async () => {
    let finish!: (value: FreeRewardPolicyResult) => void;
    mount();
    await open();
    await editAndPreview();
    await approve();
    transport.write.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    await click(screen.getByRole("button", { name: "Confirm policy" }));
    const pending = await screen.findByRole("button", { name: "Confirming policy..." });
    expect(pending).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await click(pending);
    expect(transport.write).toHaveBeenCalledTimes(2);
    await act(async () => {
      finish(
        confirmed(approvedPolicy({ targets: [{ variant_id: VARIANT, unit_cost_cents: 900 }] })),
      );
    });
  });

  it("starts fresh when the embedded control receives another productId instead of leaking a previous token or edit", async () => {
    const view = mount();
    await open();
    await editAndPreview();
    await approve();
    const legacy = approvedPolicy({
      enabled: false,
      targets: [{ variant_id: OTHER_VARIANT, unit_cost_cents: 650 }],
    });
    delete legacy.scope;
    transport.read.mockImplementation(async ({ data }) =>
      policyRecord(legacy, data.source_product_id),
    );
    await act(async () => {
      view.changeProduct(OTHER_SOURCE);
    });
    expect(screen.queryByRole("button", { name: "Confirm policy" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Type APPROVE REWARD COSTS to confirm")).not.toBeInTheDocument();
    await open();
    expect(screen.getByLabelText("Approved unit cost in cents")).toHaveValue(650);
    expect(screen.getByRole("button", { name: "Preview policy" })).toBeDisabled();
    expect(transport.read).toHaveBeenLastCalledWith({ data: { source_product_id: OTHER_SOURCE } });
    expect(transport.write).toHaveBeenCalledTimes(1);
    expect(transport.write.mock.calls[0][0].data.source_product_id).toBe(SOURCE);
  });

  it("does not fetch catalog choices or resolve private scope when the admin policy read is denied", async () => {
    transport.read.mockRejectedValue(new Error("Staff access required"));
    mount();
    await click(screen.getByRole("button", { name: "Free-to-paid reward +" }));
    await screen.findByRole("alert");
    expect(transport.products).not.toHaveBeenCalled();
    expect(transport.collections).not.toHaveBeenCalled();
    expect(transport.resolve).not.toHaveBeenCalled();
    expect(transport.write).not.toHaveBeenCalled();
  });
});
