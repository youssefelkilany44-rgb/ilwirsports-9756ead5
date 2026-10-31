/**
 * OpenXML template processor for marketplace exports (TikTok Shop / Shopee).
 *
 * Uses `fflate` (0.8.3, Cloudflare Worker-safe, pure JS, zero native deps).
 * Reads the official seller-centre template .xlsx bytes, preserves all
 * non-data sheets, themes, styles, drawings, and headers, fills data rows
 * starting at the designated row using inline strings, and appends a
 * "Rejected" sheet.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

export type SheetHeaderInfo = {
  name: string;
  sheetId: number;
  relId: string;
};

export type ParsedHeaders = {
  row1Keys: Record<string, string>; // e.g. { "A": "category", "S": "parcel_weight" }
  row3Headers: Record<string, string>; // e.g. { "A": "Category", "S": "Package weight(g)" }
  columns: Array<{ col: string; key: string; header: string }>;
};

export type RejectedEntry = {
  product: string;
  sku: string;
  reason: string;
};

export type FillTemplateOptions = {
  targetSheetPath: string; // e.g. "xl/worksheets/sheet1.xml" or "xl/worksheets/sheet2.xml"
  startRow: number; // e.g. 6 for TikTok, 7 for Shopee
  rows: Array<Array<string | number | null | undefined>>;
  rejected?: RejectedEntry[];
};

export function columnLetter(index: number): string {
  let n = index;
  let out = "";
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

export function escapeXml(value: unknown): string {
  if (value == null) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

/** Parse sheet definitions from xl/workbook.xml */
export function readWorkbookSheets(workbookXml: string): SheetHeaderInfo[] {
  const sheets: SheetHeaderInfo[] = [];
  const sheetRegex = /<sheet\b([^>]*)\/?>/g;
  let match;
  while ((match = sheetRegex.exec(workbookXml)) !== null) {
    const attrs = match[1];
    const name = attrs.match(/name="([^"]+)"/)?.[1] ?? "";
    const sheetId = parseInt(attrs.match(/sheetId="(\d+)"/)?.[1] ?? "0", 10);
    const relId = attrs.match(/r:id="([^"]+)"/)?.[1] ?? "";
    sheets.push({ name, sheetId, relId });
  }
  return sheets;
}

/** Parse shared strings table from xl/sharedStrings.xml */
export function readSharedStrings(sharedStringsXml: string): string[] {
  if (!sharedStringsXml) return [];
  const siMatches = sharedStringsXml.match(/<si>(.*?)<\/si>/gs) || [];
  return siMatches.map((si) => {
    const tMatches = [...si.matchAll(/<t[^>]*>(.*?)<\/t>/gs)].map((m) => m[1]);
    return tMatches.join("");
  });
}

/** Parse Row 1 (machine keys) and Row 3 (human headers) from worksheet XML */
export function parseSheetHeaders(sheetXml: string, sharedStrings: string[]): ParsedHeaders {
  const row1Keys: Record<string, string> = {};
  const row3Headers: Record<string, string> = {};

  const getRowCells = (targetRow: number): Record<string, string> => {
    const rowRegex = new RegExp(`<row\\b[^>]*r="${targetRow}"[^>]*>(.*?)</row>`, "s");
    const m = sheetXml.match(rowRegex);
    if (!m) return {};
    const rContent = m[1];
    const cellRegex = /<c\b([^>]*)>(?:<v>(.*?)<\/v>|<is><t>(.*?)<\/t><\/is>)?<\/c>/gs;
    const res: Record<string, string> = {};
    let cm;
    while ((cm = cellRegex.exec(rContent)) !== null) {
      const attrs = cm[1];
      const rRef = attrs.match(/r="([A-Z0-9]+)"/)?.[1] || "";
      const col = rRef.replace(/\d+$/, "");
      const t = attrs.match(/t="([^"]+)"/)?.[1];
      let val = cm[2] ?? cm[3] ?? "";
      if (t === "s") {
        const idx = parseInt(val, 10);
        val = sharedStrings[idx] ?? val;
      }
      res[col] = val;
    }
    return res;
  };

  const r1 = getRowCells(1);
  const r3 = getRowCells(3);

  // Collect all unique columns in order
  const cols = Array.from(new Set([...Object.keys(r1), ...Object.keys(r3)])).sort((a, b) => {
    if (a.length !== b.length) return a.length - b.length;
    return a.localeCompare(b);
  });

  const columns = cols.map((col) => ({
    col,
    key: r1[col] ?? "",
    header: r3[col] ?? "",
  }));

  return {
    row1Keys: r1,
    row3Headers: r3,
    columns,
  };
}

/**
 * Append or replace the "Rejected" worksheet in the zip files.
 */
