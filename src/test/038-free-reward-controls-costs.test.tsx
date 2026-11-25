// @vitest-environment happy-dom
/**
 * Real reward editor, policy schema and React Query client. Only authenticated
 * server-function transport is mocked; no source-text or SQL-string assertions.
 * Install with the paired editor proposal before running in the Agent02 lane.
 */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@testing-library/jest-dom/vitest";
import { FreeRewardControls } from "@/routes/admin.store.products/-free-reward-controls";
import type { FreeRewardPolicy, FreeRewardPolicyResult } from "@/lib/store/free-reward-policy";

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

const SOURCE = "11111111-1111-4111-8111-111111111111";
const OTHER_SOURCE = "22222222-2222-4222-8222-222222222222";
const TARGET = "33333333-3333-4333-8333-333333333333";
const REVISION = "44444444-4444-4444-8444-444444444444";
const AUDIT = "55555555-5555-4555-8555-555555555555";
const ACTOR = "66666666-6666-4666-8666-666666666666";
const NEXT_REVISION = "77777777-7777-4777-8777-777777777777";
const TOKEN = "opaque-cost-approval-token";
const WARNING =
  "Policy changes, including disabling, apply to future grants only. Issued grants keep their original discount, expiry, eligible variants, approved costs and retained margin terms.";
const clients: QueryClient[] = [];

function policy(overrides: Partial<FreeRewardPolicy> = {}): FreeRewardPolicy {
  return {
    enabled: true,
    percent: 5,
    expiry_days: 21,
    currency: "MYR",
    min_margin_bps: 1000,
    targets: [{ variant_id: TARGET, unit_cost_cents: 875 }],
    cost_evidence: "Owner-approved supplier invoice 1234",
    ...overrides,
  };
}

function record(source = SOURCE, overrides: Partial<FreeRewardPolicy> = {}) {
  return {
    ...policy(overrides),
    scope: null,
    source_product_id: source,
    revision: REVISION,
    updated_by: ACTOR,
    updated_at: "2026-11-25T00:00:00.000Z",
  };
}

function preview(proposed: FreeRewardPolicy, source = SOURCE): FreeRewardPolicyResult {
  return {
    state: "preview",
    current: record(source),
    proposed,
    expected_revision: REVISION,
    confirm_token: TOKEN,
    warning: WARNING,
  };
}

function confirmed(proposed: FreeRewardPolicy, source = SOURCE): FreeRewardPolicyResult {
  return {
    state: "confirmed",
    audit_id: AUDIT,
    replayed: false,
    read_back: "verified",
    policy: { ...record(source, proposed), revision: NEXT_REVISION },
  };
}

function mount(sources = [SOURCE]) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      {sources.map((source, index) => (
        <section key={source} aria-label={`Reward source ${index + 1}`}>
          <FreeRewardControls productId={source} />
        </section>
      ))}
    </QueryClientProvider>,
  );
  return sources.map((_, index) =>
    within(screen.getByRole("region", { name: `Reward source ${index + 1}` })),
  );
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

async function open(scope: ReturnType<typeof within>) {
  await click(scope.getByRole("button", { name: "Free-to-paid reward +" }));
  await scope.findByLabelText("Cost evidence / approved calculation reference");
}

beforeEach(() => {
  transport.resolve.mockReset();
  transport.products.mockReset().mockResolvedValue([]);
  transport.collections.mockReset().mockResolvedValue([]);
  transport.read.mockReset().mockImplementation(async ({ data }) => record(data.source_product_id));
  transport.write.mockReset().mockRejectedValue(new Error("Unexpected reward policy command"));
});

afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
});

