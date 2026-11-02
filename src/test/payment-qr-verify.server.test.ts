// @vitest-environment node
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PhotonImage } from "@cf-wasm/photon/node";
import QRCode from "qrcode";
import { crc16CcittFalse } from "@/lib/payment-qr-payload";
import { verifyAndStorePaymentQr, verifyPaymentQrBytes } from "@/lib/payment-qr-verify.server";
import { assertSafeUrl } from "@/lib/ssrf-guard.server";

vi.mock("@/lib/ssrf-guard.server", () => ({ assertSafeUrl: vi.fn(async () => {}) }));

const sourceUrl = "https://images.example.org/qr.png";
const redirectedUrl = "https://cdn.example.org/payment-qr.png";
let payload = "";
let imageBytes: { png: Uint8Array; jpeg: Uint8Array; webp: Uint8Array };

function pngHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  bytes.set([0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52], 8);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

function jpegHeader(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08,
    (height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00, 0xff, 0xd9,
  ]);
}

function webpHeader(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(30);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  bytes.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  bytes.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
  const view = new DataView(bytes.buffer);
  view.setUint32(4, 22, true);
  view.setUint32(16, 10, true);
  const widthMinusOne = width - 1;
  const heightMinusOne = height - 1;
  bytes[24] = widthMinusOne & 0xff;
  bytes[25] = (widthMinusOne >> 8) & 0xff;
  bytes[26] = (widthMinusOne >> 16) & 0xff;
  bytes[27] = heightMinusOne & 0xff;
  bytes[28] = (heightMinusOne >> 8) & 0xff;
  bytes[29] = (heightMinusOne >> 16) & 0xff;
  return bytes;
}

function tlv(id: string, value: string): string {
  return `${id}${value.length.toString().padStart(2, "0")}${value}`;
}

