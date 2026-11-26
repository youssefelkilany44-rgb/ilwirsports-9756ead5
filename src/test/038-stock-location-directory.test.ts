import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  StockLocation,
  StockLocationConfirmResult,
  StockLocationManageInput,
  StockLocationMutationRequest,
} from "@/lib/store/stock-location-contract";
import {
  CONFIRM_TOKEN_TTL_MS,
  fingerprintConfirmState,
  issueConfirmToken,
} from "@/lib/mcp/tools/_confirm-token";

const state = vi.hoisted(() => ({ rpc: vi.fn(), staff: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: state.rpc } }));
vi.mock("@/lib/staff-guard.server", () => ({
  assertStaff: state.staff,
  STORE_WRITE_ROLES: ["admin", "store_manager"],
  StaffAccessError: class extends Error {},
}));
import { StaffAccessError } from "@/lib/staff-guard.server";
import { listStockLocations, manageStockLocation } from "@/lib/store/stock-location.server";

const actor = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const receiptId = "44444444-4444-4444-8444-444444444444";
const now = "2026-11-25T02:30:00.000+00:00";
const original: StockLocation = {
  id,
  code: "kl-room",
  name: "Kuala Lumpur room",
  is_active: true,
  version: "9007199254740993",
  created_at: "2026-11-24T09:00:00.000+00:00",
  updated_at: "2026-11-25T02:00:00.000+00:00",
};
const created: StockLocation = { ...original, version: "1", created_at: now, updated_at: now };
const createPreview = {
  mode: "preview",
  request: { operation: "create", code: original.code, name: original.name },
} as const;
const createRequest = { ...createPreview.request, expected: null };
const editPreview = {
  mode: "preview",
  request: { operation: "edit", location_id: id, name: "Team equipment room" },
} as const;
const emptyPage = {
  schema_version: 1,
  coverage: "location_directory_only",
  items: [],
  complete: true,
  next_cursor: null,
};
type Confirmation = Extract<StockLocationManageInput, { mode: "confirm" }>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(now));
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "stock-location-unit-signing-key-only");
  state.staff.mockReset().mockResolvedValue(["store_manager"]);
  state.rpc
    .mockReset()
    .mockResolvedValue({ data: { schema_version: 1, location: null }, error: null });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function approval(
  input: unknown = createPreview,
  location: StockLocation | null = null,
): Promise<Confirmation> {
  state.rpc.mockResolvedValueOnce({ data: { schema_version: 1, location }, error: null });
  const result = await manageStockLocation(actor, input);
  if (result.mode !== "preview") throw new Error("Expected an actual HMAC preview");
  return {
    mode: "confirm",
    request: result.request,
    confirmation_token: result.confirmation_token,
  };
}
function keyFor(input: Confirmation) {
  return fingerprintConfirmState([
    "store_manage_stock_locations",
    actor,
    input.confirmation_token.split(".")[1],
  ]);
}
function receipt(
  request: StockLocationMutationRequest,
  key: string,
  after: StockLocation,
  replayed = false,
): StockLocationConfirmResult {
  return {
    schema_version: 1,
    changed: !replayed,
    already_applied: replayed,
    receipt: {
      receipt_id: receiptId,
      actor_id: actor,
      operation_key: key,
      location_id: after.id,
      request,
      before: request.expected,
      after,
      recorded_at: after.updated_at,
    },
  };
}

