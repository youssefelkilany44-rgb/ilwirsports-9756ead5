/**
 * Web admin downloads use the exact seller-centre templates from the bundled
 * Vite asset URLs. Cloudflare Workers cannot read repo files via node:fs,
 * so server-side fallback workbooks lost version rows and cell validations.
 * Never fall back to a fake seller-compatible workbook on a failed template fetch.
 */
import tiktokTemplateUrl from "@/assets/marketplaces/tiktok-20261024.xlsx?url";
import shopeeTemplateUrl from "@/assets/marketplaces/shopee-2026-10-29.xlsx?url";
import { buildMarketplaceWorkbook, type MarketplaceFormat } from "./marketplace-template";

type RowValue = string | number | null | undefined;
export type MarketplaceBrowserPayload = {
  rawRows: RowValue[][];
  keyedRows: Array<Record<string, RowValue>>;
  rejected: Array<{ product: string; sku: string; reason: string }>;
};

export async function buildOfficialMarketplaceDownload(
  format: MarketplaceFormat,
  result: MarketplaceBrowserPayload,
  fetchTemplate: typeof fetch = fetch,
): Promise<Uint8Array> {
  if (
    !Array.isArray(result.rawRows) ||
    !Array.isArray(result.keyedRows) ||
    !Array.isArray(result.rejected) ||
    result.rawRows.length !== result.keyedRows.length
  ) {
    throw new Error("Seller export rows are incomplete; retry the export.");
  }
  const path = format === "tiktok" ? tiktokTemplateUrl : shopeeTemplateUrl;
  const response = await fetchTemplate(path, { credentials: "same-origin" });
  if (!response.ok) {
    throw new Error("Official marketplace template is unavailable; no invalid workbook was downloaded.");
  }
  const template = new Uint8Array(await response.arrayBuffer());
  if (template.length < 30_000 || template[0] !== 0x50 || template[1] !== 0x4b) {
    throw new Error("Official marketplace template failed its integrity check.");
  }
  return buildMarketplaceWorkbook(format, result.rawRows, result.rejected, template, result.keyedRows);
}

export function saveMarketplaceWorkbook(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes as BlobPart], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
