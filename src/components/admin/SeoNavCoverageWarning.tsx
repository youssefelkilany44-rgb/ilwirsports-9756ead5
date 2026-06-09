/**
 * SeoNavCoverageWarning
 *
 * Diagnostic chip shown on the SEO Overview that compares the known
 * set of backend SEO admin routes against what's wired into the
 * sidebar. If a route exists in the app but is missing from the
 * sidebar list, we surface it so it never becomes orphaned again.
 */
import { Link } from "@tanstack/react-router";
import { AlertTriangle, CheckCircle2 } from "lucide-react";

/** All backend SEO admin routes that should be reachable from the sidebar. */
const KNOWN_SEO_ROUTES: { path: string; label: string }[] = [
  { path: "/admin/articles", label: "SEO Articles" },
  { path: "/admin/seo-insights", label: "SEO Insights" },
  { path: "/admin/seo-findings", label: "SEO Findings" },
  { path: "/admin/seo-audit", label: "SEO Audit" },
  { path: "/admin/seo-scan", label: "SEO Scan" },
];

export interface SeoNavCoverageWarningProps {
  /** Sidebar entries currently registered for the SEO group. */
  sidebarRoutes: string[];
}

export function SeoNavCoverageWarning({ sidebarRoutes }: SeoNavCoverageWarningProps) {
  const inSidebar = new Set(sidebarRoutes);
  const missing = KNOWN_SEO_ROUTES.filter((r) => !inSidebar.has(r.path));

  if (missing.length === 0) {
    return (
      <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-[11px] text-emerald-200">
        <CheckCircle2 className="h-3.5 w-3.5" />
        <span>All {KNOWN_SEO_ROUTES.length} SEO routes wired into the sidebar.</span>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-[11px] text-amber-100">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-3.5 w-3.5" />
        <span className="font-semibold">
          {missing.length} SEO route{missing.length === 1 ? "" : "s"} missing from sidebar
        </span>
      </div>
      <ul className="mt-2 space-y-1">
        {missing.map((r) => (
          <li key={r.path} className="flex items-center justify-between gap-2">
            <span className="font-mono opacity-90">{r.path}</span>
            <Link
              to={r.path as never}
              className="rounded border border-amber-400/40 px-2 py-0.5 text-amber-50 hover:bg-amber-500/20"
            >
              Open {r.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export { KNOWN_SEO_ROUTES };
