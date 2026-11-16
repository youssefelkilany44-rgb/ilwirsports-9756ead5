import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { csvSpreadsheetCell } from "@/lib/csv-safe";
import { serializeCSV } from "@/lib/admin-export";
import { buildVenueCoverageCsv } from "@/lib/venue-coverage-export";
import type { VenueCoverageReport } from "@/lib/venues.functions";

describe("Spec036 R169 spreadsheet CSV formula safety", () => {
  it.each([
    "=2+2",
    "+SUM(A1)",
    "-3",
    "@LINK",
    "  =SUM(A1:A2)",
    "\t=2+2",
    "\r+2",
    "\n@cmd",
    "＝4",
    "＋9",
    "－1",
    "＠cmd",
    "\u200B=1+1",
    "\uFEFF-1",
  ])("protects untrusted text prefix %j", (value) => {
    const cell = csvSpreadsheetCell(value);
    expect(cell).toBe(`"\t${value}"`);
    expect(cell[0]).toBe('"');
  });

  it("RFC-quotes commas, embedded quotes, and line breaks; keeps numeric values numeric", () => {
    expect(csvSpreadsheetCell('safe, "name"')).toBe('"safe, ""name"""');
    expect(csvSpreadsheetCell("name\nother")).toBe('"name\nother"');
    expect(csvSpreadsheetCell(0)).toBe("0");
    expect(csvSpreadsheetCell(-5)).toBe("-5");
    expect(csvSpreadsheetCell(null)).toBe('""');
    expect(csvSpreadsheetCell("hello")).toBe('"hello"');
  });

  it("retains admin export's existing Excel-resistant output", () => {
    expect(serializeCSV([["=1+1", " +SUM(A1)", "-2", "@cmd", "＝4", "07", 'a,"b', 2]])).toBe(
      '"\t=1+1","\t +SUM(A1)","\t-2","\t@cmd","\t＝4","07","a,""b",2',
    );
  });

  it("escapes hostile venue name/region as a single safe field, preserving counts", () => {
    const report = {
      generated_at: "2026-11-16T06:00:00Z",
      totals: {
        venues: 7,
        cities_covered: 1,
        countries_covered: 1,
        countries_in_target_market: 1,
        countries_with_zero_coverage: 1,
        cities_with_zero_coverage: 1,
      },
      rows: [
        { ecosystem: "=cmd", country: "Malaysia", state: " ＝4", city: "+SUM(A1)", venue_count: 7 },
      ],
      empty_countries: [{ ecosystem: "Other", country: "＠escape" }],
      empty_cities: [{ ecosystem: "Football", country: "Malaysia", city: "-2" }],
    } as unknown as VenueCoverageReport;
    const csv = buildVenueCoverageCsv(report, { country: "MY", ecosystem: "", sportSlug: "" });
    expect(csv).toContain('"coverage","\t=cmd","Malaysia","\t ＝4","\t+SUM(A1)",7');
    expect(csv).toContain('"empty_country","Other","\t＠escape","","",0');
    expect(csv).toContain('"empty_city","Football","Malaysia","","\t-2",0');
    expect(csv).toContain('"# Filters","country=MY"');
  });

  it("quotes injected filter quotes/separators and never emits a new unquoted formula cell", () => {
    const report = {
      generated_at: "2026-11-16T06:00:00Z",
      totals: {
        venues: 0,
        cities_covered: 0,
        countries_covered: 0,
        countries_in_target_market: 0,
        countries_with_zero_coverage: 0,
        cities_with_zero_coverage: 0,
      },
      rows: [],
      empty_countries: [],
      empty_cities: [],
    } as unknown as VenueCoverageReport;
    const csv = buildVenueCoverageCsv(report, {
      country: 'MY",=2+2',
      ecosystem: "",
      sportSlug: "",
    });
    expect(csv).toContain('"# Filters","country=MY"",=2+2"');
    expect(csv).toContain('"empty_audit","","","","",0');
    expect(csv).not.toContain('country=MY",=2+2');
  });

  it("store analytics export applies spreadsheet safety to its version labels", () => {
    const source = readFileSync(resolve(process.cwd(), "src/routes/admin.store.analytics.tsx"), "utf8");
    expect(source).toContain('import { csvSpreadsheetCell } from "@/lib/csv-safe";');
    expect(source).toContain(".map((r) => r.map(csvSpreadsheetCell).join(\",\"))");
  });

  it("host poll questions and options use the same cell-by-cell serializer", () => {
    const source = readFileSync(resolve(process.cwd(), "src/lib/host-ops.functions.ts"), "utf8");
    const poll = source.slice(
      source.indexOf("export const exportPollSummary"),
      source.indexOf("export const voteSessionPoll"),
    );
    expect(poll).toContain('["Question", row.question].map(csvSpreadsheetCell)');
    expect(poll).toContain("[label, votes, `${pct}%`].map(csvSpreadsheetCell)");
    expect(poll).not.toContain('label.replace(/"/g');
  });
});
