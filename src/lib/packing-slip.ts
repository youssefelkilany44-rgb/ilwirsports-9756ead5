import { strToU8, zipSync } from "fflate";

/**
 * What goes on a packing slip, decided once and testable without a printer.
 *
 * The admin had no way to produce anything for the box. The interesting rule is
 * not layout, it is WHICH LINES BELONG: a packing slip is an instruction to a
 * human holding a parcel, so a digital Power-Up or a membership has no business
 * on it. Printing "1× XP Boost" next to a jersey invites someone to hunt the
 * shelf for a thing that does not physically exist, and — worse — a slip listing
 * 3 lines for a box containing 1 item reads as a short-shipped order.
 *
 * Digital lines are not dropped silently: they are summarised separately so the
 * packer can see the order was bigger than the box, and so an all-digital order
 * prints a slip that says plainly that nothing ships.
 */

export type SlipItem = {
  id?: string;
  product_title?: string | null;
  variant_label?: string | null;
  quantity?: number | null;
  unit_price_cents?: number | null;
  /** "physical" | "digital" | "power_up" — resolved by getOrderDetailAdmin. */
  product_kind?: string | null;
  product_kind_verified?: boolean;
  customer_input_snapshot?: {
    values?: Record<string, string>;
    display?: Array<{ id: string; label: string; value: string }>;
  } | null;
  printing_started_at?: string | null;
  manufacturing_tracked?: boolean | null;
  restock_disposition?: string | null;
};

export function manufacturingExportRows(
  orderId: string,
  items: readonly SlipItem[],
): (string | number)[][] {
  return [
    [
      "Order ID",
      "Item ID",
      "Product",
      "Package / size",
      "Quantity",
      "Mode",
      "Printed name",
      "Player number",
      "Printing",
      "Restock",
    ],
    ...items.filter((item) => item.product_kind === "physical" && item.product_kind_verified !== false && item.manufacturing_tracked === true).map((item) => {
      const values = item.customer_input_snapshot?.values;
      return [
        orderId,
        item.id ?? "",
        item.product_title ?? "",
        item.variant_label ?? "",
        item.quantity ?? 0,
        values?.personalization_mode ?? "",
        values?.printed_name ?? "",
        values?.player_number ?? "",
        item.printing_started_at
          ? "started"
          : item.manufacturing_tracked
            ? "not started"
            : "unknown",
        item.restock_disposition ?? "",
      ];
    }),
  ];
}

function escapeXml(value: string): string {
  const xmlSafe = Array.from(value)
    .filter((character) => {
      const codePoint = character.codePointAt(0)!;
      return (
        codePoint === 0x9 ||
        codePoint === 0xa ||
        codePoint === 0xd ||
        (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
        (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
        (codePoint >= 0x10000 && codePoint <= 0x10ffff)
      );
    })
    .join("");
  return xmlSafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnName(index: number): string {
  let value = index + 1;
  let name = "";
  while (value > 0) {
    value--;
    name = String.fromCharCode(65 + (value % 26)) + name;
    value = Math.floor(value / 26);
  }
  return name;
}

export function manufacturingWorkbookBytes(
  rows: readonly (readonly (string | number)[])[],
): Uint8Array {
  const sheetRows = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((value, columnIndex) => {
          const ref = `${columnName(columnIndex)}${rowIndex + 1}`;
          if (typeof value === "number" && Number.isFinite(value)) {
            return `<c r="${ref}"><v>${value}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(value ?? ""))}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join("");
  const files = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Default Extension="xml" ContentType="application/xml"/>
        <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
        <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
      </Types>`),
    "_rels/.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
      </Relationships>`),
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
        <sheets><sheet name="Manufacturing" sheetId="1" r:id="rId1"/></sheets>
      </workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
      </Relationships>`),
    "xl/worksheets/sheet1.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
      <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`),
  };
  return zipSync(files);
}

export function downloadManufacturingWorkbook(
  filename: string,
  rows: readonly (readonly (string | number)[])[],
): void {
  const bytes = manufacturingWorkbookBytes(rows);
  const blob = new Blob([bytes.slice().buffer as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function formatFrozenItemSummary(items: readonly SlipItem[]): string {
  if (items.length === 0) return "Your ILWIR order";
  return items
    .map((item) => {
      const details = item.customer_input_snapshot?.display ?? [];
      const print = details.map((entry) => `${entry.label}: ${entry.value}`).join(" / ");
      return (
        `${item.product_title ?? "Item"}${item.variant_label ? ` (${item.variant_label})` : ""} x ${item.quantity ?? 1}` +
        (print ? ` - ${print}` : "")
      );
    })
    .join(" | ");
}

/** Kinds that never travel in a box. */
const DIGITAL_KINDS = new Set(["digital", "power_up", "membership"]);

export function isDigitalItem(item: SlipItem): boolean {
  return DIGITAL_KINDS.has((item.product_kind ?? "physical").trim().toLowerCase());
}

export type PackingSlip = {
  /** Lines a human physically puts in the box. */
  physical: SlipItem[];
  /** Lines that activate in the account instead. */
  digital: SlipItem[];
  /** Total units to pick — the number the packer counts against. */
  unitsToPack: number;
  /** Nothing ships: the whole order is digital. */
  shipsNothing: boolean;
  /** Some of it ships and some of it does not — the packer should know. */
  mixed: boolean;
};

export function buildPackingSlip(items: readonly SlipItem[] | null | undefined): PackingSlip {
  const all = items ?? [];
  const physical = all.filter((i) => !isDigitalItem(i));
  const digital = all.filter((i) => isDigitalItem(i));
  const unitsToPack = physical.reduce((sum, i) => sum + Math.max(0, i.quantity ?? 0), 0);
  return {
    physical,
    digital,
    unitsToPack,
    shipsNothing: physical.length === 0 && all.length > 0,
    mixed: physical.length > 0 && digital.length > 0,
  };
}

/** Human order reference. The full UUID is unreadable across a warehouse. */
export function orderReference(orderId: string | null | undefined): string {
  const raw = (orderId ?? "").replace(/-/g, "");
  return raw ? `#${raw.slice(0, 8).toUpperCase()}` : "#—";
}

/** Postal address block, blank lines removed so the slip never prints a gap. */
export function addressLines(order: {
  shipping_name?: string | null;
  shipping_address?: string | null;
  shipping_city?: string | null;
  shipping_postcode?: string | null;
  shipping_country?: string | null;
  shipping_phone?: string | null;
}): string[] {
  const cityLine = [order.shipping_postcode, order.shipping_city]
    .map((v) => (v ?? "").trim())
    .filter(Boolean)
    .join(" ");
  return [
    order.shipping_name,
    order.shipping_address,
    cityLine,
    order.shipping_country,
    order.shipping_phone,
  ]
    .map((v) => (v ?? "").toString().trim())
    .filter(Boolean);
}
