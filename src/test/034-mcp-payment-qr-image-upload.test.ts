import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";

const upload = vi.hoisted(() => vi.fn());
vi.mock("@/lib/payment-qr-verify.server", () => ({
  uploadPaymentQrForCaller: upload,
}));

import hostUploadQr from "@/lib/mcp/tools/host-upload-payment-qr";

const handler = (hostUploadQr as any).handler;
const ctx = {
  isAuthenticated: () => true,
  getUserId: () => "00000000-0000-4000-8000-000000000012",
} as unknown as ToolContext;

beforeEach(() => {
  upload.mockReset();
  upload.mockResolvedValue({
    ok: true,
    signedUrl: "https://example.test/storage/v1/object/sign/manual-payments/qr.png",
    label: "Verified Malaysia QR",
    parsed: { ok: true, kind: "emvco", merchantName: "QA merchant" },
  });
});

describe("034 MCP payment QR image bytes", () => {
  it("accepts direct base64 without requiring the host to publish their bank image", async () => {
    const image = Uint8Array.from([137,80,78,71,13,10,26,10,0,0,0,0]);
    const encoded = btoa(String.fromCharCode(...image));
    const result = await handler({ image_base64: encoded }, ctx);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).toContain('"verified":true');
    const [url, id, data] = upload.mock.calls[0];
    expect(url).toBe(null);
    expect(id).toBe("00000000-0000-4000-8000-000000000012");
    expect(data).toEqual(image);
    expect(JSON.stringify(result)).not.toContain(encoded);
  });

  it("also accepts a data:image URI and preserves the HTTPS-URL alternative", async () => {
    await handler({ image_base64: "data:image/png;base64,iVBORw0KGgo=" }, ctx);
    expect(upload.mock.calls[0][2]).toBeInstanceOf(Uint8Array);
    upload.mockClear();
    await handler({ image_url: "https://example.test/qr.png" }, ctx);
    expect(upload).toHaveBeenCalledWith("https://example.test/qr.png", expect.any(String), undefined);
  });

  it("refuses ambiguous/missing inputs and invalid base64, without touching storage", async () => {
    for (const input of [{}, { image_url: "https://example.test/qr.png", image_base64: "YWJjZA==" }, { image_base64: "%%%!" }]) {
      const result = await handler(input, ctx);
      expect(result.isError).toBe(true);
    }
    expect(upload).not.toHaveBeenCalled();
  });

  it("does not report an unsupported QR as valid", async () => {
    upload.mockResolvedValue({ ok: false, code: "unsupported_payment_qr", reason: "Unsupported payment rail" });
    const result = await handler({ image_base64: "aW1hZ2U=" }, ctx);
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("unsupported_payment_qr");
  });
});
