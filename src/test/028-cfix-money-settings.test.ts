// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

type MockRequest = Record<string, unknown>;
type MockChain = {
  middleware(): MockChain;
  inputValidator(fn: (data: unknown) => unknown): MockChain;
  handler(fn: (args: MockRequest) => unknown): (args?: MockRequest) => unknown;
};
type MockQuery = {
  select(): MockQuery;
  eq(): MockQuery;
  insert(): Promise<{ error: null }>;
  maybeSingle(): Promise<{ data: unknown; error: { message: string } | null }>;
};
type MockRpcResult = {
  data: { ok: boolean; slots?: string[] } | null;
  error: { message: string } | null;
};
type TestServerFn = (args: {
  context: { userId: string };
  data: Record<string, unknown>;
}) => Promise<unknown>;

const h = vi.hoisted(() => ({
  update: vi.fn(async (_deps: unknown, _data: unknown) => ({ ok: true })),
  admin: vi.fn(async (_user: string) => {}),
  authority: vi.fn(async (_user: string) => "a".repeat(32)),
  secret: vi.fn(),
  verify: vi.fn(async (_bytes: Uint8Array) => ({
    ok: true,
    format: "png" as const,
    raw: "verified-payload",
    parsed: {
      kind: "emvco",
      countryCode: "MY" as string | null,
      currencyNumeric: "458" as string | null,
      isDuitNow: true,
      merchantName: "Merchant" as string | null,
    },
  })),
  rpc: vi.fn(
    async (_name: string, _data: unknown): Promise<MockRpcResult> => ({
      data: { ok: true },
      error: null,
    }),
  ),
  view: {
    secrets: { sandbox: { key_last4: "1234", salt_last4: "5678" }, live: {} },
    whatsapp_number: "+60123456789",
    duitnowAccountName: "Merchant",
    duitnowQrImageUrl: "verified-url",
    duitnow: { qr_verified_at: "2026-11-01T00:00:00Z" },
  },
  history: {
    id: "11111111-1111-4111-8111-111111111111",
    image_path: "store-duitnow-qr/old.png",
    merchant_name: "Merchant" as string | null,
    account_name: "Merchant" as string | null,
    verify_result: {} as Record<string, unknown>,
  },
  historyError: null as { message: string } | null,
  download: vi.fn(async () => ({ data: new Blob(["image"]), error: null })),
  signed: vi.fn(async () => ({ data: { signedUrl: "fresh-signed-url" }, error: null })),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (data: unknown) => data;
    const chain: MockChain = {
      middleware: () => chain,
      inputValidator: (fn: typeof validate) => {
        validate = fn;
        return chain;
      },
      handler:
        (fn: (args: MockRequest) => unknown) =>
        (args: MockRequest = {}) =>
          fn({ ...args, data: validate(args.data) }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/require-admin.server", () => ({ assertAdmin: h.admin }));
vi.mock("@/lib/store/payment-configuration.server", () => ({
  assertPaymentSettingsWriteAuthority: h.authority,
}));
vi.mock("@/lib/payment-qr-verify.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/payment-qr-verify.server")>()),
  verifyPaymentQrBytes: h.verify,
}));
vi.mock("@/lib/hitpay-runtime.server", () => ({
  probeHitpayLiveKey: vi.fn(),
  supabaseRuntimeDb: () => ({ rpc: h.rpc }),
}));
vi.mock("@/lib/hitpay-settings.server", () => ({
  getHitpayAdminView: async () => h.view,
  HITPAY_GO_LIVE_PHRASE: "GO LIVE REAL MONEY",
  HITPAY_SETTINGS_SLOTS: ["sandbox_api_key"],
  HitpayAdminError: class extends Error {},
  setHitpayMode: vi.fn(),
  setHitpaySecret: h.secret,
  updateDomainRule: vi.fn(),
  updatePaymentRail: vi.fn(),
  updateWhatsAppDuitNowSettings: h.update,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: h.rpc,
    storage: { from: () => ({ download: h.download, createSignedUrl: h.signed }) },
    from(table: string) {
      const q: MockQuery = {
        select: () => q,
        eq: () => q,
        insert: async () => ({ error: null }),
        maybeSingle: async () => ({
          data:
            table === "store_duitnow_qr_history" ? h.history : { duitnow_account_number: "1234" },
          error: table === "store_duitnow_qr_history" ? h.historyError : null,
        }),
      };
      return q;
    },
  },
}));