export function appendRejectedSheet(
  files: Record<string, Uint8Array>,
  rejected: RejectedEntry[],
): void {
  const rejSheetPath = "xl/worksheets/sheetRejected.xml";
  const rejRowXmls: string[] = [];

  // Header row
  rejRowXmls.push(
    `<row r="1">` +
      `<c r="A1" t="inlineStr"><is><t>Product</t></is></c>` +
      `<c r="B1" t="inlineStr"><is><t>SKU</t></is></c>` +
      `<c r="C1" t="inlineStr"><is><t>Reason</t></is></c>` +
    `</row>`,
  );

  rejected.forEach((r, idx) => {
    const rNum = idx + 2;
    rejRowXmls.push(
      `<row r="${rNum}">` +
        `<c r="A${rNum}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(r.product)}</t></is></c>` +
        `<c r="B${rNum}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(r.sku)}</t></is></c>` +
        `<c r="C${rNum}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(r.reason)}</t></is></c>` +
      `</row>`,
    );
  });

  const rejSheetXml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<cols>` +
    `<col min="1" max="1" width="36" customWidth="1"/>` +
    `<col min="2" max="2" width="24" customWidth="1"/>` +
    `<col min="3" max="3" width="54" customWidth="1"/>` +
    `</cols>` +
    `<sheetData>${rejRowXmls.join("")}</sheetData>` +
    `</worksheet>`;

  files[rejSheetPath] = strToU8(rejSheetXml);

  // Update xl/workbook.xml
  let wbXml = strFromU8(files["xl/workbook.xml"]);
  const sheetIds = [...wbXml.matchAll(/sheetId="(\d+)"/g)].map((x) => parseInt(x[1], 10));
  const nextSheetId = Math.max(0, ...sheetIds) + 1;
  const rejRelId = "rIdRejected";

  if (!wbXml.includes('name="Rejected"')) {
    wbXml = wbXml.replace(
      /<\/sheets>/,
      `<sheet name="Rejected" sheetId="${nextSheetId}" r:id="${rejRelId}"/></sheets>`,
    );
    files["xl/workbook.xml"] = strToU8(wbXml);
  }

  // Update xl/_rels/workbook.xml.rels
  let wbRelsXml = strFromU8(files["xl/_rels/workbook.xml.rels"]);
  if (!wbRelsXml.includes(rejRelId)) {
    wbRelsXml = wbRelsXml.replace(
      /<\/Relationships>/,
      `<Relationship Id="${rejRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheetRejected.xml"/></Relationships>`,
    );
    files["xl/_rels/workbook.xml.rels"] = strToU8(wbRelsXml);
  }

  // Update [Content_Types].xml
  let ctXml = strFromU8(files["[Content_Types].xml"]);
  if (!ctXml.includes("sheetRejected.xml")) {
    ctXml = ctXml.replace(
      /<\/Types>/,
      `<Override PartName="/xl/worksheets/sheetRejected.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    );
    files["[Content_Types].xml"] = strToU8(ctXml);
  }
}

/**
 * Fill a marketplace template with product rows while preserving all
 * non-data sheets, formulas, instructions, and styles.
 */
export function fillMarketplaceTemplate(
  templateBytes: Uint8Array,
  options: FillTemplateOptions,
): Uint8Array {
  const files = unzipSync(templateBytes);
  const { targetSheetPath, startRow, rows, rejected = [] } = options;

  if (!files[targetSheetPath]) {
    throw new Error(`Target worksheet not found in template: ${targetSheetPath}`);
  }

  const sheetXml = strFromU8(files[targetSheetPath]);

  // Keep all header rows that come before startRow
  const rowRegex = /<row\b[^>]*r="(\d+)"[^>]*>.*?<\/row>/gs;
  const headerRows: string[] = [];
  let m;
  while ((m = rowRegex.exec(sheetXml)) !== null) {
    const rNum = parseInt(m[1], 10);
    if (rNum < startRow) {
      headerRows.push(m[0]);
    }
  }

  // Build new data rows
  const newRowXmls: string[] = [];
  rows.forEach((row, idx) => {
    const rNum = startRow + idx;
    const cellXmls: string[] = [];
    row.forEach((cellVal, colIdx) => {
      if (cellVal === null || cellVal === undefined || cellVal === "") return;
      const ref = `${columnLetter(colIdx)}${rNum}`;
      if (typeof cellVal === "number" && Number.isFinite(cellVal)) {
        cellXmls.push(`<c r="${ref}"><v>${cellVal}</v></c>`);
      } else {
        cellXmls.push(
          `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cellVal)}</t></is></c>`,
        );
      }
    });
    newRowXmls.push(`<row r="${rNum}">${cellXmls.join("")}</row>`);
  });

  const newSheetData = `<sheetData>${headerRows.join("")}${newRowXmls.join("")}</sheetData>`;
  const updatedSheetXml = sheetXml.replace(/<sheetData>.*?<\/sheetData>/s, newSheetData);
  files[targetSheetPath] = strToU8(updatedSheetXml);

  // Add Rejected worksheet
  appendRejectedSheet(files, rejected);

  return zipSync(files, { level: 6 });
}
