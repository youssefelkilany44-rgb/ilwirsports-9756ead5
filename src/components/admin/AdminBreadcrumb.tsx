/**
 * AdminBreadcrumb — the way *up* inside admin.
 *
 * The admin shell only ever offered "App", which leaves admin entirely. Once
 * you were inside /admin/notifications/campaigns/<id> the only ways out were
 * the browser's own back button or starting over from the sidebar, which is
 * what makes a 114-route console feel like a maze.
 *
 * This renders the ancestor chain as real <Link>s plus a one-tap "up one
 * level" control, derived from the pathname so every admin route gets it
 * without touching 114 files.
 *
 * Segment labels come from the shell's own nav map where one exists, so the
 * crumb reads "Notifications / Campaigns" and not "notifications / campaigns".
 * Opaque id segments become "Detail" — echoing a raw uuid back at someone
 * tells them nothing and blows out the bar on mobile.
 */
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ChevronRight } from "lucide-react";

export type Crumb = { path: string; label: string };

/** A segment that carries no meaning for a reader: uuid, or a long opaque id. */
export function isOpaqueId(segment: string): boolean {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(segment)) return true;
  if (/^\d+$/.test(segment)) return true;
  return segment.length >= 16 && !segment.includes("-");
}

function titleCase(segment: string): string {
  return segment
    .split("-")
    .map((w) => (w.length <= 3 && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/**
 * Build the ancestor chain for an admin pathname, root first, current last.
 * Returns [] for /admin itself — there is nothing above the dashboard.
 */
export function buildAdminCrumbs(pathname: string, labels: Record<string, string>): Crumb[] {
  const clean = pathname.replace(/\/+$/, "");
  if (!clean.startsWith("/admin") || clean === "/admin") return [];
  const segments = clean.slice("/admin".length).split("/").filter(Boolean);
  const crumbs: Crumb[] = [{ path: "/admin", label: labels["/admin"] ?? "Dashboard" }];
  let path = "/admin";
  for (const segment of segments) {
    path += `/${segment}`;
    crumbs.push({
      path,
      label: labels[path] ?? (isOpaqueId(segment) ? "Detail" : titleCase(segment)),
    });
  }
  return crumbs;
}

export function AdminBreadcrumb({
  pathname,
  labels,
}: {
  pathname: string;
  labels: Record<string, string>;
}) {
  const crumbs = buildAdminCrumbs(pathname, labels);
  if (crumbs.length === 0) return null;
  const parent = crumbs[crumbs.length - 2] ?? crumbs[0];
  const current = crumbs[crumbs.length - 1];

  return (
    <nav
      aria-label="Admin breadcrumb"
      className="flex min-w-0 items-center gap-1.5 text-xs text-emerald-200/70"
    >
      <Link
        to={parent.path as never}
        data-testid="admin-up-one-level"
        aria-label={`Back to ${parent.label}`}
        title={`Back to ${parent.label}`}
        className="-ml-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-emerald-200 transition hover:bg-emerald-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
      </Link>
      <ol className="flex min-w-0 items-center gap-1.5">
        {crumbs.slice(0, -1).map((c) => (
          <li key={c.path} className="hidden shrink-0 items-center gap-1.5 sm:flex">
            <Link to={c.path as never} className="transition hover:text-emerald-100">
              {c.label}
            </Link>
            <ChevronRight className="h-3 w-3 text-emerald-200/40" aria-hidden />
          </li>
        ))}
        <li className="min-w-0">
          <span aria-current="page" className="block truncate font-medium text-emerald-100">
            {current.label}
          </span>
        </li>
      </ol>
    </nav>
  );
}
