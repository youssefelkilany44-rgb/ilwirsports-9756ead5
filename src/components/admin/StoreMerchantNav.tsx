import { Link } from "@tanstack/react-router";
import {
  Activity, Bot, Brain, ClipboardList, Download, Eye, FileText,
  Heart, History, Home, LayoutGrid, LineChart, Package, Receipt,
  ScrollText, Settings, ShoppingBag, Tag, Users, Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { TabGuide } from "@/components/admin/TabGuide";

export type MerchantNavItem = { to: string; label: string; icon: LucideIcon; exact?: boolean };
export type MerchantNavGroup = {
  group: string;
  to: string;
  items: MerchantNavItem[];
};

/** One reachable destination per surface. These are real existing ILWIR routes. */
export const STORE_NAV_GROUPS: MerchantNavGroup[] = [
  { group: "Today", to: "/admin/store", items: [
    { to: "/admin/store", label: "Overview", icon: Home, exact: true },
  ] },
  { group: "Catalog", to: "/admin/store/products", items: [
    { to: "/admin/store/products", label: "Products", icon: ShoppingBag },
    { to: "/admin/store/collections", label: "Collections", icon: LayoutGrid },
    { to: "/admin/store/bundles", label: "Bundles", icon: Package },
    { to: "/admin/store/boosts", label: "Power-Ups", icon: Zap },
    { to: "/admin/store/import", label: "Imports", icon: Download },
    { to: "/admin/store/versions", label: "Catalog versions", icon: History },
    { to: "/admin/store/feed-diff", label: "Shopping feeds", icon: FileText },
    { to: "/admin/store/pdp-check", label: "Product page check", icon: Eye },
    { to: "/admin/store/jsonld-check", label: "Structured data", icon: FileText },
  ] },
  { group: "Orders", to: "/admin/orders", items: [
    { to: "/admin/orders", label: "All orders", icon: Receipt },
    { to: "/admin/store/audit-trail", label: "Order & store activity", icon: ScrollText },
  ] },
  { group: "Customers", to: "/admin/users", items: [
    { to: "/admin/users", label: "Customer directory", icon: Users },
  ] },
  { group: "Discounts", to: "/admin/store/offers", items: [
    { to: "/admin/store/offers", label: "Offers & discount codes", icon: Tag },
  ] },
  { group: "Marketing", to: "/admin/store/homepage", items: [
    { to: "/admin/store/homepage", label: "Homepage", icon: Home },
    { to: "/admin/store/brain", label: "Store Brain", icon: Brain },
    { to: "/admin/store/wishlist", label: "Wishlist signals", icon: Heart },
  ] },
  { group: "Analytics", to: "/admin/store/analytics", items: [
    { to: "/admin/store/analytics", label: "Store analytics", icon: LineChart },
  ] },
  { group: "Settings", to: "/admin/store/settings", items: [
    { to: "/admin/store/settings", label: "Store settings", icon: Settings },
    { to: "/admin/store/health", label: "Health", icon: Activity },
    { to: "/admin/store/automation", label: "Automation", icon: Bot },
    { to: "/admin/store/audit", label: "Store audit", icon: ScrollText },
    { to: "/admin/store/mcp-control", label: "MCP control", icon: ClipboardList },
    { to: "/admin/store/mcp-audit", label: "MCP audit", icon: ClipboardList },
  ] },
];

export function merchantNavLocation(pathname: string) {
  const normalized = pathname.replace(/\/$/, "") || "/";
  // Previews are catalog work, not the merchant Today landing page.
  if (normalized.startsWith("/admin/store/preview/product/")) {
    const catalog = STORE_NAV_GROUPS.find((entry) => entry.group === "Catalog")!;
    return { group: catalog, item: catalog.items[0] };
  }
  for (const group of STORE_NAV_GROUPS) {
    for (const item of group.items) {
      if (normalized === item.to || (!item.exact && normalized.startsWith(item.to + "/"))) {
        return { group, item };
      }
    }
  }
  return { group: STORE_NAV_GROUPS[0], item: STORE_NAV_GROUPS[0].items[0] };
}

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300";
const base = "inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors " + focus;

export function StoreMerchantNav({ pathname, guideTab = "store" }: { pathname: string; guideTab?: "store" | "orders" }) {
  const { group, item } = merchantNavLocation(pathname);
  const root = pathname === "/admin/store" || pathname === "/admin/store/";

  return (
    <div className="border-b border-border bg-card px-4 pb-3 pt-3 md:px-10">
      <TabGuide tab={guideTab} />
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2">
        <Link to="/admin/store" className={base + " font-display font-bold text-foreground"}>
          <ShoppingBag aria-hidden="true" className="h-5 w-5 text-emerald-300" /> Merchant
        </Link>
        <nav aria-label="Merchant workspaces" className="hidden flex-1 flex-wrap items-center gap-1 md:flex">
          {STORE_NAV_GROUPS.map((entry) => {
            const active = entry.group === group.group;
            return (
              <Link
                key={entry.group}
                to={entry.to as any}
                aria-current={active ? "location" : undefined}
                className={base + (active
                  ? " border border-emerald-500/40 bg-emerald-500/10 text-emerald-100"
                  : " text-muted-foreground hover:bg-foreground/5 hover:text-foreground")}
              >
                {entry.group}
              </Link>
            );
          })}
        </nav>
        <a
          href="/store"
          target="_blank"
          rel="noopener noreferrer"
          className={base + " border border-border text-foreground hover:border-emerald-400/50"}
        >
          <Eye aria-hidden="true" className="h-4 w-4" /> View store
        </a>
      </div>

      <details key={"workspace-" + group.group} className="group mt-3 rounded-lg border border-border p-2 md:hidden">
        <summary className={"flex min-h-11 cursor-pointer items-center px-2 text-sm font-semibold text-foreground " + focus}>
          Workspace · {group.group}
          <span aria-hidden="true" className="ml-auto text-muted-foreground">⌄</span>
        </summary>
        <nav aria-label="Merchant mobile workspaces" className="grid gap-1 border-t border-border pt-2">
          {STORE_NAV_GROUPS.map((entry) => (
            <Link
              key={entry.group}
              to={entry.to as any}
              aria-current={entry.group === group.group ? "location" : undefined}
              className={base + (entry.group === group.group
                ? " bg-emerald-500/10 text-emerald-100"
                : " text-muted-foreground hover:bg-foreground/5 hover:text-foreground")}
            >
              {entry.group}
            </Link>
          ))}
        </nav>
      </details>

      {group.items.length > 1 && (
        <>
          <nav aria-label={group.group + " tools"} className="mt-3 hidden flex-wrap gap-1 border-t border-border pt-3 md:flex">
            {group.items.map((entry) => (
              <Link
                key={entry.to}
                to={entry.to as any}
                aria-current={entry.to === item.to ? "page" : undefined}
                className={base + (entry.to === item.to
                  ? " bg-foreground/10 text-foreground"
                  : " text-muted-foreground hover:bg-foreground/5 hover:text-foreground")}
              >
                <entry.icon aria-hidden="true" className="h-4 w-4" />
                {entry.label}
              </Link>
            ))}
          </nav>
          <details key={group.group} className="group mt-3 rounded-lg border border-border p-2 md:hidden">
            <summary className={"flex min-h-11 cursor-pointer items-center px-2 text-sm font-semibold text-foreground " + focus}>
              {group.group} tools · {item.label}
              <span className="ml-auto text-muted-foreground group-open:rotate-180" aria-hidden="true">⌄</span>
            </summary>
            <nav aria-label={group.group + " mobile tools"} className="grid gap-1 border-t border-border pt-2">
              {group.items.map((entry) => (
                <Link
                  key={entry.to}
                  to={entry.to as any}
                  aria-current={entry.to === item.to ? "page" : undefined}
                  className={base + (entry.to === item.to
                    ? " bg-emerald-500/10 text-emerald-100"
                    : " text-muted-foreground hover:bg-foreground/5 hover:text-foreground")}
                >
                  <entry.icon aria-hidden="true" className="h-4 w-4" />
                  {entry.label}
                </Link>
              ))}
            </nav>
          </details>
        </>
      )}

      {!root && (
        <nav aria-label="Breadcrumb" className="mt-3 flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
          <Link to="/admin/store" className={"rounded px-1 py-1 hover:text-foreground " + focus}>Store</Link>
          <span aria-hidden="true">/</span>
          <Link to={group.to as any} className={"rounded px-1 py-1 hover:text-foreground " + focus}>{group.group}</Link>
          {item.to !== group.to && (
            <>
              <span aria-hidden="true">/</span>
              <span aria-current="page" className="px-1 text-foreground">{item.label}</span>
            </>
          )}
        </nav>
      )}
    </div>
  );
}
