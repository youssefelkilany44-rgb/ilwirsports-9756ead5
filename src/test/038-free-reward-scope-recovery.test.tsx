// @vitest-environment happy-dom
// The real editor, service, schemas and HMAC helper run together. Only the
// authenticated transport boundary, staff guard and database are local fakes.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "@testing-library/jest-dom/vitest";
const h = vi.hoisted(() => ({
  admin: vi.fn(),
  read: vi.fn(),
  rpc: vi.fn(),
  auditRead: vi.fn(),
  readPolicy: vi.fn(),
  write: vi.fn(),
  resolve: vi.fn(),
  products: vi.fn(),
  collections: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store/free-reward.functions", () => ({
  getFreeProductRewardPolicy: h.readPolicy,
  manageFreeProductRewardPolicy: h.write,
  resolveFreeProductRewardScope: h.resolve,
}));
vi.mock("@/lib/admin.functions", () => ({ listProducts: h.products }));
vi.mock("@/lib/store-admin.functions", () => ({ listCollections: h.collections }));
vi.mock("@/lib/staff-guard.server", () => ({ assertAdmin: h.admin }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table === "commerce_free_reward_policies")
        return { select: () => ({ eq: () => ({ maybeSingle: h.read }) }) };
      if (table !== "store_audit_log") throw new Error("unexpected table");
      const filters: Record<string, string> = {};
      const query = {
        eq: (column: string, value: string) => {
          filters[column] = value;
          return query;
        },
        maybeSingle: () => h.auditRead(filters),
      };
      return { select: () => query };
    },
    rpc: h.rpc,
  },
}));
import { FreeRewardControls } from "@/routes/admin.store.products/-free-reward-controls";
import {
  getFreeRewardPolicy,
  manageFreeRewardPolicy,
  resolveFreeRewardScope,
} from "@/lib/store/free-reward-policy.server";
import { CONFIRM_TOKEN_TTL_MS } from "@/lib/mcp/tools/_confirm-token";
import type { FreeRewardPolicy, FreeRewardPolicyRecord } from "@/lib/store/free-reward-policy";
import {
  approvedPolicy,
  policyRecord,
  resolution,
  SOURCE,
  ACTOR,
  PRODUCT,
  COLLECTION,
  OTHER_SOURCE,
  AUDIT,
  NEXT_REVISION,
} from "./fixtures/free-reward-scope";

type ConfigureArgs = {
  p_actor: string;
  p_source: string;
  p_expected: string | null;
  p_policy: FreeRewardPolicy;
  p_key: string;
};
type Audit = {
  id: string;
  actor: string;
  entity_id: string;
  action: string;
  entity: string;
  idempotency_key: string;
  omni_product_request: {
    source_product_id: string;
    expected_revision: string | null;
    policy: FreeRewardPolicy;
  };
  after: FreeRewardPolicyRecord;
};
const clients: QueryClient[] = [];
const audits = new Map<string, Audit>();
let stored: FreeRewardPolicyRecord;
let now: number;
let dropResponse: "before commit" | "after commit" | null;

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
async function prepareApproval() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  clients.push(client);
  render(
    <QueryClientProvider client={client}>
      <FreeRewardControls productId={SOURCE} />
    </QueryClientProvider>,
  );
  await click(screen.getByRole("button", { name: "Free-to-paid reward +" }));
  await enter(await screen.findByLabelText(/^Approved unit cost for Training shirt/), "900");
  await click(screen.getByRole("button", { name: "Preview policy" }));
  await enter(
    await screen.findByLabelText("Type APPROVE REWARD COSTS to confirm"),
    "APPROVE REWARD COSTS",
  );
}

