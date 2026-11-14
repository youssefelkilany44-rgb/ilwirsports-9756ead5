// @vitest-environment node
import { afterEach, beforeEach, beforeAll, describe, expect, it, vi } from "vitest";
import QRCode from "qrcode";
import { crc16CcittFalse } from "@/lib/payment-qr-payload";
import { verifyPaymentQrBytes } from "@/lib/payment-qr-verify.server";
import { assertOwnedStaticDuitNowQr } from "@/lib/sessions/split-halves-qr.server";
import { splitQrPreflightFeedback } from "@/lib/sessions/split-halves-qr-feedback";

const fake = vi.hoisted(() => ({
  download: vi.fn(),
  from: vi.fn(),
  photon: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { storage: { from: fake.from } },
}));
vi.mock("@/lib/photon-runtime.server", () => ({
  ensurePhotonRuntime: fake.photon,
}));

const uid = "00000000-0000-4000-8000-000000000007";
const origin = "https://project.supabase.co";
const key = uid + "/qr-1763040000000.png";
const signed = origin + "/storage/v1/object/sign/manual-payments/" + key + "?token=test";
function tlv(id: string, value: string) {
  return id + value.length.toString().padStart(2, "0") + value;
}
function validPayload() {
  const body = [
    tlv("00", "01"), tlv("01", "11"),
    tlv("26", "MY.COM.PAYNET"), tlv("53", "458"),
    tlv("58", "MY"), tlv("59", "ILWIR SPORTS"),
    tlv("60", "KUALA LUMPUR"),
  ].join("");
  return body + "6304" + crc16CcittFalse(body + "6304");
}

let validPng: Uint8Array;
let textPng: Uint8Array;
beforeAll(async () => {
  validPng = new Uint8Array(await QRCode.toBuffer(validPayload(), {
    width: 640, errorCorrectionLevel: "H", margin: 4,
  }));
  textPng = new Uint8Array(await QRCode.toBuffer("NOT A PAYMENT QR", { width: 640, margin: 4 }));
});
beforeEach(() => {
  vi.clearAllMocks();
  process.env.SUPABASE_URL = origin;
  fake.from.mockReturnValue({ download: fake.download });
  // Simulates the production Photon WebAssembly asset being unreachable.
  fake.photon.mockRejectedValue(new Error("photon.wasm unavailable"));
});
afterEach(() => {
  delete process.env.SUPABASE_URL;
});

describe("R94 host QR preflight without the Photon WASM asset", () => {
  it("independently decodes and validates a real encoded static DuitNow PNG", async () => {
    const result = await verifyPaymentQrBytes(validPng);
    expect(result).toMatchObject({
      ok: true, format: "png",
      parsed: { kind: "emvco", countryCode: "MY", currencyNumeric: "458", isStatic: true },
    });
    expect(fake.photon).not.toHaveBeenCalled();
  });

  it("reads the exact authenticated user's private QR object and hashes it without changing it", async () => {
    fake.download.mockResolvedValue({
      data: new Blob([new Uint8Array(validPng).buffer as ArrayBuffer], { type: "image/png" }),
      error: null,
    });
    const result = await assertOwnedStaticDuitNowQr(signed, uid);
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(fake.from).toHaveBeenCalledWith("manual-payments");
    expect(fake.download).toHaveBeenCalledWith(key);
    expect(fake.photon).not.toHaveBeenCalled();
  });

  it("does not mislabel a storage failure as a bad image", async () => {
    fake.download.mockResolvedValue({ data: null, error: { message: "temporary outage" } });
    await expect(assertOwnedStaticDuitNowQr(signed, uid))
      .rejects.toThrow(/^SPLIT_HALVES_QR_STORAGE_UNAVAILABLE:/);
    expect(splitQrPreflightFeedback("SPLIT_HALVES_QR_STORAGE_UNAVAILABLE"))
      .toMatchObject({ category: "service", shouldKeepUpload: true });
  });

  it("continues rejecting an image with a readable but ineligible QR payload", async () => {
    fake.download.mockResolvedValue({
      data: new Blob([new Uint8Array(textPng).buffer as ArrayBuffer], { type: "image/png" }),
      error: null,
    });
    await expect(assertOwnedStaticDuitNowQr(signed, uid))
      .rejects.toThrow(/^SPLIT_HALVES_QR_NOT_REUSABLE:/);
    expect(splitQrPreflightFeedback("SPLIT_HALVES_QR_NOT_REUSABLE"))
      .toMatchObject({ category: "payload", shouldKeepUpload: false });
  });

  it("continues rejecting unreadable pixel data without weakening strict payment validation", async () => {
    fake.download.mockResolvedValue({
      data: new Blob([new Uint8Array(40).buffer], { type: "image/png" }),
      error: null,
    });
    await expect(assertOwnedStaticDuitNowQr(signed, uid))
      .rejects.toThrow(/^SPLIT_HALVES_QR_UNREADABLE:/);
  });

  it("keeps server failures distinct from image-quality failures in host guidance", () => {
    for (const code of ["SPLIT_HALVES_QR_STORAGE_UNAVAILABLE", "SPLIT_HALVES_QR_SERVER_UNAVAILABLE"]) {
      const issue = splitQrPreflightFeedback(code);
      expect(issue.shouldKeepUpload).toBe(true);
      expect(issue.message).not.toMatch(/blurry|clearer|re-upload|upload a smaller/i);
    }
    expect(splitQrPreflightFeedback("SPLIT_HALVES_QR_UNREADABLE").shouldKeepUpload).toBe(false);
  });
});
