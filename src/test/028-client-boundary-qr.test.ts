// @vitest-environment node
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  bytes: new Uint8Array([0, 255, 128, 1, 2, 3]),
  nonces: new Set<string>(),
  upload: vi.fn(async () => ({ error: null })),
  rpc: vi.fn(async () => ({ data: { ok: true }, error: null })),
}));

vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (definition: unknown) => definition }));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: async () => ({ ok: true, userId: "actor-1" }),
  guardError: (error: unknown) => error,
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { code, message } },
  }),
  jsonResult: (data: unknown) => ({ structuredContent: data }),
  supabaseServiceRole: () => ({
    from: () => ({
      insert: async ({ nonce }: { nonce: string }) => {
        if (h.nonces.has(nonce)) return { error: { code: "23505" } };
        h.nonces.add(nonce);
        return { error: null };
      },
    }),
    rpc: h.rpc,
    storage: {
      from: () => ({
        upload: h.upload,
        createSignedUrl: async () => ({
          data: { signedUrl: "https://example.test/signed" },
          error: null,
        }),
      }),
    },
  }),
}));
vi.mock("@/lib/store/payment-configuration.server", () => ({ assertPaymentSettingsWriteAuthority: async () => ({}) }));
vi.mock("@/lib/ssrf-guard.server", () => ({ assertSafeUrl: async () => {} }));
vi.mock("@/lib/payment-qr-verify.server", () => ({
  isMalaysiaMyrEmvQr: () => true,
  verifyPaymentQrBytes: async () => ({
    ok: true,
    format: "png",
    raw: "DuitNow مرحبا ⚽",
    label: "DuitNow",
    parsed: { isDuitNow: true, merchantName: "Merchant" },
  }),
}));

import tool from "@/lib/mcp/tools/admin-set-store-duitnow-qr";

type Result = {
  isError?: boolean;
  structuredContent: Record<string, unknown> & { error: { code: string } };
};
const invoke = (confirm_token?: string, account_name_override?: string): Promise<Result> =>
  (
    tool as unknown as { handler(input: Record<string, string>, context: object): Promise<Result> }
  ).handler(
    {
      image_url: "https://example.test/qr.png",
      ...(confirm_token ? { confirm_token } : {}),
      ...(account_name_override ? { account_name_override } : {}),
    },
    {},
  );

beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-test-key");
  h.bytes = new Uint8Array([0, 255, 128, 1, 2, 3]);
  h.nonces.clear();
  h.upload.mockClear();
  h.rpc.mockClear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(h.bytes, { status: 200 })),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("QR hash and confirmation binding", () => {
  it("preserves byte and UTF-8 hashes and rejects changed, stale, and replayed confirmations", async () => {
    const preview = await invoke();
    const token = preview.structuredContent.confirm_token as string;
    expect(preview.structuredContent.diff_hash).toBe(
      createHash("sha256").update(h.bytes).digest("hex"),
    );

    h.bytes = new Uint8Array([0, 255, 128, 1, 2, 4]);
    expect((await invoke(token)).structuredContent.error.code).toBe("confirm_token_invalid");
    h.bytes = new Uint8Array([0, 255, 128, 1, 2, 3]);
    expect((await invoke(token, "Different holder")).structuredContent.error.code).toBe(
      "confirm_token_stale",
    );
    expect(h.upload).not.toHaveBeenCalled();

    expect((await invoke(token)).structuredContent.ok).toBe(true);
    expect(h.rpc).toHaveBeenCalledWith(
      "admin_activate_store_duitnow_qr",
      expect.objectContaining({
        p_verify_result: expect.objectContaining({
          emv_sha256: createHash("sha256").update("DuitNow مرحبا ⚽", "utf8").digest("hex"),
        }),
      }),
    );
    expect((await invoke(token)).structuredContent.error.code).toBe("confirm_token_used");
    expect(h.upload).toHaveBeenCalledTimes(1);
    expect(h.rpc).toHaveBeenCalledTimes(1);
  });
});
