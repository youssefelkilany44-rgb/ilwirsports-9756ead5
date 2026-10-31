/**
 * Server-only marketplace template loader.
 *
 * Reads official binary .xlsx template files from src/assets/marketplaces.
 * Cloudflare Workers / Node safe: only loaded by server functions.
 */
import fs from "node:fs";
import path from "node:path";
import type { MarketplaceFormat } from "./marketplace-template";

/** Load template binary bytes from filesystem */
export function loadMarketplaceTemplateBytes(format: MarketplaceFormat): Uint8Array | null {
  try {
    const filename =
      format === "tiktok"
        ? "tiktok-20261024.xlsx"
        : "shopee-2026-10-29.xlsx";

    const candidates = [
      path.resolve(process.cwd(), "src/assets/marketplaces", filename),
      path.resolve(process.cwd(), "dist/assets/marketplaces", filename),
      path.resolve(
        "C:/Users/joo/Downloads",
        format === "tiktok"
          ? "Tiktoksellercenter_batchupload_20261024_template.xlsx"
          : "Shopee_mass_upload_2026-10-29_basic_template.xlsx",
      ),
    ];

    for (const p of candidates) {
      if (fs.existsSync(p)) {
        const buf = fs.readFileSync(p);
        return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      }
    }
  } catch {
    // Graceful fallback if filesystem read fails
  }
  return null;
}
