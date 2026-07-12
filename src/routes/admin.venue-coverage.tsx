import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { requireAdminSession } from "@/lib/admin-guard";
import { getVenueCoverageAuditFn, type VenueCoverageReport } from "@/lib/venues.functions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AlertTriangle, Globe2, MapPinOff, RefreshCw, Download, FileText } from "lucide-react";
import { exportVenueCoverageCsv, exportVenueCoveragePdf } from "@/lib/venue-coverage-export";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";

/**
 * Global Venue Coverage Audit (admin).
 *
 * Lists ecosystem → country → state → city venue counts AND the explicit
 * empty-state lists (countries-with-zero, cities-with-zero) for the
 * selected target market, so seeding decisions are data-driven.
 *
 * Stable E2E hooks (referenced by e2e/venue-badges-social-proof.spec.ts):
 *   - data-testid="venue-coverage-page"
 *   - data-testid="venue-coverage-total-venues"
 *   - data-testid="venue-coverage-empty-countries"
 *   - data-testid="venue-coverage-empty-cities"
 *   - data-testid="venue-coverage-row"
 *   - data-testid="venue-coverage-empty-country-row"
 *   - data-testid="venue-coverage-empty-city-row"
 */

export const Route = createFileRoute("/admin/venue-coverage")({
  head: () => ({
    meta: [
      { title: "Venue Coverage Audit · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.venue-coverage.beforeLoad", location.pathname);
  },
  component: AdminVenueCoveragePage,
});

function AdminVenueCoveragePage() {
  const [country, setCountry] = useState("");
  const [ecosystem, setEcosystem] = useState("");
  const [sportSlug, setSportSlug] = useState("");

  const fetchFn = useServerFn(getVenueCoverageAuditFn);
  const { data, isFetching, refetch, error } = useQuery<VenueCoverageReport>({
    queryKey: ["admin", "venue-coverage", country, ecosystem, sportSlug],
    queryFn: () =>
      fetchFn({
        data: {
          country: country.trim().length === 2 ? country.trim().toUpperCase() : null,
          ecosystem: ecosystem.trim() || null,
          sportSlug: sportSlug.trim() || null,
        },
      }),
  });

  const totals = data?.totals;
  const rows = data?.rows ?? [];

  // Group rows by ecosystem → country for the main table.
  const grouped = useMemo(() => {
    const m = new Map<string, VenueCoverageReport["rows"]>();
    for (const r of rows) {
      const key = `${r.ecosystem ?? "—"}|${r.country}`;
      const list = m.get(key) ?? [];
      list.push(r);
      m.set(key, list);
    }
    return [...m.entries()];
  }, [rows]);

  return (
    <div data-testid="venue-coverage-page" className="space-y-6 p-6">
      <AdminSurfaceGuide entryId="venue-coverage" />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Venue Coverage Audit</h1>
          <p className="text-sm text-mist">
            Ecosystem → Country → State → City venue counts with explicit empty-state rows.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => data && exportVenueCoverageCsv(data, { country, ecosystem, sportSlug })}
            disabled={!data || isFetching}
            data-testid="venue-coverage-export-csv"
          >
            <Download className="h-4 w-4" />
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => data && exportVenueCoveragePdf(data, { country, ecosystem, sportSlug })}
            disabled={!data || isFetching}
            data-testid="venue-coverage-export-pdf"
          >
            <FileText className="h-4 w-4" />
            PDF
          </Button>
          <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={isFetching ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            Refresh
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Input
          placeholder="Country (ISO-2 e.g. GB)"
          value={country}
          onChange={(e) => setCountry(e.target.value)}
        />
        <Input
          placeholder="Ecosystem (e.g. emea)"
          value={ecosystem}
          onChange={(e) => setEcosystem(e.target.value)}
        />
        <Input
          placeholder="Sport slug (e.g. football)"
          value={sportSlug}
          onChange={(e) => setSportSlug(e.target.value)}
        />
      </div>

      {error ? (
        <div
          className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4 text-rose-100"
          role="alert"
        >
          {(error as Error).message}
        </div>
      ) : null}

      <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat
          label="Total venues"
          value={totals?.venues ?? 0}
          testid="venue-coverage-total-venues"
        />
        <Stat label="Cities covered" value={totals?.cities_covered ?? 0} />
        <Stat label="Countries covered" value={totals?.countries_covered ?? 0} />
        <Stat
          label="Countries w/ 0 venues"
          value={totals?.countries_with_zero_coverage ?? 0}
          tone={totals && totals.countries_with_zero_coverage > 0 ? "warn" : "ok"}
        />
        <Stat
          label="Cities w/ 0 venues"
          value={totals?.cities_with_zero_coverage ?? 0}
          tone={totals && totals.cities_with_zero_coverage > 0 ? "warn" : "ok"}
        />
      </section>

      <section>
        <h2 className="mb-2 flex items-center gap-2 font-display text-lg font-semibold">
          <Globe2 className="h-4 w-4" /> Coverage by ecosystem / country / city
        </h2>
        <div className="overflow-x-auto rounded-2xl border border-white/10">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ecosystem</TableHead>
                <TableHead>Country</TableHead>
                <TableHead>State</TableHead>
                <TableHead>City</TableHead>
                <TableHead className="text-right">Venues</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {grouped.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-mist">
                    {isFetching ? "Loading…" : "No venues match the current filters."}
                  </TableCell>
                </TableRow>
              ) : (
                grouped.flatMap(([, group]) =>
                  group.map((r, i) => (
                    <TableRow
                      key={`${r.ecosystem}-${r.country}-${r.state}-${r.city}-${i}`}
                      data-testid="venue-coverage-row"
                    >
                      <TableCell>{r.ecosystem ?? "—"}</TableCell>
                      <TableCell className="uppercase">{r.country}</TableCell>
                      <TableCell>{r.state ?? "—"}</TableCell>
                      <TableCell>{r.city ?? "—"}</TableCell>
                      <TableCell className="text-right font-mono">{r.venue_count}</TableCell>
                    </TableRow>
                  )),
                )
              )}
            </TableBody>
          </Table>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div data-testid="venue-coverage-empty-countries">
          <h3 className="mb-2 flex items-center gap-2 font-display font-semibold">
            <AlertTriangle className="h-4 w-4 text-amber-300" />
            Countries with zero coverage ({data?.empty_countries.length ?? 0})
          </h3>
          <ul className="space-y-1 rounded-2xl border border-white/10 p-3 text-sm">
            {(data?.empty_countries ?? []).length === 0 ? (
              <li className="text-mist">All target-market countries have at least one venue.</li>
            ) : (
              (data?.empty_countries ?? []).map((c) => (
                <li
                  key={c.country}
                  data-testid="venue-coverage-empty-country-row"
                  className="flex justify-between"
                >
                  <span className="uppercase">{c.country}</span>
                  <span className="text-mist">{c.name ?? ""}</span>
                </li>
              ))
            )}
          </ul>
        </div>
        <div data-testid="venue-coverage-empty-cities">
          <h3 className="mb-2 flex items-center gap-2 font-display font-semibold">
            <MapPinOff className="h-4 w-4 text-amber-300" />
            Cities with zero coverage ({data?.empty_cities.length ?? 0})
          </h3>
          <ul className="space-y-1 rounded-2xl border border-white/10 p-3 text-sm">
            {(data?.empty_cities ?? []).length === 0 ? (
              <li className="text-mist">No configured default cities are missing venues.</li>
            ) : (
              (data?.empty_cities ?? []).map((c) => (
                <li
                  key={`${c.country}-${c.city}`}
                  data-testid="venue-coverage-empty-city-row"
                  className="flex justify-between"
                >
                  <span>{c.city}</span>
                  <span className="uppercase text-mist">{c.country}</span>
                </li>
              ))
            )}
          </ul>
        </div>
      </section>
    </div>
  );
}

function Stat({
  label,
  value,
  tone = "ok",
  testid,
}: {
  label: string;
  value: number;
  tone?: "ok" | "warn";
  testid?: string;
}) {
  const cls =
    tone === "warn"
      ? "border-amber-400/30 bg-amber-400/5 text-amber-100"
      : "border-white/10 bg-white/5 text-foreground";
  return (
    <div data-testid={testid} className={`rounded-2xl border p-4 ${cls}`}>
      <div className="text-[10px] uppercase tracking-[0.18em] text-mist">{label}</div>
      <div className="mt-1 font-display text-2xl font-bold">{value}</div>
    </div>
  );
}
