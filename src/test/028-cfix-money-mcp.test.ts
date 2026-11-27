// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { verifyPaymentQrBytes } from "@/lib/payment-qr-verify.server";

type VerifiedQr = Extract<Awaited<ReturnType<typeof verifyPaymentQrBytes>>, { ok: true }>;

type RpcResult = {
  data: { ok: boolean; verified_at: string } | null;
  error: { message: string } | null;
};
type SignResult = { data: { signedUrl: string } | null; error: { message: string } | null };
type FakeTool = {
  handler(
    input: Record<string, string>,
    context: Record<string, never>,
  ): Promise<{
    isError?: boolean;
    structuredContent: Record<string, unknown> & { error: { code: string; message: string } };
  }>;
};

const h = vi.hoisted(() => ({
  authority: vi.fn(async (_user: string) => {}),
  country: "MY" as string | null,
  currency: "458" as string | null,
  isDuitNow: true,
  rpc: vi.fn(
    async (_name: string, _input: unknown): Promise<RpcResult> => ({
      data: { ok: true, verified_at: "2026-11-01T00:00:00Z" },
      error: null,
    }),
  ),
  upload: vi.fn(async () => ({ error: null })),
  sign: vi.fn(
    async (): Promise<SignResult> => ({
      data: { signedUrl: "https://verified.invalid/current" },
      error: null,
    }),
  ),
  redeem: vi.fn(async () => ({ ok: true })),
  issued: vi.fn(() => "preview-token"),
  assertSafeUrl: vi.fn(async () => {}),
  verify: vi.fn(async (): Promise<VerifiedQr> => ({
    ok: true,
    format: "png" as const,
    raw: "verified-payload",
    label: "DuitNow",
    parsed: {
      ok: true,
      kind: "emvco" as const,
      isDuitNow: true,
      merchantName: "Merchant",
      merchantCity: null,
      isStatic: true,
      fixedAmount: null,
      countryCode: "MY",
      currencyNumeric: "458",
    },
  })),
}));
vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (definition: unknown) => definition }));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: async () => ({ ok: true, userId: "11111111-1111-4111-8111-111111111111" }),
  guardError: (error: unknown) => error,
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { code, message } },
  }),
  jsonResult: (data: unknown) => ({ structuredContent: data }),
  supabaseServiceRole: () => ({
    rpc: h.rpc,
    storage: { from: () => ({ upload: h.upload, createSignedUrl: h.sign }) },
  }),
}));
vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  fingerprintConfirmState: () => "fingerprint",
  issueConfirmToken: h.issued,
  redeemConfirmTokens: h.redeem,
}));
vi.mock("@/lib/ssrf-guard.server", () => ({ assertSafeUrl: h.assertSafeUrl }));
vi.mock("@/lib/store/payment-configuration.server", () => ({ assertPaymentSettingsWriteAuthority: h.authority }));
vi.mock("@/lib/payment-qr-verify.server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/payment-qr-verify.server")>()),
  verifyPaymentQrBytes: h.verify,
}));

import tool from "@/lib/mcp/tools/admin-set-store-duitnow-qr";
const invoke = (confirm = false) =>
  (tool as unknown as FakeTool).handler(
    {
      image_url: "https://example.test/qr.png",
      ...(confirm ? { confirm_token: "preview-token" } : {}),
    },
    {},
  );

