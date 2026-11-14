// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import QRCode from "qrcode";
import { initPhoton, PhotonImage } from "@cf-wasm/photon/others";

describe("Spec036 R79 — actual Photon WASM ABI, not a mock", () => {
  it("initializes with module_or_path and decodes QR PNG pixels", async () => {
    const wasm = readFileSync("node_modules/@cf-wasm/photon/dist/lib/photon_rs_bg.wasm");
    if (!initPhoton.initialized) {
      await initPhoton({ module_or_path: new Uint8Array(wasm) });
    } else {
      await initPhoton.ensure();
    }
    expect(initPhoton.ready).toBe(true);
    const png = new Uint8Array(await QRCode.toBuffer("ILWIR R79 QR WASM", {
      errorCorrectionLevel: "M",
      margin: 4,
      width: 128,
    }));
    const image = PhotonImage.new_from_byteslice(png);
    try {
      expect(image.get_width()).toBe(128);
      expect(image.get_height()).toBe(128);
      expect(image.get_raw_pixels().byteLength).toBe(128 * 128 * 4);
    } finally {
      image.free();
    }
  });
});
