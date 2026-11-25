// @vitest-environment node
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { initPhoton, PhotonImage } from "@cf-wasm/photon/others";
import { inspectStaticGlb } from "@/lib/store/media-glb";
import { verifyStaticGlb } from "@/lib/store/media-glb.server";
import * as raster from "@/lib/store/media-raster.server";
import { addImage, headerOnlyPng, packGlb, triangleFixture } from "./fixtures/media-glb";

beforeAll(async () => {
  if (!initPhoton.initialized) {
    await initPhoton({
      module_or_path: new Uint8Array(
        readFileSync("node_modules/@cf-wasm/photon/dist/lib/photon_rs_bg.wasm"),
      ),
    });
  } else {
    await initPhoton.ensure();
  }
});
afterEach(() => vi.restoreAllMocks());

function realImage(mime: "image/png" | "image/jpeg", width = 2, height = 3): Uint8Array {
  const pixels = new Uint8Array(width * height * 4).fill(255);
  const image = new PhotonImage(pixels, width, height);
  try {
    return mime === "image/png" ? image.get_bytes() : image.get_bytes_jpeg(80);
  } finally {
    image.free();
  }
}
function packedWithImage(bytes: Uint8Array, mime = "image/png", copies = 1): Uint8Array {
  const fixture = triangleFixture({ uvs: true });
  addImage(fixture, bytes, mime, copies);
  return packGlb(fixture.json, fixture.binary);
}

describe("server GLB receipt inspection", () => {
  it.each(["image/png", "image/jpeg"] as const)(
    "actually decodes embedded %s before issuing deterministic counts",
    async (mime) => {
      const bytes = packedWithImage(realImage(mime), mime, 2);
      const first = await verifyStaticGlb(bytes);
      const second = await verifyStaticGlb(bytes);
      expect(first).toEqual(second);
      expect(first).toMatchObject({
        policyVersion: 1,
        textureCount: 2,
        texturePixels: 12,
        worldBounds: { min: [0, 0, 0], max: [1, 1, 0] },
      });
      expect(Object.keys(first).sort()).toEqual([
        "geometryBytes",
        "materialCount",
        "meshCount",
        "nodeCount",
        "policyVersion",
        "primitiveCount",
        "textureCount",
        "texturePixels",
        "triangleCount",
        "vertexCount",
        "worldBounds",
      ]);
    },
  );

  it("sums actual decoded pixels of every image, including unused embedded resources", async () => {
    const fixture = triangleFixture({ uvs: true });
    addImage(fixture, realImage("image/png", 2, 3));
    addImage(fixture, realImage("image/jpeg", 3, 4), "image/jpeg", 0);
    const summary = await verifyStaticGlb(packGlb(fixture.json, fixture.binary));
    expect(summary.textureCount).toBe(1);
    expect(summary.texturePixels).toBe(18);
  });

  it("accepts untextured geometry without invoking a raster decoder", async () => {
    const decoder = vi.spyOn(raster, "verifyRaster");
    const fixture = triangleFixture();
    const summary = await verifyStaticGlb(packGlb(fixture.json, fixture.binary));
    expect(summary.texturePixels).toBe(0);
    expect(decoder).not.toHaveBeenCalled();
  });

  it.each([
    ["image/png", headerOnlyPng()],
    [
      "image/jpeg",
      new Uint8Array([255, 216, 255, 192, 0, 17, 8, 0, 2, 0, 2, 3, 1, 17, 0, 2, 17, 1, 3, 17, 1]),
    ],
  ] as const)(
    "rejects %s bytes that pass header inspection but have no decodable pixels",
    async (mime, bytes) => {
      const packed = packedWithImage(bytes, mime);
      expect(inspectStaticGlb(packed).headerTexturePixels).toBe(4);
      await expect(verifyStaticGlb(packed)).rejects.toThrow(
        "an embedded texture cannot be decoded",
      );
    },
  );

  it("can verify a valid texture after a malformed texture was refused", async () => {
    await expect(verifyStaticGlb(packedWithImage(headerOnlyPng()))).rejects.toThrow(/decoded/);
    expect((await verifyStaticGlb(packedWithImage(realImage("image/png")))).texturePixels).toBe(6);
  });

  it("decodes sequentially, so aggregate image memory does not fan out", async () => {
    const fixture = triangleFixture({ uvs: true });
    addImage(fixture, headerOnlyPng(2, 3));
    addImage(fixture, headerOnlyPng(2, 3));
    let releaseFirst!: (size: { width: number; height: number }) => void;
    const first = new Promise<{ width: number; height: number }>((resolve) => {
      releaseFirst = resolve;
    });
    const decoder = vi
      .spyOn(raster, "verifyRaster")
      .mockReturnValueOnce(first)
      .mockResolvedValueOnce({ width: 2, height: 3 });
    const pending = verifyStaticGlb(packGlb(fixture.json, fixture.binary));
    expect(decoder).toHaveBeenCalledTimes(1);
    releaseFirst({ width: 2, height: 3 });
    expect((await pending).texturePixels).toBe(12);
    expect(decoder).toHaveBeenCalledTimes(2);
  });

  it.each([
    { width: 3, height: 2 },
    { width: NaN, height: 3 },
    { width: 2.5, height: 3 },
  ])("fails closed when decoded dimensions differ from inspected dimensions", async (size) => {
    vi.spyOn(raster, "verifyRaster").mockResolvedValueOnce(size);
    await expect(verifyStaticGlb(packedWithImage(headerOnlyPng(2, 3)))).rejects.toThrow(
      /dimensions/,
    );
  });

  it("does not decode before rejecting external resources or a header pixel bomb", async () => {
    const decoder = vi.spyOn(raster, "verifyRaster");
    const fixture = triangleFixture();
    fixture.json.buffers[0].uri = "https://untrusted.example/private.bin";
    await expect(verifyStaticGlb(packGlb(fixture.json, fixture.binary))).rejects.toThrow(/URIs/);
    await expect(
      verifyStaticGlb(packedWithImage(headerOnlyPng(1600, 1600), "image/png", 2)),
    ).rejects.toThrow(/megapixels/);
    expect(decoder).not.toHaveBeenCalled();
  });

  it("sanitizes decoder failures and stops before later images", async () => {
    const decoder = vi
      .spyOn(raster, "verifyRaster")
      .mockRejectedValueOnce(new Error("private decoder internals"));
    const fixture = triangleFixture({ uvs: true });
    addImage(fixture, headerOnlyPng());
    addImage(fixture, headerOnlyPng());
    await expect(verifyStaticGlb(packGlb(fixture.json, fixture.binary))).rejects.toEqual(
      new Error("Unsupported GLB: an embedded texture cannot be decoded."),
    );
    expect(decoder).toHaveBeenCalledTimes(1);
  });
});
