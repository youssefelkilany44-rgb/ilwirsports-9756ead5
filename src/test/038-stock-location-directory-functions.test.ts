// Invoke the real validator/handler/service through a captured Start builder.
// JSON round trips prove the explicit data contract, not framework auth itself.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONFIRM_TOKEN_TTL_MS, fingerprintConfirmState } from "@/lib/mcp/tools/_confirm-token";
import {
  stockLocationManageFunctionResultSchema,
  type StockLocationManageInput,
} from "@/lib/store/stock-location-contract";

type Definition = {
  options: unknown;
  middleware: unknown[];
  validate: (raw: unknown) => unknown;
  handler: (args: { data: unknown; context: { userId: string } }) => Promise<unknown>;
};
const state = vi.hoisted(() => ({
  rpc: vi.fn(),
  staff: vi.fn(),
  auth: { name: "verified-auth-middleware-fixture" },
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: (options: unknown) => {
    let middleware: unknown[] = [];
    let validate: (raw: unknown) => unknown = (raw) => raw;
    const builder = {
      middleware: (items: unknown[]) => {
        middleware = items;
        return builder;
      },
      inputValidator: (validator: (raw: unknown) => unknown) => {
        validate = validator;
        return builder;
      },
      handler: (handler: Definition["handler"]): Definition => ({
        options,
        middleware,
        validate,
        handler,
      }),
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: state.auth }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: state.rpc } }));
vi.mock("@/lib/staff-guard.server", () => ({
  assertStaff: state.staff,
  STORE_WRITE_ROLES: ["admin", "store_manager"],
  StaffAccessError: class extends Error {},
}));
import { StaffAccessError } from "@/lib/staff-guard.server";
import { listStockLocations, manageStockLocations } from "@/lib/store/stock-location.functions";

const list = listStockLocations as unknown as Definition;
const manage = manageStockLocations as unknown as Definition;
const actor = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
const now = "2026-11-25T02:30:00.000+00:00";
const previewInput = {
  mode: "preview",
  request: { operation: "create", code: "kl-room", name: "Kuala Lumpur room" },
} as const;
const invoke = (raw: unknown) =>
  manage.handler({ data: manage.validate(raw), context: { userId: actor } });