import {
  updateWhatsAppAndDuitNowSettings,
  updateWhatsAppDuitNowFn,
  confirmStoreDuitNowQr,
  uploadStoreDuitNowQr,
  restoreStoreDuitNowQr,
  removeStoreDuitNowQr,
  saveHitpayCredentials,
  saveHitpayKeyOrSalt,
  createStoreDuitNowQrUploadUrl,
} from "@/lib/hitpay-settings.functions";
const context = { userId: "staff" };
const historyId = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  h.authority.mockReset().mockResolvedValue("a".repeat(32));
  h.verify.mockReset().mockResolvedValue({
    ok: true,
    format: "png",
    raw: "verified-payload",
    parsed: {
      kind: "emvco",
      countryCode: "MY",
      currencyNumeric: "458",
      isDuitNow: true,
      merchantName: "Merchant",
    },
  });
  h.rpc.mockResolvedValue({ data: { ok: true }, error: null });
  h.historyError = null;
  h.download.mockResolvedValue({ data: new Blob(["image"]), error: null });
  h.history = {
    id: historyId,
    image_path: "store-duitnow-qr/old.png",
    merchant_name: "Merchant",
    account_name: "Merchant",
    verify_result: {
      emv_sha256: "b4186e024ea6172a119efe3a1c5de5c420826c050f9f488a09a6eb1d3aa75c86",
    },
  };
});

const observedContacts = {
  expected_whatsapp_number: "+60123456789",
  expected_duitnow_account_name: "Merchant",
  expected_duitnow_account_number_masked: null,
  expected_duitnow_qr_image_url: "verified-url",
};

