import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { requireAdminSession } from "@/lib/admin-guard";
import {
  listAdminVenuesFn,
  refreshVenueSignalsFn,
  setVenueAdminFlagsFn,
} from "@/lib/venues.functions";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { RefreshCw, Search } from "lucide-react";

export const Route = createFileRoute("/admin/venues")({
  head: () => ({
    meta: [{ title: "Venues · Admin · ILWIR" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.venues.beforeLoad", location.pathname);
  },
  component: AdminVenuesPage,
});

type Filter = "all" | "featured" | "verified" | "unverified";

function AdminVenuesPage() {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const listFn = useServerFn(listAdminVenuesFn);
  const setFlagsFn = useServerFn(setVenueAdminFlagsFn);
  const refreshFn = useServerFn(refreshVenueSignalsFn);
  const qc = useQueryClient();

  const queryKey = ["admin", "venues", q, filter];
  const { data, isLoading, isFetching } = useQuery({
    queryKey,
    queryFn: () => listFn({ data: { q, filter } }),
  });

  const toggleMut = useMutation({
    mutationFn: (vars: { venueId: string; featured?: boolean; verified?: boolean }) =>
      setFlagsFn({ data: vars }),
    onSuccess: async (res: any) => {
      // Always refetch so the row reflects the persisted server state,
      // not whatever the optimistic switch showed.
      await qc.invalidateQueries({ queryKey: ["admin", "venues"] });
      await qc.refetchQueries({ queryKey, exact: true });
      if (res?.changed === false) {
        toast.message("No change", { description: "Values already match." });
      } else {
        toast.success("Venue updated · audit logged");
      }
    },
    onError: (e: any) => {
      const msg: string = e?.message ?? "Update failed";
      // Server maps Postgres 42501 → "Forbidden: admin role required".
      // Surface that as a clear Forbidden toast so non-admins understand why.
      if (/forbidden|42501|admin role/i.test(msg)) {
        toast.error("Forbidden", {
          description: "Admin role required to change Featured / Verified.",
        });
      } else {
        toast.error(msg);
      }
      // Roll the switch back to persisted state.
      qc.invalidateQueries({ queryKey: ["admin", "venues"] });
    },
  });

  const refreshMut = useMutation({
    mutationFn: () => refreshFn({ data: {} }),
    onSuccess: (res: any) => {
      toast.success(`Signals refreshed (${res?.rowsUpserted ?? 0} rows)`);
      qc.invalidateQueries({ queryKey: ["admin", "venues"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Refresh failed"),
  });

  const venues: any[] = data?.venues ?? [];
  const signals: Record<string, any> = data?.signals ?? {};

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 md:px-8">
      <AdminSurfaceGuide entryId="venues" />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">Venues</h1>
          <p className="text-xs text-muted-foreground">
            Manage Featured and Verified flags. Signals refresh hourly via cron.
          </p>
        </div>
        <button
          onClick={() => refreshMut.mutate()}
          disabled={refreshMut.isPending}
          className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-foreground hover:bg-emerald-500/15 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${refreshMut.isPending ? "animate-spin" : ""}`} />
          Refresh signals now
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by venue name…"
            className="h-10 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-emerald-500/40"
          />
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1">
          {(["all", "featured", "verified", "unverified"] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`rounded-md px-3 py-1.5 text-xs capitalize transition ${
                filter === f
                  ? "bg-emerald-500/20 text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="border-border hover:bg-transparent">
              <TableHead className="text-muted-foreground">Venue</TableHead>
              <TableHead className="text-muted-foreground">Location</TableHead>
              <TableHead className="text-muted-foreground text-right">Sessions</TableHead>
              <TableHead className="text-muted-foreground text-right">Favs</TableHead>
              <TableHead className="text-muted-foreground text-right">Trending</TableHead>
              <TableHead className="text-muted-foreground text-center">Featured</TableHead>
              <TableHead className="text-muted-foreground text-center">Verified</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  Loading venues…
                </TableCell>
              </TableRow>
            ) : venues.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  No venues match your filters.
                </TableCell>
              </TableRow>
            ) : (
              venues.map((v) => {
                const s = signals[v.id] ?? {};
                return (
                  <TableRow key={v.id} className="border-border">
                    <TableCell>
                      <div className="font-medium text-foreground">{v.name}</div>
                      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        {v.source} · {v.ecosystem ?? "—"}
                      </div>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {[v.city, (v.country ?? "").toUpperCase()].filter(Boolean).join(", ")}
                    </TableCell>
                    <TableCell className="text-right text-foreground">
                      {s.sessions_count ?? 0}
                      <span className="ml-1 text-[10px] text-muted-foreground">
                        ({s.sessions_30d ?? 0}/30d)
                      </span>
                    </TableCell>
                    <TableCell className="text-right text-foreground">
                      {s.favorites_count ?? 0}
                    </TableCell>
                    <TableCell className="text-right text-foreground">
                      {Number(s.trending_score ?? 0).toFixed(1)}
                    </TableCell>
                    <TableCell className="text-center">
                      <Switch
                        checked={!!v.featured}
                        disabled={toggleMut.isPending}
                        onCheckedChange={(checked) =>
                          toggleMut.mutate({ venueId: v.id, featured: checked })
                        }
                      />
                    </TableCell>
                    <TableCell className="text-center">
                      <Switch
                        checked={!!v.verified}
                        disabled={toggleMut.isPending}
                        onCheckedChange={(checked) =>
                          toggleMut.mutate({ venueId: v.id, verified: checked })
                        }
                      />
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {isFetching && !isLoading ? (
        <div className="text-xs text-muted-foreground">Updating…</div>
      ) : null}
    </div>
  );
}
