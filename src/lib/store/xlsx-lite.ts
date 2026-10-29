/**
 * Minimal XLSX writer (OOXML + zip via fflate).
 *
 * Why hand-rolled: the app runs on Cloudflare Workers, where Node-only writers
 * (exceljs) do not run, and SheetJS' npm build is no longer the maintained
 * distribution. A spreadsheet with one header row and inline strings needs very
 * little of the format, and inline strings avoid a shared-string table.
 *
 * Pure and dependency-light: `fflate` is already in the bundle.
 */
import { strToU8, zipSync } from "fflate";

export type XlsxCell = string | number | null | undefined;
export type XlsxSheet = {
  name: string;
  rows: XlsxCell[][];
  /** Optional per-column widths in characters. */
  widths?: number[];
};

const MAX_ROWS = 100_000;
const MAX_COLS = 16_384;

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // Strip control characters XML 1.0 forbids; Excel refuses the file otherwise.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

/** 0 → A, 25 → Z, 26 → AA. */
export function columnLetter(index: number): string {
  let n = index;
  let out = "";
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

function sanitizeSheetName(name: string, fallback: string): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31);
  return cleaned || fallback;
}

function sheetXml(sheet: XlsxSheet): string {
  const rows = sheet.rows.slice(0, MAX_ROWS);
  const body: string[] = [];

  rows.forEach((cells, rowIndex) => {
    const r = rowIndex + 1;
    const parts: string[] = [];
    cells.slice(0, MAX_COLS).forEach((cell, colIndex) => {
      if (cell == null || cell === "") return;
      const ref = `${columnLetter(colIndex)}${r}`;
      if (typeof cell === "number" && Number.isFinite(cell)) {
        parts.push(`<c r="${ref}"><v>${cell}</v></c>`);
        return;
      }
      parts.push(`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(String(cell))}</t></is></c>`);
    });
    body.push(`<row r="${r}">${parts.join("")}</row>`);
  });

  const cols = sheet.widths?.length
    ? `<cols>${sheet.widths
        .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(6, Math.min(80, w))}" customWidth="1"/>`)
        .join("")}</cols>`
    : "";

  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    cols +
    `<sheetData>${body.join("")}</sheetData>` +
    `</worksheet>`
  );
}

function workbookXml(names: string[]): string {
  const sheets = names
    .map((name, i) => `<sheet name="${xmlEscape(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join("");
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
    `xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheets>${sheets}</sheets></workbook>`
  );
}

function workbookRels(count: number): string {
  const rels = Array.from({ length: count }, (_, i) =>
    `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
  ).join("");
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>`
  );
}

function contentTypes(count: number): string {
  const overrides = Array.from({ length: count }, (_, i) =>
    `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
  ).join("");
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
    overrides +
    `</Types>`
  );
}

const ROOT_RELS =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
  `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
  `</Relationships>`;

/** Build an .xlsx workbook. Throws when there are no sheets. */
export function buildXlsx(sheets: readonly XlsxSheet[]): Uint8Array {
  if (sheets.length === 0) throw new Error("XLSX_NO_SHEETS");

  const names = sheets.map((s, i) => sanitizeSheetName(s.name, `Sheet${i + 1}`));
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(contentTypes(sheets.length)),
    "_rels/.rels": strToU8(ROOT_RELS),
    "xl/workbook.xml": strToU8(workbookXml(names)),
    "xl/_rels/workbook.xml.rels": strToU8(workbookRels(sheets.length)),
  };
  sheets.forEach((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(sheetXml(sheet));
  });

  return zipSync(files, { level: 6 });
}

/** Rows from objects, using `columns` as the header order. */
export function rowsFromObjects(
  columns: readonly string[],
  rows: ReadonlyArray<Record<string, string | number>>,
): XlsxCell[][] {
  return [columns.slice(), ...rows.map((row) => columns.map((col) => row[col] ?? ""))];
}