beforeEach(() => {
  vi.clearAllMocks();
  h.authority.mockReset().mockResolvedValue(undefined);
  h.country = "MY";
  h.currency = "458";
  h.isDuitNow = true;
  h.rpc.mockResolvedValue({ data: { ok: true, verified_at: "2026-11-01T00:00:00Z" }, error: null });
  h.assertSafeUrl.mockReset().mockResolvedValue(undefined);
  h.verify.mockReset().mockImplementation(async () => ({
    ok: true,
    format: "png",
    raw: "verified-payload",
    label: "DuitNow",
    parsed: {
      ok: true,
      kind: "emvco",
      isDuitNow: h.isDuitNow,
      merchantName: "Merchant",
      merchantCity: null,
      isStatic: true,
      fixedAmount: null,
      countryCode: h.country,
      currencyNumeric: h.currency,
    },
  }));
  h.sign.mockResolvedValue({
    data: { signedUrl: "https://verified.invalid/current" },
    error: null,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(new Uint8Array([1, 2, 3]), {
          status: 200,
          headers: { "content-type": "image/png" },
        }),
    ),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("MCP verified QR writer", () => {
  it("blocks preview and confirm before token redemption or network/storage when authority is absent", async () => {
    h.authority.mockRejectedValue(Error("required migration unavailable"));
    for(const confirm of [false,true]) expect((await invoke(confirm)).structuredContent.error.code).toBe("payment_authority_unavailable");
    expect(h.issued).not.toHaveBeenCalled();
    expect(h.redeem).not.toHaveBeenCalled();
    expect(h.assertSafeUrl).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });
  it("still previews without changing storage or settings", async () => {
    const result = await invoke();
    expect(result.structuredContent).toMatchObject({
      mode: "preview",
      confirm_token: "preview-token",
    });
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.assertSafeUrl).toHaveBeenCalledWith("https://example.test/qr.png");
    expect(fetch).toHaveBeenCalledWith("https://example.test/qr.png", expect.objectContaining({ redirect: "error" }));
  });

  it("cancels a chunked body as soon as the actual bytes exceed 5 MB", async () => {
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(5 * 1024 * 1024 + 1));
      },
      cancel() {
        cancelled = true;
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 200 })));

    const result = await invoke();
    expect(result.structuredContent.error.code).toBe("image_too_large");
    expect(cancelled).toBe(true);
    expect(h.verify).not.toHaveBeenCalled();
    expect(h.upload).not.toHaveBeenCalled();
  });

  it("fails before fetch when the URL fails the SSRF guard", async () => {
    h.assertSafeUrl.mockRejectedValueOnce(new Error("private address"));

    const result = await invoke();
    expect(result.structuredContent.error.code).toBe("url_blocked");
    expect(fetch).not.toHaveBeenCalled();
    expect(h.verify).not.toHaveBeenCalled();
  });

  it.each([
    ["foreign currency", "MY", "840"],
    ["empty currency tag", "MY", ""],
    ["missing country", null, "458"],
  ])("refuses %s before issuing a confirmation token", async (_name, country, currency) => {
    h.country = country;
    h.currency = currency;
    const result = await invoke();
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("duitnow_qr_invalid");
    expect(h.issued).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("accepts Malaysia with a missing currency, matching the QR studio", async () => {
    h.currency = null;
    expect((await invoke()).structuredContent).toMatchObject({ mode: "preview" });
  });

  it("rejects a non-DuitNow Malaysian EMV QR before preview or confirmation", async () => {
    h.isDuitNow = false;
    expect((await invoke()).structuredContent.error.code).toBe("duitnow_qr_invalid");
    expect((await invoke(true)).structuredContent.error.code).toBe("duitnow_qr_invalid");
    expect(h.issued).not.toHaveBeenCalled();
    expect(h.redeem).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("rechecks country and currency before redeeming an earlier preview", async () => {
    expect((await invoke()).structuredContent).toMatchObject({ mode: "preview" });
    h.currency = "840";
    expect((await invoke(true)).isError).toBe(true);
    expect(h.redeem).not.toHaveBeenCalled();
    expect(h.upload).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("redeems confirmation and atomically writes verified QR, history and audit", async () => {
    const result = await invoke(true);
    expect(result.structuredContent).toMatchObject({
      ok: true,
      duitnow_qr_image_url: "https://verified.invalid/current",
    });
    expect(h.redeem).toHaveBeenCalled();
    expect(h.rpc).toHaveBeenCalledWith(
      "admin_activate_store_duitnow_qr",
      expect.objectContaining({
        p_url: "https://verified.invalid/current",
        p_history_id: null,
        p_verify_result: expect.objectContaining({
          emv_sha256: "b4186e024ea6172a119efe3a1c5de5c420826c050f9f488a09a6eb1d3aa75c86",
        }),
      }),
    );
  });

  it("does not activate when signing or the atomic database operation fails", async () => {
    h.sign.mockResolvedValue({ data: null, error: { message: "signing unavailable" } });
    expect((await invoke(true)).isError).toBe(true);
    expect(h.rpc).not.toHaveBeenCalled();
    h.sign.mockResolvedValue({
      data: { signedUrl: "https://verified.invalid/current" },
      error: null,
    });
    h.rpc.mockResolvedValue({ data: null, error: { message: "history unavailable" } });
    const result = await invoke(true);
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("settings_update_failed");
  });
});