beforeEach(() => {
  now = 1800000000000;
  vi.spyOn(Date, "now").mockImplementation(() => now);
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "local-reward-scope-recovery-test-only");
  stored = policyRecord();
  audits.clear();
  dropResponse = null;
  h.admin.mockReset().mockResolvedValue(["admin"]);
  h.read.mockReset().mockImplementation(async () => ({ data: stored, error: null }));
  h.auditRead.mockReset().mockImplementation(async (filters: Record<string, string>) => ({
    data: audits.get(filters.idempotency_key) ?? null,
    error: null,
  }));
  h.rpc.mockReset().mockImplementation(async (name: string, raw: unknown) => {
    if (name === "resolve_commerce_free_reward_scope_v1")
      return { data: resolution(), error: null };
    if (name !== "configure_commerce_free_reward_v1") throw new Error("unexpected RPC");
    const args = raw as ConfigureArgs;
    if (dropResponse === "before commit") {
      dropResponse = null;
      throw new Error("connection failed before commit");
    }
    if (stored.revision !== args.p_expected)
      return { data: null, error: { message: "FREE_REWARD_STALE_POLICY" } };
    stored = {
      ...args.p_policy,
      scope: args.p_policy.scope ?? null,
      source_product_id: SOURCE,
      revision: NEXT_REVISION,
      updated_by: ACTOR,
      updated_at: "2026-11-25T09:00:00.000Z",
    };
    const key = `free-reward-policy:v1:${args.p_key}`;
    audits.set(key, {
      id: AUDIT,
      actor: args.p_actor,
      entity_id: args.p_source,
      action: "mcp.admin_set_free_product_reward",
      entity: "commerce_free_reward_policies",
      idempotency_key: key,
      omni_product_request: {
        source_product_id: args.p_source,
        expected_revision: args.p_expected,
        policy: args.p_policy,
      },
      after: stored,
    });
    if (dropResponse === "after commit") {
      dropResponse = null;
      throw new Error("response lost after commit");
    }
    return { data: { audit_id: AUDIT, policy: stored, replayed: false }, error: null };
  });
  h.readPolicy.mockReset().mockImplementation(({ data }) => getFreeRewardPolicy(ACTOR, data));
  h.write.mockReset().mockImplementation(({ data }) => manageFreeRewardPolicy(ACTOR, data));
  h.resolve.mockReset().mockImplementation(({ data }) => resolveFreeRewardScope(ACTOR, data));
  h.products.mockReset().mockResolvedValue([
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
  ]);
  h.collections
    .mockReset()
    .mockResolvedValue([
      { id: COLLECTION, title: "Training essentials", status: "draft", draft_of: null },
    ]);
});
afterEach(() => {
  cleanup();
  for (const client of clients.splice(0)) client.clear();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("expired reward approval reconciliation through the real editor and service", () => {
  it.each(["verified", "superseded", "unavailable"] as const)(
    "recovers a committed lost response after expiry and reports %s read-back without another write",
    async (readBack) => {
      await prepareApproval();
      dropResponse = "after commit";
      await click(screen.getByRole("button", { name: "Confirm policy" }));
      await screen.findByRole("button", { name: "Retry exact approval" });
      const original = h.write.mock.calls[1][0];
      expect(original.data.confirm_token).toMatch(/^v2\./);
      expect(audits.size).toBe(1);
      expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
      await click(screen.getByRole("button", { name: "Free-to-paid reward -" }));
      await click(screen.getByRole("button", { name: "Free-to-paid reward +" }));
      now += CONFIRM_TOKEN_TTL_MS + 1;
      if (readBack === "superseded")
        stored = { ...stored, revision: OTHER_SOURCE, cost_evidence: "Later owner approval" };
      if (readBack === "unavailable")
        h.read.mockRejectedValueOnce(new Error("current policy unavailable"));
      h.rpc.mockClear();
      expect(h.write).toHaveBeenCalledTimes(2);
      await click(screen.getByRole("button", { name: "Retry exact approval" }));
      await screen.findByText(
        new RegExp(`Audit ${AUDIT}.*original approval replayed.*read-back ${readBack}`),
      );
      expect(h.write).toHaveBeenCalledTimes(3);
      expect(h.write.mock.calls[2][0]).toEqual(original);
      expect(h.auditRead).toHaveBeenCalledTimes(1);
      expect(h.rpc).not.toHaveBeenCalled();
      expect(audits.size).toBe(1);
      expect(
        screen.queryByRole("button", { name: "Retry exact approval" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByLabelText("Type APPROVE REWARD COSTS to confirm"),
      ).not.toBeInTheDocument();
      if (readBack !== "verified")
        expect(screen.getByRole("button", { name: "Load saved policy" })).toBeEnabled();
    },
  );

  it("allows a fresh review after a first expired attempt with no receipt and makes zero configuration calls", async () => {
    await prepareApproval();
    now += CONFIRM_TOKEN_TTL_MS + 1;
    h.rpc.mockClear();
    await click(screen.getByRole("button", { name: "Confirm policy" }));
    await screen.findByText(/This approval expired/);
    expect(h.auditRead).toHaveBeenCalledTimes(1);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(audits.size).toBe(0);
    expect(screen.queryByRole("button", { name: "Confirm policy" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview policy" })).toBeEnabled();
    expect(await screen.findByLabelText(/^Approved unit cost for Training shirt/)).toHaveValue(900);
    expect(stored).toEqual(policyRecord(approvedPolicy()));
  });

  it("does not turn an expired absent receipt into a new approval after an earlier unknown outcome", async () => {
    await prepareApproval();
    dropResponse = "before commit";
    await click(screen.getByRole("button", { name: "Confirm policy" }));
    await screen.findByRole("button", { name: "Retry exact approval" });
    const original = h.write.mock.calls[1][0];
    now += CONFIRM_TOKEN_TTL_MS + 1;
    h.rpc.mockClear();
    await click(screen.getByRole("button", { name: "Retry exact approval" }));
    await screen.findByText(/This approval expired.*An earlier confirmation may have committed/);
    expect(h.write.mock.calls[2][0]).toEqual(original);
    expect(h.auditRead).toHaveBeenCalledTimes(1);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(audits.size).toBe(0);
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Retry exact approval" })).toBeEnabled(),
    );
    expect(screen.queryByRole("button", { name: "Preview policy" })).not.toBeInTheDocument();
  });
});