describe("stock-location shared service and real confirmation helper", () => {
  it("reads verified absence before signing a create and never mutates on preview", async () => {
    const input = await approval();
    expect(input.request).toEqual(createRequest);
    expect(input.confirmation_token).toMatch(/^v2\./);
    expect(state.staff).toHaveBeenCalledWith(actor, ["admin", "store_manager"]);
    expect(state.rpc.mock.calls).toEqual([
      [
        "store_stock_location_snapshot_v1",
        { p_actor: actor, p_location_id: null, p_code: "kl-room" },
      ],
    ]);
  });

  it("confirms exactly the approved create and returns its durable original ID on replay without reading current state", async () => {
    const input = await approval();
    const key = keyFor(input);
    const first = receipt(input.request, key, created);
    const replay = receipt(input.request, key, created, true);
    state.rpc
      .mockResolvedValueOnce({ data: first, error: null })
      .mockResolvedValueOnce({ data: replay, error: null });
    await expect(manageStockLocation(actor, input)).resolves.toEqual({
      mode: "confirmed",
      result: first,
    });
    await expect(manageStockLocation(actor, input)).resolves.toEqual({
      mode: "confirmed",
      result: replay,
    });
    const exactCall = [
      "store_confirm_stock_location_v1",
      { p_actor: actor, p_request: createRequest, p_key: key },
    ];
    expect(state.rpc.mock.calls.slice(1)).toEqual([exactCall, exactCall]);
    expect(replay.receipt.after).toEqual(created);
    expect(state.staff).toHaveBeenCalledTimes(3);
  });

  it.each([
    {
      label: "edit",
      operation: "edit",
      before: original,
      name: "Team equipment room",
      after: {
        ...original,
        name: "Team equipment room",
        version: "9007199254740994",
        updated_at: now,
      },
    },
    {
      label: "deactivate",
      operation: "deactivate",
      before: original,
      after: { ...original, is_active: false, version: "9007199254740994", updated_at: now },
    },
    {
      label: "reactivate",
      operation: "reactivate",
      before: { ...original, is_active: false },
      after: { ...original, version: "9007199254740994", updated_at: now },
    },
    {
      label: "edit inactive",
      operation: "edit",
      before: { ...original, is_active: false },
      name: "Team equipment room",
      after: {
        ...original,
        is_active: false,
        name: "Team equipment room",
        version: "9007199254740994",
        updated_at: now,
      },
    },
  ])(
    "confirms $label using the full snapshot and exact bigint increment",
    async ({ operation, before, name, after }) => {
      const request = { operation, location_id: id, ...(name === undefined ? {} : { name }) };
      const input = await approval({ mode: "preview", request }, before);
      const result = receipt(input.request, keyFor(input), after);
      state.rpc.mockResolvedValueOnce({ data: result, error: null });
      await expect(manageStockLocation(actor, input)).resolves.toEqual({
        mode: "confirmed",
        result,
      });
      expect(state.rpc.mock.calls[0]).toEqual([
        "store_stock_location_snapshot_v1",
        { p_actor: actor, p_location_id: id, p_code: null },
      ]);
      expect(state.rpc.mock.calls[1]).toEqual([
        "store_confirm_stock_location_v1",
        { p_actor: actor, p_request: { ...request, expected: before }, p_key: keyFor(input) },
      ]);
      expect(state.rpc).toHaveBeenCalledTimes(2);
    },
  );

  it("retries a lost confirmation response with the identical key and original receipt", async () => {
    const input = await approval();
    const originalReceipt = receipt(input.request, keyFor(input), created, true);
    state.rpc.mockRejectedValueOnce(new Error("PRIVATE_PROVIDER_CONNECTION_DROPPED"));
    const lost = manageStockLocation(actor, input);
    await expect(lost).rejects.toMatchObject({
      code: "backend_unavailable",
      attemptOutcome: "unverified",
    });
    await expect(lost).rejects.not.toThrow("PRIVATE_PROVIDER");
    state.rpc.mockResolvedValueOnce({ data: originalReceipt, error: null });
    await expect(manageStockLocation(actor, input)).resolves.toEqual({
      mode: "confirmed",
      result: originalReceipt,
    });
    expect(state.rpc.mock.calls[1]).toEqual(state.rpc.mock.calls[2]);
    expect(state.rpc).toHaveBeenCalledTimes(3);
  });

  it("rejects changed actor, code, name, action, snapshot, timestamp and cross-tool proof before confirmation SQL", async () => {
    const create = await approval();
    const edit = await approval(editPreview, original);
    const crossTool = issueConfirmToken({
      actorId: actor,
      tool: "store_adjust_inventory",
      target: "stock_location:code:kl-room",
      fingerprint: create.confirmation_token.split(".")[4],
    });
    const altered: Array<[string, unknown]> = [
      [other, create],
      [actor, { ...create, request: { ...create.request, code: "other-room" } }],
      [actor, { ...create, request: { ...create.request, name: "Unapproved name" } }],
      [actor, { ...create, confirmation_token: crossTool }],
      [
        actor,
        { ...edit, request: { operation: "deactivate", location_id: id, expected: original } },
      ],
      [
        actor,
        {
          ...edit,
          request: { ...edit.request, expected: { ...original, name: "Altered snapshot" } },
        },
      ],
      [
        actor,
        { ...edit, request: { ...edit.request, expected: { ...original, code: "other-code" } } },
      ],
      [
        actor,
        {
          ...edit,
          request: { ...edit.request, expected: { ...original, version: "9007199254740994" } },
        },
      ],
      [
        actor,
        { ...edit, request: { ...edit.request, expected: { ...original, is_active: false } } },
      ],
      [
        actor,
        {
          ...edit,
          request: {
            ...edit.request,
            expected: { ...original, updated_at: "2026-11-25T02:00:00.000Z" },
          },
        },
      ],
      [
        actor,
        {
          ...edit,
          request: { ...edit.request, location_id: other, expected: { ...original, id: other } },
        },
      ],
    ];
    for (const [who, input] of altered)
      await expect(manageStockLocation(who, input)).rejects.toMatchObject({
        code: "confirmation_stale",
        attemptOutcome: "not_applied",
      });
    expect(state.rpc).toHaveBeenCalledTimes(2);
  });

  it("recovers only existing exact receipts after expiry and never submits a mutation", async () => {
    const input=await approval();
    state.rpc.mockRejectedValueOnce(new Error("lost response"));
    await expect(manageStockLocation(actor,input)).rejects.toMatchObject({code:"backend_unavailable"});
    vi.setSystemTime(new Date(Date.parse(now)+CONFIRM_TOKEN_TTL_MS));
    state.rpc.mockResolvedValueOnce({data:null,error:null});
    await expect(manageStockLocation(actor,input)).rejects.toMatchObject({code:"backend_unavailable",attemptOutcome:"unverified"});
    const replay=receipt(input.request,keyFor(input),created,true);
    state.rpc.mockResolvedValueOnce({data:replay,error:null});
    await expect(manageStockLocation(actor,input)).resolves.toEqual({mode:"confirmed",result:replay});
    expect(state.rpc.mock.calls.slice(2).map(([name])=>name)).toEqual(["store_recover_stock_location_receipt_v1","store_recover_stock_location_receipt_v1"]);
    await expect(manageStockLocation(other,input)).rejects.toMatchObject({code:"confirmation_stale"});
    expect(state.rpc).toHaveBeenCalledTimes(4);
  });

  it("fails closed without exposing signing configuration when the confirmation key is unavailable", async () => {
    const input = await approval();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const confirm = manageStockLocation(actor, input);
    await expect(confirm).rejects.toMatchObject({ code: "backend_unavailable" });
    await expect(confirm).rejects.not.toThrow("service key");
    expect(state.rpc).toHaveBeenCalledTimes(1);
    await expect(manageStockLocation(actor, createPreview)).rejects.toMatchObject({
      code: "backend_unavailable",
    });
    expect(state.rpc.mock.calls.map(([name]) => name)).toEqual([
      "store_stock_location_snapshot_v1",
      "store_stock_location_snapshot_v1",
    ]);
  });

  it("rechecks staff authority before every operation and sanitizes role-provider failure", async () => {
    const input = await approval();
    state.staff.mockRejectedValueOnce(new StaffAccessError());
    await expect(manageStockLocation(actor, input)).rejects.toMatchObject({
      code: "forbidden",
      attemptOutcome: "not_applied",
    });
    state.staff.mockRejectedValueOnce(new Error("PRIVATE_ROLE_PROVIDER_DETAIL"));
    const failed = listStockLocations(actor, {});
    await expect(failed).rejects.toMatchObject({
      code: "role_check_failed",
      attemptOutcome: "not_applied",
    });
    await expect(failed).rejects.not.toThrow("PRIVATE_ROLE");
    expect(state.rpc).toHaveBeenCalledTimes(1);
  });

  it("rejects actor/tool/key injection and malformed confirmations without any directory RPC", async () => {
    for (const input of [
      { ...createPreview, actor_id: other },
      { ...createPreview, tool: "store_adjust_inventory" },
      { ...createPreview, operation_key: "a".repeat(64) },
      { ...createPreview, request: { ...createPreview.request, expected: null } },
      { mode: "confirm", request: createRequest },
    ])
      await expect(manageStockLocation(actor, input)).rejects.toMatchObject({
        code: "invalid_input",
      });
    expect(state.rpc).not.toHaveBeenCalled();
  });

  it.each([
    [createPreview, { ...original, is_active: false }, "conflict"],
    [editPreview, null, "not_found"],
    [
      { mode: "preview", request: { operation: "edit", location_id: id, name: original.name } },
      original,
      "conflict",
    ],
    [
      { mode: "preview", request: { operation: "deactivate", location_id: id } },
      { ...original, is_active: false },
      "conflict",
    ],
    [
      { mode: "preview", request: { operation: "reactivate", location_id: id } },
      original,
      "conflict",
    ],
    [editPreview, { ...original, version: "9223372036854775807" }, "conflict"],
  ] as const)(
    "refuses an unavailable or unchanged preview %# before signing or writing",
    async (request, location, code) => {
      state.rpc.mockResolvedValueOnce({ data: { schema_version: 1, location }, error: null });
      await expect(manageStockLocation(actor, request)).rejects.toMatchObject({ code });
      expect(state.rpc).toHaveBeenCalledTimes(1);
      expect(state.rpc.mock.calls[0][0]).toBe("store_stock_location_snapshot_v1");
    },
  );

  it.each([
    { schema_version: 1, location: { ...original, code: "wrong-code" } },
    { schema_version: 1, location: null, stock: 0 },
    null,
  ])(
    "refuses a malformed or mismatched create snapshot %# without inventing absence",
    async (data) => {
      state.rpc.mockResolvedValueOnce({ data, error: null });
      await expect(manageStockLocation(actor, createPreview)).rejects.toMatchObject({
        code: "backend_unavailable",
      });
      expect(state.rpc).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["STOCK_LOCATION_STALE_PREVIEW", "40001", "confirmation_stale", "not_applied"],
    ["STOCK_LOCATION_CODE_EXISTS", "23505", "conflict", "not_applied"],
    ["STOCK_LOCATION_IDEMPOTENCY_CONFLICT", "22023", "idempotency_conflict", "not_applied"],
    ["STOCK_LOCATION_FORBIDDEN", "42501", "forbidden", "not_applied"],
    ["STOCK_LOCATION_INVALID_INPUT", "22023", "invalid_input", "not_applied"],
    ["STOCK_LOCATION_NOT_FOUND", "P0002", "not_found", "not_applied"],
    ["STOCK_LOCATION_UNCHANGED", "22023", "conflict", "not_applied"],
    ["STOCK_LOCATION_VERSION_EXHAUSTED", "22003", "conflict", "not_applied"],
    ["STOCK_LOCATION_BUSY", "55P03", "backend_unavailable", "not_applied"],
    ["STOCK_LOCATION_CORRUPT_RECEIPT", "P0001", "backend_unavailable", "unverified"],
    ["PGRST202 missing function PRIVATE_DETAIL", "PGRST202", "backend_unavailable", "unverified"],
  ])("maps exact SQL pair %s/%s to %s", async (message, sqlstate, code, attemptOutcome) => {
    const input = await approval();
    state.rpc.mockResolvedValueOnce({
      data: null,
      error: { message, code: sqlstate, details: "PRIVATE_DETAIL", hint: "PRIVATE_HINT" },
    });
    const result = manageStockLocation(actor, input);
    await expect(result).rejects.toMatchObject({ code, attemptOutcome });
    await expect(result).rejects.not.toThrow("PRIVATE_DETAIL");
    expect(state.rpc).toHaveBeenCalledTimes(2);
  });

  it.each([
    { message: "gateway: STOCK_LOCATION_STALE_PREVIEW", code: "40001" },
    { message: "STOCK_LOCATION_STALE_PREVIEW", code: "P0001" },
    { message: "STOCK_LOCATION_STALE_PREVIEW PRIVATE_DETAIL", code: "40001" },
    { message: "STOCK_LOCATION_STALE_PREVIEW", attemptOutcome: "not_applied" },
  ])(
    "does not promote a forged or opaque provider refusal to a known outcome %#",
    async (error) => {
      const input = await approval();
      state.rpc.mockResolvedValueOnce({ data: null, error });
      await expect(manageStockLocation(actor, input)).rejects.toMatchObject({
        code: "backend_unavailable",
        attemptOutcome: "unverified",
      });
    },
  );

  it("does not treat a thrown network exception as a PostgreSQL refusal even when its fields imitate one", async () => {
    const input = await approval();
    state.rpc.mockRejectedValueOnce(
      Object.assign(new Error("STOCK_LOCATION_STALE_PREVIEW"), {
        code: "40001",
        attemptOutcome: "not_applied",
      }),
    );
    await expect(manageStockLocation(actor, input)).rejects.toMatchObject({
      code: "backend_unavailable",
      attemptOutcome: "unverified",
    });
  });

  it.each([
    [
      "foreign actor",
      (value: StockLocationConfirmResult) => ({
        ...value,
        receipt: { ...value.receipt, actor_id: other },
      }),
    ],
    [
      "different key",
      (value: StockLocationConfirmResult) => ({
        ...value,
        receipt: { ...value.receipt, operation_key: "a".repeat(64) },
      }),
    ],
    [
      "different request",
      (value: StockLocationConfirmResult) => ({
        ...value,
        receipt: { ...value.receipt, request: { ...createRequest, name: "Unapproved" } },
      }),
    ],
    [
      "different ID",
      (value: StockLocationConfirmResult) => ({
        ...value,
        receipt: { ...value.receipt, location_id: other },
      }),
    ],
    [
      "different code",
      (value: StockLocationConfirmResult) => ({
        ...value,
        receipt: { ...value.receipt, after: { ...created, code: "wrong" } },
      }),
    ],
    [
      "not initially active",
      (value: StockLocationConfirmResult) => ({
        ...value,
        receipt: { ...value.receipt, after: { ...created, is_active: false } },
      }),
    ],
    [
      "wrong initial version",
      (value: StockLocationConfirmResult) => ({
        ...value,
        receipt: { ...value.receipt, after: { ...created, version: "2" } },
      }),
    ],
    [
      "creation time differs",
      (value: StockLocationConfirmResult) => ({
        ...value,
        receipt: { ...value.receipt, after: { ...created, created_at: original.created_at } },
      }),
    ],
    [
      "receipt time differs",
      (value: StockLocationConfirmResult) => ({
        ...value,
        receipt: { ...value.receipt, recorded_at: original.updated_at },
      }),
    ],
    [
      "nonempty before",
      (value: StockLocationConfirmResult) => ({
        ...value,
        receipt: { ...value.receipt, before: original },
      }),
    ],
    [
      "contradictory replay",
      (value: StockLocationConfirmResult) => ({ ...value, already_applied: true }),
    ],
  ] as const)("rejects a purported committed receipt with %s", async (_label, alter) => {
    const input = await approval();
    state.rpc.mockResolvedValueOnce({
      data: alter(receipt(input.request, keyFor(input), created)),
      error: null,
    });
    await expect(manageStockLocation(actor, input)).rejects.toMatchObject({
      code: "backend_unavailable",
      attemptOutcome: "unverified",
    });
    expect(state.rpc).toHaveBeenCalledTimes(2);
  });

  it.each([
    [
      "before differs",
      { ...original, name: "Wrong before" },
      { ...original, name: "Team equipment room", version: "9007199254740994", updated_at: now },
    ],
    [
      "code changes",
      original,
      {
        ...original,
        code: "different",
        name: "Team equipment room",
        version: "9007199254740994",
        updated_at: now,
      },
    ],
    [
      "creation time changes",
      original,
      {
        ...original,
        created_at: now,
        name: "Team equipment room",
        version: "9007199254740994",
        updated_at: now,
      },
    ],
    [
      "version skips",
      original,
      { ...original, name: "Team equipment room", version: "9007199254740995", updated_at: now },
    ],
    [
      "edit toggles active",
      original,
      {
        ...original,
        name: "Team equipment room",
        is_active: false,
        version: "9007199254740994",
        updated_at: now,
      },
    ],
  ] as const)("rejects invalid edit transition: %s", async (_label, before, after) => {
    const input = await approval(editPreview, original);
    const result = receipt(input.request, keyFor(input), after);
    state.rpc.mockResolvedValueOnce({
      data: { ...result, receipt: { ...result.receipt, before } },
      error: null,
    });
    await expect(manageStockLocation(actor, input)).rejects.toMatchObject({
      code: "backend_unavailable",
    });
  });

  it("returns a verified empty directory distinctly from an unavailable read", async () => {
    state.rpc.mockResolvedValueOnce({ data: emptyPage, error: null });
    await expect(listStockLocations(actor, {})).resolves.toEqual(emptyPage);
    expect(state.rpc.mock.calls[0]).toEqual([
      "store_list_stock_locations_v1",
      { p_actor: actor, p_include_inactive: false, p_after_id: null, p_limit: 50 },
    ]);
    state.rpc.mockResolvedValueOnce({ data: null, error: { message: "PRIVATE_MISSING_RPC" } });
    await expect(listStockLocations(actor, {})).rejects.toMatchObject({
      code: "backend_unavailable",
    });
  });

  it("forwards explicit keyset/inactive filters and validates the returned page against them", async () => {
    const item = { ...original, id: other, is_active: false };
    state.rpc.mockResolvedValueOnce({
      data: { ...emptyPage, items: [item], complete: false, next_cursor: other },
      error: null,
    });
    await expect(
      listStockLocations(actor, { include_inactive: true, cursor: id, limit: 1 }),
    ).resolves.toMatchObject({ items: [item], next_cursor: other, complete: false });
    expect(state.rpc.mock.calls[0]).toEqual([
      "store_list_stock_locations_v1",
      { p_actor: actor, p_include_inactive: true, p_after_id: id, p_limit: 1 },
    ]);
    for (const data of [
      { ...emptyPage, items: [{ ...original, id: other, is_active: false }] },
      {
        ...emptyPage,
        items: [
          { ...original, id: other },
          { ...original, id: receiptId, code: "another" },
        ],
      },
      { ...emptyPage, items: [original] },
    ]) {
      state.rpc.mockResolvedValueOnce({ data, error: null });
      await expect(listStockLocations(actor, { cursor: id, limit: 1 })).rejects.toMatchObject({
        code: "backend_unavailable",
      });
    }
  });
});
