/**
 * OpenXML template processor for marketplace exports (TikTok Shop / Shopee).
 *
 * Uses `fflate` (0.8.3, Cloudflare Worker-safe, pure JS, zero native deps).
 * Reads the official seller-centre template .xlsx bytes, inspects workbook
 * sheets + Row 1/Row 3 headers dynamically at export time, fills data rows by
 * header/key name while preserving non-data sheets, styles, and validations,
 * and appends a "Rejected" worksheet.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

export type SheetHeaderInfo = {
  name: string;
  sheetId: number;
  relId: string;
  targetPath: string;
};

export type ParsedHeaders = {
  row1Keys: Record<string, string>;
  row3Headers: Record<string, string>;
  columns: Array<{ col: string; colIndex: number; key: string; header: string }>;
};

export type RejectedEntry = {
  product: string;
  sku: string;
  reason: string;
};

export type FillTemplateOptions = {
  /** Preferred sheet name (e.g. "Template") or fallback path */
  preferredSheetNames?: string[];
  targetSheetPath: string;
  startRow: number;
  rows: Array<Array<string | number | null | undefined>>;
  /** Optional header/key -> value records so rows align dynamically to parsed template headers */
  keyedRows?: Array<Record<string, string | number | null | undefined>>;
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

export function columnIndexFromLetter(col: string): number {
  let idx = 0;
  for (let i = 0; i < col.length; i++) {
    idx = idx * 26 + (col.charCodeAt(i) - 64);
  }
  return idx - 1;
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

/** Parse sheet definitions and relationship targets from xl/workbook.xml + workbook.xml.rels */
export function readWorkbookSheets(
  workbookXml: string,
  workbookRelsXml?: string,
): SheetHeaderInfo[] {
  const relTargetById: Record<string, string> = {};
  if (workbookRelsXml) {
    const relRegex = /<Relationship\b([^>]*)\/?>/g;
    let rm;
    while ((rm = relRegex.exec(workbookRelsXml)) !== null) {
      const attrs = rm[1] ?? "";
      const id = attrs.match(/\bId="([^"]+)"/)?.[1];
      const target = attrs.match(/\bTarget="([^"]+)"/)?.[1];
      if (id && target) {
        const clean = target.replace(/^\/+/, "");
        relTargetById[id] = clean.startsWith("xl/") ? clean : `xl/${clean}`;
      }
    }
  }

  const sheets: SheetHeaderInfo[] = [];
  const sheetRegex = /<sheet\b([^>]*)\/?>/g;
  let match;
  while ((match = sheetRegex.exec(workbookXml)) !== null) {
    const attrs = match[1] ?? "";
    const name = attrs.match(/name="([^"]+)"/)?.[1] ?? "";
    const sheetId = parseInt(attrs.match(/sheetId="(\d+)"/)?.[1] ?? "0", 10);
    const relId = attrs.match(/r:id="([^"]+)"/)?.[1] ?? "";
    const targetPath = relTargetById[relId] ?? `xl/worksheets/sheet${sheetId || sheets.length + 1}.xml`;
    sheets.push({ name, sheetId, relId, targetPath });
  }
  return sheets;
}

