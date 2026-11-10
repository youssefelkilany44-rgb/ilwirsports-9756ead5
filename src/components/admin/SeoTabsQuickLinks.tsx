import { Link } from "@tanstack/react-router";
import { FileText, BarChart3, AlertTriangle, ShieldCheck, Radar } from "lucide-react";

const TABS = [
  { to: "/admin/articles", label: "Articles", icon: FileText },
  { to: "/admin/seo-insights", label: "Insights", icon: BarChart3 },
  { to: "/admin/seo-findings", label: "Findings", icon: AlertTriangle },
  { to: "/admin/seo-audit", label: "Audit", icon: ShieldCheck },
  { to: "/admin/seo-scan", label: "Scan", icon: Radar },
] as const;

/**
 * Quick-link row shown inside every SEO admin tab so operators can jump
 * directly to SEO Audit and SEO Scan (and the other SEO surfaces) without
 * going back to the sidebar. Active tab is rendered as a non-link chip.
 */
export function SeoTabsQuickLinks({ current }: { current: (typeof TABS)[number]["to"] }) {
  return (
    <>
    <nav aria-label="SEO operations tabs" className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-border/60 bg-card/40 p-2">
      <span className="px-2 text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">
        SEO tabs
      </span>
      {TABS.map((t) => {
        const active = t.to === current;
        const cls = `inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
          active
            ? "bg-primary text-primary-foreground"
            : "border border-border/60 text-muted-foreground hover:border-primary/40 hover:text-foreground"
        }`;
        const inner = (
          <>
            <t.icon className="h-3.5 w-3.5" />
            {t.label}
          </>
        );
        return active ? (
          <span key={t.to} className={cls} aria-current="page">
            {inner}
          </span>
        ) : (
          <Link key={t.to} to={t.to as never} className={cls}>
            {inner}
          </Link>
        );
      })}
    </nav>
    <div role="note" className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-border/50 bg-card/30 px-3 py-2 text-[11px] leading-5 text-muted-foreground">
      <p className="max-w-2xl">
        Articles: edit/publish · Insights: delayed Google data · Findings: review fixes ·
        Audit: saved history · Scan: live read-only checks. These tabs do not themselves
        launch the autonomous publisher.
      </p>
      <div className="flex flex-wrap gap-3">
        <Link to="/admin/article-agent" className="min-h-9 text-emerald-300 underline underline-offset-2">
          Article Brain job receipts
        </Link>
        <Link to="/admin/seo-dispatch" className="min-h-9 text-amber-200 underline underline-offset-2">
          Manual GitHub diagnostics
        </Link>
      </div>
    </div>
    </>
  );
}