describe("unknown versus explicitly approved zero costs", () => {
  it("adds a blank unknown cost and blocks only policy review without switching the policy off", async () => {
    transport.read.mockResolvedValue(null);
    const [scope] = mount();
    await open(scope);
    await click(scope.getByRole("checkbox", { name: "Enable for future eligible free claims" }));
    await click(scope.getByRole("button", { name: "Add target variant" }));
    await enter(scope.getByLabelText("Target paid variant ID"), TARGET);

    const cost = scope.getByLabelText("Approved unit cost in cents");
    expect(cost).toHaveValue(null);
    expect(cost).toHaveAttribute("aria-invalid", "true");
    expect(scope.getByRole("alert")).toHaveTextContent(
      "Enter an approved unit cost for every target",
    );
    expect(scope.getByRole("alert")).toHaveTextContent(
      "Enter 0 only when the verified cost is zero",
    );
    expect(
      scope.getByRole("checkbox", { name: "Enable for future eligible free claims" }),
    ).toBeChecked();
    expect(scope.getByRole("button", { name: "Remove target" })).toBeEnabled();
    expect(scope.getByLabelText("Target paid variant ID")).toBeEnabled();
    expect(scope.getByRole("button", { name: "Preview policy" })).toBeDisabled();
    await click(scope.getByRole("button", { name: "Preview policy" }));
    expect(transport.write).not.toHaveBeenCalled();
    expect(scope.queryByRole("button", { name: "Confirm policy" })).not.toBeInTheDocument();
  });

  it("keeps a cleared cost blank across closing and reopening instead of restoring zero or saved cost", async () => {
    const [scope] = mount();
    await open(scope);
    expect(scope.getByLabelText("Approved unit cost in cents")).toHaveValue(875);
    await enter(scope.getByLabelText("Approved unit cost in cents"), "");
    expect(scope.getByLabelText("Approved unit cost in cents")).toHaveValue(null);
    expect(scope.getByRole("button", { name: "Preview policy" })).toBeDisabled();

    await click(scope.getByRole("button", { name: "Free-to-paid reward -" }));
    expect(scope.queryByLabelText("Approved unit cost in cents")).not.toBeInTheDocument();
    await open(scope);
    expect(scope.getByLabelText("Approved unit cost in cents")).toHaveValue(null);
    expect(scope.getByRole("button", { name: "Preview policy" })).toBeDisabled();
    expect(
      scope.getByRole("checkbox", { name: "Enable for future eligible free claims" }),
    ).toBeChecked();
    expect(transport.write).not.toHaveBeenCalled();
  });

  it("preserves a saved explicit zero as a known cost", async () => {
    transport.read.mockResolvedValue(
      record(SOURCE, { targets: [{ variant_id: TARGET, unit_cost_cents: 0 }] }),
    );
    const [scope] = mount();
    await open(scope);
    expect(scope.getByLabelText("Approved unit cost in cents")).toHaveValue(0);
    expect(scope.getByLabelText("Approved unit cost in cents")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
    expect(scope.queryByRole("alert")).not.toBeInTheDocument();
    expect(transport.write).not.toHaveBeenCalled();
  });

  it("previews and approves an explicitly entered zero while retaining the owner approval requirement", async () => {
    const zeroCost = policy({ targets: [{ variant_id: TARGET, unit_cost_cents: 0 }] });
    transport.read.mockResolvedValue(record(SOURCE, { enabled: false, targets: [] }));
    transport.write
      .mockResolvedValueOnce(preview(zeroCost))
      .mockResolvedValueOnce(confirmed(zeroCost));
    const [scope] = mount();
    await open(scope);
    await click(scope.getByRole("checkbox", { name: "Enable for future eligible free claims" }));
    await click(scope.getByRole("button", { name: "Add target variant" }));
    await enter(scope.getByLabelText("Target paid variant ID"), TARGET);
    expect(scope.getByLabelText("Approved unit cost in cents")).toHaveValue(null);
    await enter(scope.getByLabelText("Approved unit cost in cents"), "0");
    expect(scope.getByLabelText("Approved unit cost in cents")).toHaveValue(0);
    expect(scope.getByRole("button", { name: "Preview policy" })).toBeEnabled();
    await click(scope.getByRole("button", { name: "Preview policy" }));

    expect(await scope.findByRole("button", { name: "Confirm policy" })).toBeDisabled();
    expect(transport.write).toHaveBeenNthCalledWith(1, {
      data: { source_product_id: SOURCE, policy: zeroCost },
    });
    await enter(scope.getByLabelText("Type APPROVE REWARD COSTS to confirm"), "APPROVE");
    expect(scope.getByRole("button", { name: "Confirm policy" })).toBeDisabled();
    await enter(
      scope.getByLabelText("Type APPROVE REWARD COSTS to confirm"),
      "APPROVE REWARD COSTS",
    );
    expect(scope.getByRole("button", { name: "Confirm policy" })).toBeEnabled();
    await click(scope.getByRole("button", { name: "Confirm policy" }));
    await waitFor(() => expect(transport.write).toHaveBeenCalledTimes(2));
    expect(transport.write).toHaveBeenNthCalledWith(2, {
      data: {
        source_product_id: SOURCE,
        policy: zeroCost,
        expected_revision: REVISION,
        confirm_token: TOKEN,
        approval: "APPROVE REWARD COSTS",
      },
    });
  });

  it("clearing a reviewed cost after cancelling makes the old approval unavailable", async () => {
    const revised = policy({ targets: [{ variant_id: TARGET, unit_cost_cents: 900 }] });
    transport.write.mockResolvedValueOnce(preview(revised));
    const [scope] = mount();
    await open(scope);
    await enter(scope.getByLabelText("Approved unit cost in cents"), "900");
    await click(scope.getByRole("button", { name: "Preview policy" }));
    await scope.findByRole("button", { name: "Confirm policy" });
    await enter(
      scope.getByLabelText("Type APPROVE REWARD COSTS to confirm"),
      "APPROVE REWARD COSTS",
    );
    await click(scope.getByRole("button", { name: "Cancel" }));
    await enter(scope.getByLabelText("Approved unit cost in cents"), "");
    expect(scope.getByLabelText("Approved unit cost in cents")).toHaveValue(null);
    expect(scope.getByRole("button", { name: "Preview policy" })).toBeDisabled();
    expect(scope.queryByRole("button", { name: "Confirm policy" })).not.toBeInTheDocument();
    expect(scope.queryByLabelText("Type APPROVE REWARD COSTS to confirm")).not.toBeInTheDocument();
    expect(transport.write).toHaveBeenCalledTimes(1);
  });

  it("an unknown cost in one policy does not block another policy's preview or approval", async () => {
    const otherPolicy = policy({ targets: [{ variant_id: TARGET, unit_cost_cents: 0 }] });
    transport.write
      .mockResolvedValueOnce(preview(otherPolicy, OTHER_SOURCE))
      .mockResolvedValueOnce(confirmed(otherPolicy, OTHER_SOURCE));
    const [first, second] = mount([SOURCE, OTHER_SOURCE]);
    await open(first);
    await open(second);
    await enter(first.getByLabelText("Approved unit cost in cents"), "");
    expect(first.getByRole("button", { name: "Preview policy" })).toBeDisabled();
    await enter(second.getByLabelText("Approved unit cost in cents"), "0");
    expect(second.getByRole("button", { name: "Preview policy" })).toBeEnabled();
    await click(second.getByRole("button", { name: "Preview policy" }));
    await second.findByLabelText("Type APPROVE REWARD COSTS to confirm");
    await enter(
      second.getByLabelText("Type APPROVE REWARD COSTS to confirm"),
      "APPROVE REWARD COSTS",
    );
    expect(second.getByRole("button", { name: "Confirm policy" })).toBeEnabled();
    await click(second.getByRole("button", { name: "Confirm policy" }));
    await waitFor(() => expect(transport.write).toHaveBeenCalledTimes(2));
    expect(transport.write.mock.calls.map(([request]) => request.data.source_product_id)).toEqual([
      OTHER_SOURCE,
      OTHER_SOURCE,
    ]);
    expect(first.getByLabelText("Approved unit cost in cents")).toHaveValue(null);
    expect(first.getByRole("button", { name: "Preview policy" })).toBeDisabled();
  });

  it("explains that edits and disabling affect future grants while issued terms stay fixed", async () => {
    const [scope] = mount();
    await open(scope);
    expect(scope.getByText(/Policy changes apply to future grants only/)).toHaveTextContent(
      "Issued grants keep their original discount, expiry, eligible variants, approved costs and retained margin terms.",
    );
    expect(scope.getByText(/Policy changes apply to future grants only/)).toHaveTextContent(
      "Disabling stops future grants without changing issued terms.",
    );
    expect(transport.write).not.toHaveBeenCalled();
  });
});