beforeAll(async () => {
  const merchantAccount = tlv("00", "A0000006150001");
  const body = [
    tlv("00", "01"),
    tlv("26", merchantAccount),
    tlv("53", "458"),
    tlv("58", "MY"),
    tlv("59", "ILWIR QR"),
    tlv("60", "KUALA LUMPUR"),
  ].join("");
  const checksumInput = `${body}6304`;
  payload = `${checksumInput}${crc16CcittFalse(checksumInput)}`;

  const png = new Uint8Array(
    await QRCode.toBuffer(payload, { errorCorrectionLevel: "M", margin: 4, width: 512 }),
  );
  const image = PhotonImage.new_from_byteslice(png);
  try {
    imageBytes = {
      png,
      jpeg: new Uint8Array(image.get_bytes_jpeg(95)),
      webp: new Uint8Array(image.get_bytes_webp()),
    };
  } finally {
    image.free();
  }
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => vi.unstubAllGlobals());

describe("payment QR image decoding", () => {
  it.each([
    ["PNG", "png"],
    ["JPEG", "jpeg"],
    ["WebP", "webp"],
  ] as const)("decodes a real Malaysian DuitNow QR from %s bytes", async (_label, format) => {
    const result = await verifyPaymentQrBytes(imageBytes[format]);
    expect(result).toMatchObject({
      ok: true,
      format,
      raw: payload,
      parsed: {
        kind: "emvco",
        countryCode: "MY",
        currencyNumeric: "458",
        isDuitNow: true,
        merchantName: "ILWIR QR",
      },
    });
  });

  it("rejects malformed, unsupported, and over-limit bytes before accepting a payload", async () => {
    await expect(verifyPaymentQrBytes(new Uint8Array([0, 1, 2, 3]))).resolves.toMatchObject({
      ok: false,
      code: "qr_unreadable",
    });
    await expect(
      verifyPaymentQrBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    ).resolves.toMatchObject({ ok: false, code: "qr_unreadable" });
    await expect(verifyPaymentQrBytes(new Uint8Array(5 * 1024 * 1024 + 1))).resolves.toMatchObject({
      ok: false,
      code: "image_too_large",
    });
  });

  it("rejects malformed and oversized PNG, JPEG, and WebP headers before Photon allocates pixels", async () => {
    const malformedHeaders = [
      new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x02]),
      new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]),
    ];
    const oversizedHeaders = [
      pngHeader(8193, 1),
      jpegHeader(4096, 2049),
      webpHeader(4096, 2049),
    ];
    const decode = vi.spyOn(PhotonImage, "new_from_byteslice");
    try {
      for (const bytes of malformedHeaders) {
        await expect(verifyPaymentQrBytes(bytes)).resolves.toMatchObject({
          ok: false,
          code: "qr_unreadable",
        });
      }
      for (const bytes of oversizedHeaders) {
        await expect(verifyPaymentQrBytes(bytes)).resolves.toMatchObject({
          ok: false,
          code: "image_too_large",
        });
      }
      expect(decode).not.toHaveBeenCalled();
    } finally {
      decode.mockRestore();
    }
  });

  it("rejects a decodable but non-payment QR through the strict EMV parser", async () => {
    const otherQr = new Uint8Array(await QRCode.toBuffer("ordinary text", { margin: 4, width: 512 }));
    await expect(verifyPaymentQrBytes(otherQr)).resolves.toMatchObject({
      ok: false,
      code: "not_payment_qr",
    });
  });

  it("rechecks manual redirects and derives stored MIME from image bytes", async () => {
    const upload = vi.fn(async () => ({ error: null }));
    const createSignedUrl = vi.fn(async () => ({ data: { signedUrl: "https://storage.example.org/qr" } }));
    const bucket = { upload, createSignedUrl };
    const supabaseAdmin = { storage: { from: vi.fn(() => bucket) } };
    const pngResponseBody = new ArrayBuffer(imageBytes.png.byteLength);
    new Uint8Array(pngResponseBody).set(imageBytes.png);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: redirectedUrl } }))
      .mockResolvedValueOnce(new Response(pngResponseBody, {
        headers: { "content-type": "image/webp" },
      }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await verifyAndStorePaymentQr({ imageUrl: sourceUrl, ownerUserId: "owner-id", supabaseAdmin });

    expect(result).toMatchObject({ ok: true, decodedBy: "jsqr", parsed: { isDuitNow: true } });
    expect(assertSafeUrl).toHaveBeenCalledWith(sourceUrl);
    expect(assertSafeUrl).toHaveBeenCalledWith(redirectedUrl);
    expect(fetchMock.mock.calls.map(([, options]) => options?.redirect)).toEqual(["manual", "manual"]);
    expect(upload).toHaveBeenCalledWith(
      expect.stringMatching(/\.png$/),
      imageBytes.png,
      { contentType: "image/png", upsert: false },
    );
  });

  it("revalidates each redirect and refuses more than five hops", async () => {
    const fetchMock = vi.fn(async (_url: string | URL | Request, _options?: RequestInit) =>
      new Response(null, {
        status: 302,
        headers: { location: "https://cdn.example.org/redirect-loop" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const supabaseAdmin = { storage: { from: vi.fn() } };

    const result = await verifyAndStorePaymentQr({ imageUrl: sourceUrl, ownerUserId: "owner-id", supabaseAdmin });

    expect(result).toMatchObject({ ok: false, code: "image_unreachable" });
    if (!result.ok) expect(result.reason).toContain("too many image redirects");
    expect(fetchMock).toHaveBeenCalledTimes(6);
    expect(assertSafeUrl).toHaveBeenCalledTimes(6);
    expect(fetchMock.mock.calls.every(([, options]) => options?.redirect === "manual")).toBe(true);
    expect(supabaseAdmin.storage.from).not.toHaveBeenCalled();
  });

  it("applies one bounded timeout to the complete redirect fetch", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn((_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const supabaseAdmin = { storage: { from: vi.fn() } };

    try {
      const pending = verifyAndStorePaymentQr({ imageUrl: sourceUrl, ownerUserId: "owner-id", supabaseAdmin });
      await vi.advanceTimersByTimeAsync(12_000);
      await expect(pending).resolves.toMatchObject({ ok: false, code: "image_unreachable" });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect((fetchMock.mock.calls[0]?.[1] as RequestInit).signal?.aborted).toBe(true);
      expect(supabaseAdmin.storage.from).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops and cancels a chunked MCP fetch above the 8 MB cap", async () => {
    let cancelled = false;
    const responseBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(8 * 1024 * 1024 + 1));
      },
      cancel() {
        cancelled = true;
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(responseBody, { status: 200 })));
    const supabaseAdmin = { storage: { from: vi.fn() } };

    const result = await verifyAndStorePaymentQr({ imageUrl: sourceUrl, ownerUserId: "owner-id", supabaseAdmin });

    expect(result).toMatchObject({ ok: false, code: "image_unreachable" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("max 8 MB");
    expect(cancelled).toBe(true);
    expect(supabaseAdmin.storage.from).not.toHaveBeenCalled();
  });
});
