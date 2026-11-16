import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { VenueCoverageReport } from "@/lib/venues.functions";
import { csvSpreadsheetCell } from "@/lib/csv-safe";

type Filters = { country: string; ecosystem: string; sportSlug: string };

function filtersLabel(f: Filters) {
  const parts: string[] = [];
  if (f.country) parts.push(`country=${f.country}`);
  if (f.ecosystem) parts.push(`ecosystem=${f.ecosystem}`);
  if (f.sportSlug) parts.push(`sport=${f.sportSlug}`);
  return parts.length ? parts.join(" · ") : "all markets";
}

function ts() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

const csvEscape = csvSpreadsheetCell;

function download(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Pure serializer for security regression tests; export action remains unchanged. */
export function buildVenueCoverageCsv(report: VenueCoverageReport, filters: Filters): string {
  const lines: string[] = [];
  lines.push(`# Venue Coverage Audit`);
  // These metadata values can contain untrusted city/filter text: encode as cells.
  lines.push(["# Generated", report.generated_at].map(csvEscape).join(","));
  lines.push(["# Filters", filtersLabel(filters)].map(csvEscape).join(","));
  lines.push(
    `# Totals: venues=${report.totals.venues}, cities_covered=${report.totals.cities_covered}, countries_covered=${report.totals.countries_covered}, countries_in_target=${report.totals.countries_in_target_market}, zero_countries=${report.totals.countries_with_zero_coverage}, zero_cities=${report.totals.cities_with_zero_coverage}`,
  );
  lines.push("");
  lines.push(["section", "ecosystem", "country", "state", "city", "venue_count"].join(","));

  for (const r of report.rows) {
    lines.push(
      ["coverage", r.ecosystem ?? "", r.country, r.state ?? "", r.city ?? "", r.venue_count]
        .map(csvEscape)
        .join(","),
    );
  }
  for (const c of report.empty_countries) {
    lines.push(["empty_country", c.ecosystem ?? "", c.country, "", "", 0].map(csvEscape).join(","));
  }
  for (const c of report.empty_cities) {
    lines.push(
      ["empty_city", c.ecosystem ?? "", c.country, "", c.city, 0].map(csvEscape).join(","),
    );
  }
  // Always emit explicit zero markers if the audit returned no rows so importers can verify empty-state.
  if (
    report.rows.length === 0 &&
    report.empty_countries.length === 0 &&
    report.empty_cities.length === 0
  ) {
    lines.push(["empty_audit", "", "", "", "", 0].map(csvEscape).join(","));
  }

  return lines.join("\n");
}

export function exportVenueCoverageCsv(report: VenueCoverageReport, filters: Filters) {
  download(
    `venue-coverage-${ts()}.csv`,
    new Blob([buildVenueCoverageCsv(report, filters)], { type: "text/csv" }),
  );
}

export function exportVenueCoveragePdf(report: VenueCoverageReport, filters: Filters) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const t = report.totals;
  doc.setFontSize(16);
  doc.text("Venue Coverage Audit", 40, 40);
  doc.setFontSize(10);
  doc.text(`Generated: ${report.generated_at}`, 40, 58);
  doc.text(`Filters: ${filtersLabel(filters)}`, 40, 72);
  doc.text(
    `Venues: ${t.venues}  ·  Cities covered: ${t.cities_covered}  ·  Countries covered: ${t.countries_covered}  ·  Zero-coverage countries: ${t.countries_with_zero_coverage}  ·  Zero-coverage cities: ${t.cities_with_zero_coverage}`,
    40,
    88,
  );

  autoTable(doc, {
    startY: 110,
    head: [["Ecosystem", "Country", "State", "City", "Venues"]],
    body: report.rows.length
      ? report.rows.map((r) => [
          r.ecosystem ?? "—",
          r.country,
          r.state ?? "—",
          r.city ?? "—",
          r.venue_count,
        ])
      : [["—", "—", "—", "—", "No venues for selected filters"]],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [30, 30, 30] },
  });

  autoTable(doc, {
    head: [["Countries with zero coverage"]],
    body: report.empty_countries.length
      ? report.empty_countries.map((c) => [`${c.country}${c.name ? ` — ${c.name}` : ""}`])
      : [["None — every targeted country has at least one venue"]],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [120, 30, 30] },
  });

  autoTable(doc, {
    head: [["Cities with zero coverage"]],
    body: report.empty_cities.length
      ? report.empty_cities.map((c) => [`${c.country} — ${c.city}`])
      : [["None — every targeted city has at least one venue"]],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [120, 30, 30] },
  });

  doc.save(`venue-coverage-${ts()}.pdf`);
}