describe("direct manual settings and QR studio server functions", () => {
  it("refuses all nine payment settings write/QR endpoints before storage or RPC side effects when authority is unavailable", async () => {
    h.authority.mockRejectedValue(Error("required migration unavailable"));
    const calls: Array<[unknown, Record<string, unknown>]> = [
      [
        updateWhatsAppAndDuitNowSettings,
        { ...observedContacts, expected_revision: "a".repeat(32), whatsapp_number: "+60111111111" },
      ],
      [
        updateWhatsAppDuitNowFn,
        {
          expected_revision: "a".repeat(32),
          whatsappNumber: null,
          duitnowAccountName: null,
          duitnowAccountNumber: null,
          duitnowQrImageUrl: null,
        },
      ],
      [saveHitpayCredentials, { expected_revision: "a".repeat(32), mode: "sandbox", api_key: "synthetic-fixture" }],
      [saveHitpayKeyOrSalt, { slot: "sandbox_api_key", value: "synthetic-fixture" }],
      [createStoreDuitNowQrUploadUrl, {}],
      [uploadStoreDuitNowQr, { file_path: "store-duitnow-qr/new.png" }],
      [confirmStoreDuitNowQr, { file_path: "store-duitnow-qr/new.png", diff_hash: "a".repeat(64) }],
      [restoreStoreDuitNowQr, { history_id: historyId }],
      [removeStoreDuitNowQr, {}],
    ];
    for (const [fn, data] of calls)
      await expect((fn as TestServerFn)({ context, data })).rejects.toThrow(
        "required migration unavailable",
      );
    expect(h.authority).toHaveBeenCalledTimes(9);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.secret).not.toHaveBeenCalled();
    expect(h.update).not.toHaveBeenCalled();
    expect(h.download).not.toHaveBeenCalled();
    expect(h.signed).not.toHaveBeenCalled();
  });
  it("submits multiple credential fields as one revision-bound atomic RPC, never independent slot updates", async () => {
    h.rpc.mockResolvedValueOnce({
      data: { ok: true, slots: ["sandbox_api_key", "sandbox_salt"] },
      error: null,
    });
    await expect(
      (saveHitpayCredentials as unknown as TestServerFn)({
        context,
        data: { expected_revision: "a".repeat(32), mode: "sandbox", api_key: "fixture-key-1234", salt: "fixture-salt-5678" },
      }),
    ).resolves.toMatchObject({ mode: "sandbox" });
    expect(h.rpc).toHaveBeenCalledExactlyOnceWith("admin_save_hitpay_credentials_v2", {
      p_actor: "staff",
      p_revision: "a".repeat(32),
      p_mode: "sandbox",
      p_values: { api_key: "fixture-key-1234", salt: "fixture-salt-5678" },
    });
    expect(h.secret).not.toHaveBeenCalled();
  });
  it("rejects an invalid later field before any database mutation", async () => {
    await expect(
      (saveHitpayCredentials as unknown as TestServerFn)({
        context,
        data: { expected_revision: "a".repeat(32), mode: "sandbox", api_key: "fixture-key-1234", salt: "contains spaces" },
      }),
    ).rejects.toThrow(/invalid/i);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.secret).not.toHaveBeenCalled();
  });
  it("does not claim success for malformed or partial atomic receipts", async () => {
    h.rpc.mockResolvedValueOnce({ data: { ok: true, slots: ["sandbox_api_key"] }, error: null });
    await expect(
      (saveHitpayCredentials as unknown as TestServerFn)({
        context,
        data: { expected_revision: "a".repeat(32), mode: "sandbox", api_key: "fixture-key-1234", salt: "fixture-salt-5678" },
      }),
    ).rejects.toThrow(/verify|verified/i);
    expect(h.secret).not.toHaveBeenCalled();
  });
  it("rejects arbitrary QR URLs through both generic endpoints without calling the update RPC", async () => {
    await expect(
      (updateWhatsAppAndDuitNowSettings as unknown as TestServerFn)({
        context,
        data: { ...observedContacts, expected_revision: "a".repeat(32), duitnow_qr_image_url: "attacker-url" },
      }),
    ).rejects.toThrow(/qr|verified|studio/i);
    await expect(
      (updateWhatsAppDuitNowFn as unknown as TestServerFn)({
        context,
        data: {
          expected_revision: "a".repeat(32),
          whatsappNumber: "+60123456789",
          duitnowAccountName: "Merchant",
          duitnowAccountNumber: "1234",
          duitnowQrImageUrl: "attacker-url",
        },
      }),
    ).rejects.toThrow(/qr|verified|studio/i);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("requires the revision observed by the editor before changing manual destinations", async () => {
    expect(() =>
      (updateWhatsAppAndDuitNowSettings as unknown as TestServerFn)({
        context,
        data: { whatsapp_number: "+60111111111" },
      }),
    ).toThrow(/expected_revision/);
    expect(h.update).not.toHaveBeenCalled();
  });

  it("rejects an old contacts snapshot even if a separate revision query is newer", async () => {
    const previous = h.view.whatsapp_number;
    h.view.whatsapp_number = "+60119998888";
    try {
      await expect(
        (updateWhatsAppAndDuitNowSettings as unknown as TestServerFn)({
          context,
          data: { ...observedContacts, expected_revision: "a".repeat(32), whatsapp_number: "+60114444444" },
        }),
      ).rejects.toThrow(/manual_rails_stale/);
      expect(h.update).not.toHaveBeenCalled();
    } finally {
      h.view.whatsapp_number = previous;
    }
  });

  it("rejects an old credential draft when the authoritative revision has advanced", async () => {
    h.authority.mockResolvedValueOnce("b".repeat(32));
    await expect(
      (saveHitpayCredentials as unknown as TestServerFn)({
        context,
        data: { expected_revision: "a".repeat(32), mode: "sandbox", api_key: "fixture-key-1234" },
      }),
    ).rejects.toThrow(/payment_config_stale/);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("passes the client-observed revision to the atomic manual-settings writer", async () => {
    await (updateWhatsAppAndDuitNowSettings as unknown as TestServerFn)({
      context,
      data: { ...observedContacts, whatsapp_number: "+60111111111", expected_revision: "a".repeat(32) },
    });
    expect(h.update).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ expectedRevision: "a".repeat(32), whatsappNumber: "+60111111111" }),
    );
  });

  it("allows contact updates while preserving the exact current QR", async () => {
    await (updateWhatsAppAndDuitNowSettings as unknown as TestServerFn)({
      context,
      data: { ...observedContacts, expected_revision: "a".repeat(32), whatsapp_number: "+60111111111" },
    });
    expect(h.update).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        whatsappNumber: "+60111111111",
        duitnowQrImageUrl: "verified-url",
      }),
    );
  });

  it("requires QR Studio confirmation to change a verified payee name on either settings endpoint", async () => {
    await expect(
      (updateWhatsAppAndDuitNowSettings as unknown as TestServerFn)({
        context,
        data: { ...observedContacts, expected_revision: "a".repeat(32), duitnow_account_name: "Different Merchant" },
      }),
    ).rejects.toThrow(/duitnow_qr_use_studio/i);
    await expect(
      (updateWhatsAppDuitNowFn as unknown as TestServerFn)({
        context,
        data: {
          expected_revision: "a".repeat(32),
          whatsappNumber: "+60123456789",
          duitnowAccountName: "Different Merchant",
          duitnowAccountNumber: "1234",
          duitnowQrImageUrl: "verified-url",
        },
      }),
    ).rejects.toThrow(/duitnow_qr_use_studio/i);
    expect(h.update).not.toHaveBeenCalled();
  });

  it.each([
    ["foreign currency", "MY", "840"],
    ["empty currency tag", "MY", ""],
    ["missing country", null, "458"],
  ])("rejects %s in the QR studio", async (_name, country, currency) => {
    h.verify.mockResolvedValue({
      ok: true,
      format: "png",
      raw: "verified-payload",
      parsed: {
        kind: "emvco",
        countryCode: country,
        currencyNumeric: currency,
        isDuitNow: true,
        merchantName: "Merchant",
      },
    });
    await expect(
      (uploadStoreDuitNowQr as unknown as TestServerFn)({
        context,
        data: { file_path: "store-duitnow-qr/new.png" },
      }),
    ).rejects.toThrow(/duitnow_qr_invalid/i);
  });

  it("accepts a Malaysian QR without a currency tag in the studio", async () => {
    h.verify.mockResolvedValue({
      ok: true,
      format: "png",
      raw: "verified-payload",
      parsed: {
        kind: "emvco",
        countryCode: "MY",
        currencyNumeric: null,
        isDuitNow: true,
        merchantName: "Merchant",
      },
    });
    await expect(
      (uploadStoreDuitNowQr as unknown as TestServerFn)({
        context,
        data: { file_path: "store-duitnow-qr/new.png" },
      }),
    ).resolves.toMatchObject({ merchant_name: "Merchant" });
  });

  it.each(["preview", "confirm", "restore"])(
    "rejects a non-DuitNow Malaysian EMV QR before %s",
    async (operation) => {
      h.verify.mockResolvedValue({
        ok: true,
        format: "png",
        raw: "verified-payload",
        parsed: {
          kind: "emvco",
          countryCode: "MY",
          currencyNumeric: "458",
          isDuitNow: false,
          merchantName: "Merchant",
        },
      });
      const path = "store-duitnow-qr/new.png";
      const rawHash = createHash("sha256").update("verified-payload").digest("hex");
      const diffHash = createHash("sha256")
        .update(
          JSON.stringify({ actorId: "staff", filePath: path, merchantName: "Merchant", rawHash }),
        )
        .digest("hex");
      const request =
        operation === "preview"
          ? (uploadStoreDuitNowQr as unknown as TestServerFn)({
              context,
              data: { file_path: path },
            })
          : operation === "confirm"
            ? (confirmStoreDuitNowQr as unknown as TestServerFn)({
                context,
                data: { file_path: path, diff_hash: diffHash },
              })
            : (restoreStoreDuitNowQr as unknown as TestServerFn)({
                context,
                data: { history_id: historyId },
              });
      await expect(request).rejects.toThrow(/duitnow_qr_invalid/i);
      expect(h.rpc).not.toHaveBeenCalled();
      expect(h.signed).not.toHaveBeenCalled();
    },
  );

  it("reverifies stored bytes and uses one atomic operation for restoration", async () => {
    await (restoreStoreDuitNowQr as unknown as TestServerFn)({
      context,
      data: { history_id: historyId },
    });
    expect(h.download).toHaveBeenCalledWith("store-duitnow-qr/old.png");
    expect(h.verify).toHaveBeenCalled();
    expect(h.rpc).toHaveBeenCalledWith(
      "admin_activate_store_duitnow_qr",
      expect.objectContaining({ p_history_id: historyId, p_file_path: "store-duitnow-qr/old.png" }),
    );
  });

  it("restores the previously confirmed account override for a nameless QR", async () => {
    h.history.merchant_name = null;
    h.history.account_name = "Account A";
    h.verify.mockResolvedValue({
      ok: true,
      format: "png",
      raw: "verified-payload",
      parsed: {
        kind: "emvco",
        countryCode: "MY",
        currencyNumeric: "458",
        isDuitNow: true,
        merchantName: null,
      },
    });
    await (restoreStoreDuitNowQr as unknown as TestServerFn)({
      context,
      data: { history_id: historyId },
    });
    expect(h.rpc).toHaveBeenCalledWith(
      "admin_activate_store_duitnow_qr",
      expect.objectContaining({
        p_history_id: historyId,
        p_merchant_name: null,
        p_account_name: "Account A",
      }),
    );
  });

  it("refuses a legacy history entry with no confirmed account identity", async () => {
    h.history.account_name = null;
    await expect(
      (restoreStoreDuitNowQr as unknown as TestServerFn)({
        context,
        data: { history_id: historyId },
      }),
    ).rejects.toThrow(/account|identity/i);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("uses the atomic operation for confirmed uploads and surfaces write failure", async () => {
    const path = "store-duitnow-qr/new.png";
    const rawHash = createHash("sha256").update("verified-payload").digest("hex");
    const diffHash = createHash("sha256")
      .update(
        JSON.stringify({ actorId: "staff", filePath: path, merchantName: "Merchant", rawHash }),
      )
      .digest("hex");
    await (confirmStoreDuitNowQr as unknown as TestServerFn)({
      context,
      data: { file_path: path, diff_hash: diffHash },
    });
    expect(h.rpc).toHaveBeenCalledWith(
      "admin_activate_store_duitnow_qr",
      expect.objectContaining({ p_file_path: path, p_history_id: null }),
    );
    h.rpc.mockResolvedValue({ data: null, error: { message: "history unavailable" } });
    await expect(
      (confirmStoreDuitNowQr as unknown as TestServerFn)({
        context,
        data: { file_path: path, diff_hash: diffHash },
      }),
    ).rejects.toThrow(/qr_save_failed/i);
  });

  it("surfaces unavailable history rather than restoring or writing", async () => {
    h.historyError = { message: "history unavailable" };
    await expect(
      (restoreStoreDuitNowQr as unknown as TestServerFn)({
        context,
        data: { history_id: historyId },
      }),
    ).rejects.toThrow(/history/i);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("refuses restoration if the stored QR no longer matches the verified history", async () => {
    h.history.verify_result.emv_sha256 = "changed";
    await expect(
      (restoreStoreDuitNowQr as unknown as TestServerFn)({
        context,
        data: { history_id: historyId },
      }),
    ).rejects.toThrow(/history|changed/i);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("fails closed for historical MCP uploads without a payload hash, even with the same merchant", async () => {
    h.history.image_path = "store-duitnow/old.png";
    h.history.verify_result = { is_duitnow: true, is_emvco: true, merchant_name: "Merchant" };
    await expect(
      (restoreStoreDuitNowQr as unknown as TestServerFn)({
        context,
        data: { history_id: historyId },
      }),
    ).rejects.toThrow(/history|changed/i);
    expect(h.verify).toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("rejects an unverified legacy history record even when its current image decodes", async () => {
    h.history.image_path = "store-duitnow/old.png";
    h.history.verify_result = { is_duitnow: false, is_emvco: true };
    await expect(
      (restoreStoreDuitNowQr as unknown as TestServerFn)({
        context,
        data: { history_id: historyId },
      }),
    ).rejects.toThrow(/history|changed/i);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each(["restore", "remove"])("surfaces an atomic %s RPC failure", async (op) => {
    h.rpc.mockResolvedValue({ data: null, error: { message: "database unavailable" } });
    const request =
      op === "restore"
        ? (restoreStoreDuitNowQr as unknown as TestServerFn)({
            context,
            data: { history_id: historyId },
          })
        : (removeStoreDuitNowQr as unknown as TestServerFn)({ context, data: {} });
    await expect(request).rejects.toThrow(/qr|failed|unavailable/i);
  });
});
