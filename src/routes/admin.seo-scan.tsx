/**
 * /admin/seo-scan — operator-facing crawl coverage + JSON-LD report.
 *
 * Pulls /api/public/seo-coverage and surfaces:
 *  - which public routes pass JSON-LD validation
 *  - which schema types they ship (SportsClub, SportsEvent, Person, ...)
 *  - whether each page includes the InternalLinkGraph cross-link block
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { suggestFix } from "@/lib/seo-jsonld-fixes";
import { SeoTabsQuickLinks } from "@/components/admin/SeoTabsQuickLinks";

type Finding = { type: string; missing: string[]; detail?: string };
type Row = {
  kind?: string;
  path: string;
  url: string;
  ok: boolean;
  errors: Finding[];
  validatedTypes: string[];
  hasInternalLinks: boolean;
};
type Report = { ok: boolean; count: number; passing: number; results: Row[] };

export const Route = createFileRoute("/admin/seo-scan")({
  head: () => ({
    meta: [{ title: "SEO scan — ILWIR" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: SeoScanPage,
});

function SeoScanPage() {
  const [bust, setBust] = useState(0);
  const q = useQuery<Report>({
    queryKey: ["seo-coverage", bust],
    queryFn: async () => {
      const r = await fetch(`/api/public/seo-coverage?b=${bust}`);
      if (!r.ok) throw new Error("Scan failed");
      return r.json();
    },
    staleTime: 60_000,
  });

  const r = q.data;
  const failing = r?.results.filter((x) => !x.ok) ?? [];

  return (
    <main className="min-h-dvh bg-background px-6 py-10 text-pearl">
      <div className="mx-auto max-w-5xl">
        <SeoTabsQuickLinks current="/admin/seo-scan" />
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
              ILWIR · SEO Operations
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold">SEO scan results</h1>
            <p className="mt-1 text-sm text-mist">
              JSON-LD + internal-link coverage across high-value public pages.
            </p>
          </div>
          <button
            onClick={() => setBust((b) => b + 1)}
            className="rounded-full border border-gold/30 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-pearl hover:border-gold"
          >
            Re-scan
          </button>
        </div>

        {q.isLoading && <p className="mt-10 text-sm text-mist">Crawling public pages…</p>}
        {q.isError && <p className="mt-10 text-sm text-red-400">Scan failed. Retry.</p>}

        {r && (
          <>
            <section className="mt-8 grid gap-3 md:grid-cols-3">
              <Stat label="Pages crawled" value={String(r.count)} />
              <Stat
                label="Passing"
                value={`${r.passing}/${r.count}`}
                good={r.passing === r.count}
              />
              <Stat
                label="Failing"
                value={String(r.count - r.passing)}
                bad={r.passing !== r.count}
              />
            </section>

            {failing.length > 0 && (
              <section className="mt-10">
                <h2 className="font-display text-lg font-bold">Issues</h2>
                <ul className="mt-3 space-y-3">
                  {failing.map((row) => (
                    <li
                      key={row.path}
                      className="rounded-xl border border-red-500/30 bg-card/40 p-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <Link
                          to={row.path as never}
                          className="font-mono text-sm text-pearl hover:text-gold"
                        >
                          {row.path}
                        </Link>
                        <span className="text-[10px] uppercase tracking-[0.2em] text-red-400">
                          {row.errors.length} issue{row.errors.length === 1 ? "" : "s"}
                        </span>
                      </div>
                      <ul className="mt-3 space-y-2 text-[12px]">
                        {row.errors.map((e, i) => (
                          <li
                            key={i}
                            className="rounded-lg border border-border/40 bg-background/40 p-3"
                          >
                            <div className="flex items-baseline justify-between gap-3">
                              <span className="font-mono text-pearl">{e.type}</span>
                              <span className="text-mist">missing: {e.missing.join(", ")}</span>
                            </div>
                            <p className="mt-1 text-[12px] leading-relaxed text-gold/90">
                              Fix: {suggestFix(e, { kind: row.kind, path: row.path })}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="mt-10">
              <h2 className="font-display text-lg font-bold">Crawl coverage</h2>
              <div className="mt-3 overflow-hidden rounded-xl border border-gold/20">
                <table className="w-full text-left text-sm">
                  <thead className="bg-card/60 text-[11px] uppercase tracking-[0.2em] text-mist">
                    <tr>
                      <th className="px-3 py-2">Path</th>
                      <th className="px-3 py-2">JSON-LD types</th>
                      <th className="px-3 py-2">Links</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.results.map((row) => (
                      <tr key={row.path} className="border-t border-border/40">
                        <td className="px-3 py-2 font-mono text-[12px]">{row.path}</td>
                        <td className="px-3 py-2 text-[12px] text-mist">
                          {row.validatedTypes.length
                            ? Array.from(new Set(row.validatedTypes)).join(", ")
                            : "—"}
                        </td>
                        <td className="px-3 py-2 text-[12px]">
                          {row.hasInternalLinks ? (
                            <span className="text-emerald-400">✓</span>
                          ) : (
                            <span className="text-red-400">missing</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-[12px]">
                          {row.ok ? (
                            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                              pass
                            </span>
                          ) : (
                            <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-red-300">
                              fail
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}

function Stat({
  label,
  value,
  good,
  bad,
}: {
  label: string;
  value: string;
  good?: boolean;
  bad?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border p-5 ${
        good
          ? "border-emerald-500/30 bg-emerald-500/5"
          : bad
            ? "border-red-500/30 bg-red-500/5"
            : "border-gold/20 bg-card/40"
      }`}
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">{label}</p>
      <p className="mt-2 font-display text-3xl font-bold">{value}</p>
    </div>
  );
}
