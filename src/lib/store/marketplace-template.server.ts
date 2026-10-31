/**
 * Server-only marketplace template loader.
 *
 * Reads official binary .xlsx template files from src/assets/marketplaces.
 * Only imported by server functions.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { MarketplaceFormat } from "./marketplace-template";

/** Load template binary bytes from repository assets */
export function loadMarketplaceTemplateBytes(format: MarketplaceFormat): Uint8Array | null {
  try {
    const filename =
      format === "tiktok"
        ? "tiktok-20261024.xlsx"
        : "shopee-2026-10-29.xlsx";

    const candidates: string[] = [
      path.resolve(process.cwd(), "src/assets/marketplaces", filename),
      path.resolve(process.cwd(), "dist/assets/marketplaces", filename),
    ];

    try {
      const moduleDir = path.dirname(fileURLToPath(import.meta.url));
      candidates.push(path.resolve(moduleDir, "../../assets/marketplaces", filename));
    } catch {
      // import.meta.url may not resolve to file:// in bundled Worker runtime
    }

    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        const buf = fs.readFileSync(candidate);
        return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
      }
    }
  } catch {
    // Graceful fallback to exact-column workbook builder if filesystem is unavailable
  }
  return null;
}
