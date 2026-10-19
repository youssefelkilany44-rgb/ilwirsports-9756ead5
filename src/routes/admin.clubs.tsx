import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { listAdminClubs, updateClubListingKind } from "@/lib/admin.functions";
import { AdminPager } from "@/components/admin/AdminPager";
import { Search, RefreshCw, CheckCircle2, Building2, Users2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

const CLUBS_PAGE_SIZE = 50;

export const Route = createFileRoute("/admin/clubs")({
  head: () => ({ meta: [{ title: "Clubs Management · Admin — ILWIR" }] }),
  component: AdminClubsPage,
});

export function AdminClubsPage() {
  const [searchTerm, setSearchTerm] = useState("");
  const [offset, setOffset] = useState(0);
  const queryClient = useQueryClient();

  const listFn = useServerFn(listAdminClubs);
  const updateFn = useServerFn(updateClubListingKind);

  // 021 T030: one page per request, with the exact total for the search from the server.
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["admin-clubs", searchTerm, offset],
    queryFn: () => listFn({ data: { q: searchTerm, offset, limit: CLUBS_PAGE_SIZE } }),
  });
  const clubs = (data?.rows ?? []) as any[];

  const flipMutation = useMutation({
    mutationFn: async ({
      clubId,
      listingKind,
    }: {
      clubId: string;
      listingKind: "community" | "directory";
    }) => {
      return await updateFn({ data: { clubId, listingKind } });
    },
    onSuccess: (res, vars) => {
      toast.success(`Club updated to ${vars.listingKind} mode.`);
      queryClient.invalidateQueries({ queryKey: ["admin-clubs"] });
    },
    onError: (err: any) => {
      toast.error(`Update failed: ${err.message || "Unknown error"}`);
    },
  });

  return (
    <div className="mx-auto max-w-5xl p-4 sm:p-6 space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Clubs & Directories</h1>
        <p className="text-sm text-muted-foreground">
          S-X20: Manage club classification. Toggle between member-led <strong>Community</strong> clubs
          and public <strong>Directory</strong> hubs. All flips are recorded with before/after audit snapshots.
        </p>
      </header>

      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setOffset(0);
            }}
            placeholder="Search clubs by name..."
            className="w-full rounded-lg border bg-background pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20"
            data-testid="search-clubs-input"
          />
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground border rounded-md px-2.5 py-1.5"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {isLoading ? (
        <div className="space-y-3" data-testid="clubs-loading">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 rounded-xl border bg-card/40 animate-pulse" />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-6 text-center space-y-3" data-testid="clubs-error">
          <ShieldAlert className="mx-auto h-8 w-8 text-destructive" />
          <p className="text-sm font-medium text-destructive">
            Failed to load clubs: {(error as Error)?.message || "Internal error"}
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="text-xs bg-destructive text-destructive-foreground px-3 py-1.5 rounded-md font-medium"
          >
            Retry
          </button>
        </div>
      ) : clubs.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center space-y-2" data-testid="clubs-empty">
          <Building2 className="mx-auto h-8 w-8 text-muted-foreground/60" />
          <p className="text-sm font-medium">No clubs found</p>
          <p className="text-xs text-muted-foreground">
            {searchTerm ? "Try adjusting your search query." : "No clubs exist in the system."}
          </p>
        </div>
      ) : (
        <div className="rounded-xl border bg-card divide-y overflow-hidden" data-testid="clubs-list">
          {clubs.map((club: any) => {
            const isCommunity = (club.listing_kind ?? "directory") === "community";
            const targetKind = isCommunity ? "directory" : "community";
            const isPending =
              flipMutation.isPending && flipMutation.variables?.clubId === club.id;

            return (
              <div
                key={club.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-accent/5 transition-colors"
                data-testid={`club-row-${club.id}`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm truncate">{club.name}</span>
                    {club.verified && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" aria-label="Verified" />
                    )}
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                        isCommunity
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                          : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                      }`}
                      data-testid={`badge-listing-kind-${club.id}`}
                    >
                      {isCommunity ? (
                        <>
                          <Users2 className="h-3 w-3 mr-1" />
                          Community
                        </>
                      ) : (
                        <>
                          <Building2 className="h-3 w-3 mr-1" />
                          Directory
                        </>
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground font-mono truncate">
                    /{club.slug} · ID: {club.id}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      flipMutation.mutate({
                        clubId: club.id,
                        listingKind: targetKind,
                      })
                    }
                    className={`text-xs font-medium px-3 py-1.5 rounded-lg transition-colors border ${
                      isCommunity
                        ? "bg-muted hover:bg-muted/80 text-foreground border-border"
                        : "bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-600"
                    } disabled:opacity-50`}
                    data-testid={`btn-flip-kind-${club.id}`}
                  >
                    {isPending ? "Updating..." : `Flip to ${isCommunity ? "Directory" : "Community"}`}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {data && (
        <AdminPager
          offset={offset}
          limit={CLUBS_PAGE_SIZE}
          total={data.total}
          rowCount={clubs.length}
          onPage={setOffset}
        />
      )}

      <footer className="text-xs text-muted-foreground border-t pt-4">
        Audit log guarantees: Every flip records actor ID, timestamp, previous listing_kind, and updated listing_kind in <code>admin_audit_log</code>.
      </footer>
    </div>
  );
}
