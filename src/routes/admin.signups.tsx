/**
 * T071 (signups half) — `/admin/signups`.
 *
 * The question this answers: "people are signing up, but are they finishing
 * onboarding?" Activation is the only thing a signups list is for; a bare count
 * of new profiles is already on the dashboard.
 *
 * Deliberately no actions here. Acting on a signup means acting on a person,
 * and the surfaces that do that (`/admin/users`, `/admin/roles`) already exist
 * and already enforce their own authority. This page reads.
 */
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Search } from "lucide-react";
import { listRecentSignups, type ListSignupsInput } from "@/lib/admin-signups.functions";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";

export const Route = createFileRoute("/admin/signups")({
  component: AdminSignupsPage,
});

const WINDOWS = [
  { label: "Last 24 hours", days: 1 },
  { label: "Last 7 days", days: 7 },
  { label: "Last 30 days", days: 30 },
  { label: "All time", days: 0 },
] as const;

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-MY", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function AdminSignupsPage() {
  const listFn = useServerFn(listRecentSignups);
  const [search, setSearch] = useState("");
  const [onboarding, setOnboarding] = useState<NonNullable<ListSignupsInput["onboarding"]>>("all");
  const [windowDays, setWindowDays] = useState(7);

  const filters = { search, onboarding, windowDays };

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-signups", filters],
    queryFn: () => listFn({ data: filters }) as Promise<any>,
  });

  const rows: any[] = data?.rows ?? [];

  return (
    <div className="px-4 pb-16 pt-8 md:px-8">
      <div className="mx-auto max-w-4xl">
        <h1 className="font-display text-2xl font-black text-foreground">Signups</h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Newest first. Onboarding status is the number that matters — a signup that never
          finishes onboarding is not an activated player.
        </p>

        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <label className="relative sm:col-span-1">
            <span className="sr-only">Search signups by name or username</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name or username"
              aria-label="Search signups by name or username"
              className="min-h-[44px] w-full rounded-xl border border-border bg-card pl-9 pr-3 text-sm"
            />
          </label>

          <label>
            <span className="sr-only">Filter by onboarding status</span>
            <select
              value={onboarding}
              onChange={(e) => setOnboarding(e.target.value as typeof onboarding)}
              aria-label="Filter by onboarding status"
              className="min-h-[44px] w-full rounded-xl border border-border bg-card px-3 text-sm"
            >
              <option value="all">All onboarding states</option>
              <option value="complete">Onboarded</option>
              <option value="pending">Not onboarded</option>
            </select>
          </label>

          <label>
            <span className="sr-only">Look-back window</span>
            <select
              value={windowDays}
              onChange={(e) => setWindowDays(Number(e.target.value))}
              aria-label="Look-back window"
              className="min-h-[44px] w-full rounded-xl border border-border bg-card px-3 text-sm"
            >
              {WINDOWS.map((w) => (
                <option key={w.days} value={w.days}>
                  {w.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-4">
          <StoreAdminSurfaceState
            surfaceId="admin-signups"
            surfaceName="signups"
            isLoading={isLoading}
            error={error}
            isEmpty={!isLoading && !error && rows.length === 0}
            emptyTitle="No signups in this window"
            emptyMessage="Widen the window or clear the search. Nothing is being hidden — this is the whole list."
            onRetry={() => refetch()}
          >
            <div className="mb-2 flex flex-wrap gap-3 text-[11px] text-muted-foreground">
              <span data-testid="admin-signups-total">{data?.total ?? 0} total</span>
              <span data-testid="admin-signups-onboarded">
                {data?.onboardedInView ?? 0} onboarded in view
              </span>
              <span data-testid="admin-signups-pending">
                {data?.pendingInView ?? 0} not onboarded in view
              </span>
            </div>
            <ul className="space-y-1.5" role="list" aria-label="Signups">
              {rows.map((p) => (
                <li
                  key={p.id}
                  data-testid="admin-signup-row"
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-3 py-2"
                >
                  <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                    {p.display_name || p.username || p.id.slice(0, 8)}
                  </span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {p.city ?? "—"}
                  </span>
                  <span className="shrink-0 text-[11px] text-muted-foreground">
                    {formatWhen(p.created_at)}
                  </span>
                  <span
                    data-testid="admin-signup-onboarded"
                    className={
                      "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] " +
                      (p.onboarded
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : "border-amber-500/30 bg-amber-500/10 text-amber-200")
                    }
                  >
                    {p.onboarded ? "onboarded" : "pending"}
                  </span>
                </li>
              ))}
            </ul>
          </StoreAdminSurfaceState>
        </div>
      </div>
    </div>
  );
}
