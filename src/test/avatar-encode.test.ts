import { describe, it, expect, vi } from "vitest";
import { encodeAvatarBlob, AVATAR_OUT_SIZE } from "@/lib/avatar-encode";

function makeCanvas(w: number, h: number, toBlobImpl: HTMLCanvasElement["toBlob"]) {
  return { width: w, height: h, toBlob: toBlobImpl } as unknown as HTMLCanvasElement;
}

describe("encodeAvatarBlob", () => {
  it("rejects non-512x512 canvases", async () => {
    const canvas = makeCanvas(256, 256, (cb) => cb(new Blob(["x"], { type: "image/webp" })));
    await expect(encodeAvatarBlob(canvas)).rejects.toThrow(/512x512/);
  });

  it("prefers webp when supported and returns a 512 square blob", async () => {
    const toBlob = vi.fn((cb: BlobCallback, type?: string) => {
      cb(new Blob(["w"], { type: type ?? "image/webp" }));
    });
    const canvas = makeCanvas(
      AVATAR_OUT_SIZE,
      AVATAR_OUT_SIZE,
      toBlob as HTMLCanvasElement["toBlob"],
    );
    const out = await encodeAvatarBlob(canvas);
    expect(out.mime).toBe("image/webp");
    expect(out.size).toBe(512);
    expect(out.blob.type).toBe("image/webp");
    expect(toBlob).toHaveBeenCalledTimes(1);
    expect(toBlob.mock.calls[0][1]).toBe("image/webp");
  });

  it("falls back to jpeg when webp encoder returns null", async () => {
    const toBlob = vi.fn((cb: BlobCallback, type?: string) => {
      if (type === "image/webp") return cb(null);
      cb(new Blob(["j"], { type: "image/jpeg" }));
    });
    const canvas = makeCanvas(
      AVATAR_OUT_SIZE,
      AVATAR_OUT_SIZE,
      toBlob as HTMLCanvasElement["toBlob"],
    );
    const out = await encodeAvatarBlob(canvas);
    expect(out.mime).toBe("image/jpeg");
    expect(out.blob.type).toBe("image/jpeg");
    expect(toBlob).toHaveBeenCalledTimes(2);
  });

  it("throws if both encoders fail", async () => {
    const toBlob: HTMLCanvasElement["toBlob"] = (cb) => cb(null);
    const canvas = makeCanvas(AVATAR_OUT_SIZE, AVATAR_OUT_SIZE, toBlob);
    await expect(encodeAvatarBlob(canvas)).rejects.toThrow(/both webp and jpeg/);
  });

  it("only exposes the processed blob (never the original file bytes)", async () => {
    const original = new Blob(["ORIGINAL_ORIGINAL_ORIGINAL"], { type: "image/png" });
    const processed = new Blob(["PROC"], { type: "image/webp" });
    const toBlob: HTMLCanvasElement["toBlob"] = (cb) => cb(processed);
    const canvas = makeCanvas(AVATAR_OUT_SIZE, AVATAR_OUT_SIZE, toBlob);
    const out = await encodeAvatarBlob(canvas);
    expect(out.blob).toBe(processed);
    expect(out.blob).not.toBe(original);
  });
});