/** Parse shared strings table from xl/sharedStrings.xml */
export function readSharedStrings(sharedStringsXml: string): string[] {
  if (!sharedStringsXml) return [];
  const siMatches = sharedStringsXml.match(/<si\b[^>]*>(.*?)<\/si>/gs) || [];
  return siMatches.map((si) => {
    const tMatches = [...si.matchAll(/<t(?:\s[^>]*)?>(.*?)<\/t>/gs)].map((m) => m[1] ?? "");
    return tMatches
      .join("")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&");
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
    const rContent = m[1] ?? "";
    const cellRegex = /<c\b([^>]*?)(?:\/>|>(.*?)<\/c>)/gs;
    const res: Record<string, string> = {};
    let cm;
    while ((cm = cellRegex.exec(rContent)) !== null) {
      const attrs = cm[1] ?? "";
      const inner = cm[2] ?? "";
      const rRef = attrs.match(/\br="([A-Z]+\d+)"/)?.[1] || "";
      const col = rRef.replace(/\d+$/, "");
      if (!col) continue;
      const t = attrs.match(/\bt="([^"]+)"/)?.[1];
      let val = "";
      if (t === "inlineStr") {
        val = [...inner.matchAll(/<t(?:\s[^>]*)?>(.*?)<\/t>/gs)].map((x) => x[1] ?? "").join("");
      } else {
        val = inner.match(/<v>(.*?)<\/v>/s)?.[1] ?? "";
        if (t === "s") {
          const idx = parseInt(val, 10);
          val = sharedStrings[idx] ?? val;
        }
      }
      res[col] = val;
    }
    return res;
  };

  const r1 = getRowCells(1);
  const r3 = getRowCells(3);

  const cols = Array.from(new Set([...Object.keys(r1), ...Object.keys(r3)])).sort(
    (a, b) => columnIndexFromLetter(a) - columnIndexFromLetter(b),
  );

  const columns = cols.map((col) => ({
    col,
    colIndex: columnIndexFromLetter(col),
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
 * Append or replace the "Rejected" worksheet in the zip files using canonical
 * OpenXML worksheet numbering (`sheet{N}.xml`).
 */
export function appendRejectedSheet(
  files: Record<string, Uint8Array>,
  rejected: RejectedEntry[],
): void {
  const existingWorksheetNums = Object.keys(files)
    .map((p) => p.match(/^xl\/worksheets\/sheet(\d+)\.xml$/)?.[1])
    .filter((n): n is string => Boolean(n))
    .map((n) => parseInt(n, 10));
  const nextWorksheetNum = Math.max(1, ...existingWorksheetNums) + 1;
  const rejFileName = `sheet${nextWorksheetNum}.xml`;
  const rejSheetPath = `xl/worksheets/${rejFileName}`;

  const rejRowXmls: string[] = [
    `<row r="1">` +
      `<c r="A1" t="inlineStr"><is><t>Product</t></is></c>` +
      `<c r="B1" t="inlineStr"><is><t>SKU</t></is></c>` +
      `<c r="C1" t="inlineStr"><is><t>Reason</t></is></c>` +
    `</row>`,
  ];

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

  let wbXml = strFromU8(files["xl/workbook.xml"]!);
  const sheetIds = [...wbXml.matchAll(/sheetId="(\d+)"/g)].map((x) => parseInt(x[1]!, 10));
  const nextSheetId = Math.max(0, ...sheetIds) + 1;
  const rejRelId = `rIdRejected${nextSheetId}`;

  if (!wbXml.includes('name="Rejected"')) {
    wbXml = wbXml.replace(
      /<\/sheets>/,
      `<sheet name="Rejected" sheetId="${nextSheetId}" r:id="${rejRelId}"/></sheets>`,
    );
    files["xl/workbook.xml"] = strToU8(wbXml);
  }

  let wbRelsXml = strFromU8(files["xl/_rels/workbook.xml.rels"]!);
  if (!wbRelsXml.includes(rejRelId)) {
    wbRelsXml = wbRelsXml.replace(
      /<\/Relationships>/,
      `<Relationship Id="${rejRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${rejFileName}"/></Relationships>`,
    );
    files["xl/_rels/workbook.xml.rels"] = strToU8(wbRelsXml);
  }

  let ctXml = strFromU8(files["[Content_Types].xml"]!);
  if (!ctXml.includes(`/xl/worksheets/${rejFileName}`)) {
    ctXml = ctXml.replace(
      /<\/Types>/,
      `<Override PartName="/xl/worksheets/${rejFileName}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    );
    files["[Content_Types].xml"] = strToU8(ctXml);
  }
}

/**
 * Fill a marketplace template with product rows by reading workbook sheet names
 * and Row 1 / Row 3 headers at export time.
 */
export function fillMarketplaceTemplate(
  templateBytes: Uint8Array,
  options: FillTemplateOptions,
): Uint8Array {
  const files = unzipSync(templateBytes);
  const {
    preferredSheetNames = ["Template"],
    targetSheetPath,
    startRow,
    rows,
    keyedRows,
    rejected = [],
  } = options;

  const wbXml = files["xl/workbook.xml"] ? strFromU8(files["xl/workbook.xml"]) : "";
  const wbRelsXml = files["xl/_rels/workbook.xml.rels"]
    ? strFromU8(files["xl/_rels/workbook.xml.rels"])
    : "";
  const sheets = wbXml ? readWorkbookSheets(wbXml, wbRelsXml) : [];
  const matchedSheet = sheets.find((s) =>
    preferredSheetNames.some((pref) => s.name.trim().toLowerCase() === pref.trim().toLowerCase()),
  );
  const resolvedSheetPath =
    matchedSheet && files[matchedSheet.targetPath] ? matchedSheet.targetPath : targetSheetPath;

  if (!files[resolvedSheetPath]) {
    throw new Error(`[template_sheet_missing] Target worksheet not found in template — expected ${resolvedSheetPath}`);
  }

  const sheetXml = strFromU8(files[resolvedSheetPath]);
  const sharedStringsXml = files["xl/sharedStrings.xml"]
    ? strFromU8(files["xl/sharedStrings.xml"])
    : "";
  const sharedStrings = readSharedStrings(sharedStringsXml);
  const parsedHeaders = parseSheetHeaders(sheetXml, sharedStrings);

  // Keep all header/instruction rows before startRow
  const rowRegex = /<row\b[^>]*r="(\d+)"[^>]*>.*?<\/row>/gs;
  const headerRows: string[] = [];
  let m;
  while ((m = rowRegex.exec(sheetXml)) !== null) {
    const rNum = parseInt(m[1]!, 10);
    if (rNum < startRow) {
      headerRows.push(m[0]);
    }
  }

  // Build new data rows: align by parsed template headers/keys when keyedRows provided
  const newRowXmls: string[] = [];
  const rowCount = keyedRows ? keyedRows.length : rows.length;

  for (let idx = 0; idx < rowCount; idx++) {
    const rNum = startRow + idx;
    const cellXmls: string[] = [];
    const keyed = keyedRows?.[idx];
    const positional = rows[idx] ?? [];

    if (keyed && parsedHeaders.columns.length > 0) {
      for (const colDef of parsedHeaders.columns) {
        const val =
          (colDef.key && colDef.key in keyed ? keyed[colDef.key] : undefined) ??
          (colDef.header && colDef.header in keyed ? keyed[colDef.header] : undefined) ??
          (colDef.header.trim() && colDef.header.trim() in keyed
            ? keyed[colDef.header.trim()]
            : undefined) ??
          positional[colDef.colIndex];
        if (val === null || val === undefined || val === "") continue;
        const ref = `${colDef.col}${rNum}`;
        if (typeof val === "number" && Number.isFinite(val)) {
          cellXmls.push(`<c r="${ref}"><v>${val}</v></c>`);
        } else {
          cellXmls.push(
            `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(val)}</t></is></c>`,
          );
        }
      }
    } else {
      positional.forEach((cellVal, colIdx) => {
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
    }

    newRowXmls.push(`<row r="${rNum}">${cellXmls.join("")}</row>`);
  }

  const newSheetData = `<sheetData>${headerRows.join("")}${newRowXmls.join("")}</sheetData>`;
  const updatedSheetXml = sheetXml.replace(/<sheetData(?:\s[^>]*)?>.*?<\/sheetData>|<sheetData\s*\/>/s, newSheetData);
  files[resolvedSheetPath] = strToU8(updatedSheetXml);

  appendRejectedSheet(files, rejected);

  return zipSync(files, { level: 6 });
}