const serialize = (value: unknown) =>
  stockLocationManageFunctionResultSchema.parse(JSON.parse(JSON.stringify(value)));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(now));
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "stock-location-function-unit-key-only");
  state.staff.mockReset().mockResolvedValue(["store_manager"]);
  state.rpc
    .mockReset()
    .mockResolvedValue({ data: { schema_version: 1, location: null }, error: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function approval(): Promise<Extract<StockLocationManageInput, { mode: "confirm" }>> {
  const preview = serialize(await invoke(previewInput));
  if (preview.mode !== "preview") throw new Error("Expected an actual signed preview");
  return {
    mode: "confirm",
    request: preview.request,
    confirmation_token: preview.confirmation_token,
  };
}

describe("stock-location function refusal data contract", () => {
  it("retains verified middleware, bounded GET and context-derived actor binding", async () => {
    expect(list.options).toEqual({ method: "GET" });
    expect(manage.options).toEqual({ method: "POST" });
    expect(list.middleware).toEqual([state.auth]);
    expect(manage.middleware).toEqual([state.auth]);
    const page = {
      schema_version: 1,
      coverage: "location_directory_only",
      items: [],
      complete: true,
      next_cursor: null,
    };
    state.rpc.mockResolvedValueOnce({ data: page, error: null });
    await expect(
      list.handler({ data: list.validate({}), context: { userId: actor } }),
    ).resolves.toEqual(page);
    expect(state.rpc.mock.calls[0]).toEqual([
      "store_list_stock_locations_v1",
      { p_actor: actor, p_include_inactive: false, p_after_id: null, p_limit: 50 },
    ]);
  });

  it("serializes invalid raw requests as not-applied refusals without submitting a directory RPC", async () => {
    for (const input of [
      { ...previewInput, actor_id: id },
      { mode: "confirm", request: { ...previewInput.request, expected: null } },
    ]) {
      expect(serialize(await invoke(input))).toMatchObject({
        mode: "refused",
        attempt_outcome: "not_applied",
        error: { code: "invalid_input" },
      });
    }
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it("keeps preview and confirmed success DTOs unchanged through a JSON round trip", async () => {
    const input = await approval();
    const key = fingerprintConfirmState([
      "store_manage_stock_locations",
      actor,
      input.confirmation_token.split(".")[1],
    ]);
    const result = {
      schema_version: 1,
      changed: true,
      already_applied: false,
      receipt: {
        receipt_id: "33333333-3333-4333-8333-333333333333",
        actor_id: actor,
        operation_key: key,
        location_id: id,
        request: input.request,
        before: null,
        after: {
          id,
          code: "kl-room",
          name: "Kuala Lumpur room",
          is_active: true,
          version: "1",
          created_at: now,
          updated_at: now,
        },
        recorded_at: now,
      },
    };
    state.rpc.mockResolvedValueOnce({ data: result, error: null });
    expect(serialize(await invoke(input))).toEqual({ mode: "confirmed", result });
  });

  it("returns a first known stale PostgreSQL refusal as explicit data without raw diagnostics", async () => {
    const input = await approval();
    state.rpc.mockResolvedValueOnce({
      data: null,
      error: { code: "40001", message: "STOCK_LOCATION_STALE_PREVIEW", details: "PRIVATE_DETAIL" },
    });
    const refusal = serialize(await invoke(input));
    expect(refusal).toMatchObject({
      mode: "refused",
      attempt_outcome: "not_applied",
      error: { code: "confirmation_stale" },
    });
    expect(JSON.stringify(refusal)).not.toContain("PRIVATE_DETAIL");
  });

  it("returns a first expired approval as an explicit refusal without any confirm RPC", async () => {
    const input = await approval();
    vi.setSystemTime(new Date(Date.parse(now) + CONFIRM_TOKEN_TTL_MS));
    expect(serialize(await invoke(input))).toMatchObject({
      mode: "refused",
      attempt_outcome: "not_applied",
      error: { code: "confirmation_stale" },
    });
    expect(state.rpc).toHaveBeenCalledTimes(1);
  });

  it("returns an authenticated first role refusal as data without relying on serialized Error properties", async () => {
    const input = await approval();
    state.staff.mockRejectedValueOnce(new StaffAccessError());
    const refusal = serialize(await invoke(input));
    expect(refusal).toMatchObject({
      mode: "refused",
      attempt_outcome: "not_applied",
      error: { code: "forbidden" },
    });
    expect(refusal).not.toBeInstanceOf(Error);
    expect(state.rpc).toHaveBeenCalledTimes(1);
  });

  it.each([
    { message: "STOCK_LOCATION_STALE_PREVIEW", code: "P0001" },
    { message: "gateway: STOCK_LOCATION_STALE_PREVIEW", code: "40001" },
    { message: "PRIVATE_PROVIDER", attemptOutcome: "not_applied", code: "confirmation_stale" },
  ])("does not serialize a forged or opaque RPC error as a refusal %#", async (error) => {
    const input = await approval();
    state.rpc.mockResolvedValueOnce({ data: null, error });
    const unknown = invoke(input);
    await expect(unknown).rejects.toThrow("outcome could not be verified");
    await expect(unknown).rejects.not.toThrow("PRIVATE_PROVIDER");
  });

  it("keeps a thrown provider imitation and a malformed committed receipt unverified", async () => {
    const input = await approval();
    state.rpc.mockRejectedValueOnce(
      Object.assign(new Error("STOCK_LOCATION_STALE_PREVIEW"), {
        code: "40001",
        attemptOutcome: "not_applied",
      }),
    );
    await expect(invoke(input)).rejects.toThrow("outcome could not be verified");
    state.rpc.mockResolvedValueOnce({
      data: { schema_version: 1, changed: true, already_applied: false, receipt: null },
      error: null,
    });
    await expect(invoke(input)).rejects.toThrow("outcome could not be verified");
  });

  it("labels only the current expired retry as refused after a prior unknown response", async () => {
    const input = await approval();
    state.rpc.mockRejectedValueOnce(new Error("lost response"));
    await expect(invoke(input)).rejects.toThrow("outcome could not be verified");
    vi.setSystemTime(new Date(Date.parse(now) + CONFIRM_TOKEN_TTL_MS));
    const refusal = serialize(await invoke(input));
    expect(refusal).toMatchObject({ mode: "refused", attempt_outcome: "not_applied" });
    if (refusal.mode !== "refused") throw new Error("Expected the current retry refusal");
    expect(refusal.error.message).toContain("earlier unknown outcome remains unresolved");
    expect(state.rpc).toHaveBeenCalledTimes(2);
  });
});
