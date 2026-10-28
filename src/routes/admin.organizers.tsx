/**
 * /admin/organizers — admin queue for organizer applications.
 *
 * Lists applications with applicant info + last support-thread message preview;
 * each row links to the thread + opens a decide panel (approve / reject /
 * needs_info). All mutations write audit rows server-side.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, Inbox, Loader2, MessageCircle, ShieldAlert } from "lucide-react";
import { listOrganizerApplications, decideOrganizerApplication } from "@/lib/organizer.functions";
import { requireAdminSession } from "@/lib/admin-guard";
import { VerifiedTick } from "@/components/identity/VerifiedTick";
import { BackButton } from "@/components/navigation/BackButton";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";

export const Route = createFileRoute("/admin/organizers")({
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.organizers.beforeLoad", location.pathname);
  },
  head: () => ({ meta: [{ title: "Organizer applications — Admin" }] }),
  component: AdminOrganizersPage,
});

type Status = "pending" | "needs_info" | "approved" | "rejected";
const STATUS_TONE: Record<Status, string> = {
  pending: "border-gold/50 bg-gold/10 text-gold",
  needs_info: "border-amber-400/50 bg-amber-400/10 text-amber-300",
  approved: "border-emerald-core/50 bg-emerald-core/10 text-emerald-glow",
  rejected: "border-red-400/40 bg-red-500/10 text-red-200",
};

function AdminOrganizersPage() {
  const qc = useQueryClient();
  const fetchList = useServerFn(listOrganizerApplications);
  const callDecide = useServerFn(decideOrganizerApplication);

  const [filter, setFilter] = useState<Status[]>(["pending", "needs_info"]);
  const [decideFor, setDecideFor] = useState<any | null>(null);
  const [note, setNote] = useState("");

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-organizer-applications", filter],
    queryFn: () => fetchList({ data: { status: filter, page: 1, pageSize: 50 } }),
    staleTime: 15_000,
  });

  const decideMut = useMutation({
    mutationFn: (decision: "approve" | "reject" | "needs_info") =>
      callDecide({
        data: {
          applicationId: decideFor.id,
          decision,
          note: note.trim() || undefined,
        },
      }),
    onSuccess: (_r, decision) => {
      toast.success(`Application ${decision}d`);
      setDecideFor(null);
      setNote("");
      qc.invalidateQueries({ queryKey: ["admin-organizer-applications"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  return (
    <div className="min-h-dvh bg-background pb-20">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/admin" />
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            Admin
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">Organizer applications</h1>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-4">
        <AdminSurfaceGuide entryId="organizers" />

        <div className="mb-3 flex flex-wrap gap-2">
          {(["pending", "needs_info", "approved", "rejected"] as Status[]).map((s) => {
            const on = filter.includes(s);
            return (
              <button
                key={s}
                onClick={() => setFilter(on ? filter.filter((x) => x !== s) : [...filter, s])}
                className={`rounded-full border px-3 py-1 text-[11px] font-medium uppercase tracking-wider ${
                  on ? STATUS_TONE[s] : "border-border bg-card/40 text-mist"
                }`}
              >
                {s.replace("_", " ")}
              </button>
            );
          })}
        </div>

        {error ? (
          <StoreAdminSurfaceState
            surfaceId="organizers"
            surfaceName="organizer applications"
            isLoading={false}
            error={error}
            onRetry={() => refetch()}
          />
        ) : isLoading ? (
          <div className="grid place-items-center py-16">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-glow" />
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="rounded-2xl border border-border/60 bg-card/40 p-10 text-center text-mist">
            <Inbox className="mx-auto h-7 w-7" />
            <p className="mt-2 text-sm">No applications match these filters.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {data.items.map((row: any) => (
              <li
                key={row.id}
                className="flex flex-wrap items-center gap-3 rounded-2xl border border-border/60 bg-card/40 p-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 font-semibold text-pearl">
                    {row.applicant?.display_name ?? "—"}
                    {row.applicant?.is_verified && <VerifiedTick size="xs" />}
                    <span className="ml-1 font-mono text-[10px] text-mist">
                      @{row.applicant?.username ?? "?"}
                    </span>
                  </p>
                  <p className="text-[12px] text-mist">
                    {row.sport} · {row.city} · applied{" "}
                    {new Date(row.created_at).toLocaleDateString()}
                  </p>
                  {row.last_message?.body && (
                    <p className="mt-1 truncate text-[11px] text-mist/80">
                      💬 {row.last_message.body}
                    </p>
                  )}
                </div>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${STATUS_TONE[row.status as Status]}`}
                >
                  {row.status.replace("_", " ")}
                </span>
                {row.support_thread_id && (
                  <Link
                    to="/chats"
                    className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] text-mist hover:text-pearl"
                  >
                    <MessageCircle className="h-3 w-3" /> Thread
                  </Link>
                )}
                {(row.status === "pending" || row.status === "needs_info") && (
                  <button
                    onClick={() => {
                      setDecideFor(row);
                      setNote("");
                    }}
                    className="rounded-md bg-gold px-2.5 py-1 text-[11px] font-semibold text-onyx"
                  >
                    Decide
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>

      {/* Decide panel */}
      {decideFor && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-card p-4"
          onClick={() => setDecideFor(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-3 rounded-3xl border border-border bg-card p-5 text-pearl"
          >
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
                Decide
              </p>
              <h3 className="font-display text-xl font-bold">
                {decideFor.applicant?.display_name}
              </h3>
              <p className="text-[12px] text-mist">
                {decideFor.sport} · {decideFor.city}
              </p>
            </div>
            <div className="max-h-48 overflow-y-auto rounded-xl border border-border/60 bg-background/40 p-3 text-[12px] text-mist">
              <p>
                <strong className="text-pearl">Venues:</strong> {decideFor.venues_text}
              </p>
              <p className="mt-2">
                <strong className="text-pearl">Pitch:</strong> {decideFor.pitch_text}
              </p>
              <p className="mt-2">
                <strong className="text-pearl">WhatsApp:</strong> {decideFor.whatsapp}
                {decideFor.ig_handle && (
                  <>
                    {" · "}
                    <strong className="text-pearl">IG:</strong> {decideFor.ig_handle}
                  </>
                )}
              </p>
            </div>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (required for Needs more info; posted in the thread)"
              rows={3}
              className="w-full rounded-xl border border-border bg-background/40 p-2 text-sm"
            />
            <div className="flex flex-wrap justify-end gap-2">
              <button
                onClick={() => decideMut.mutate("needs_info")}
                disabled={decideMut.isPending || !note.trim()}
                className="rounded-md border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[12px] font-semibold text-amber-200 disabled:opacity-50"
              >
                {decideMut.isPending ? "Saving…" : "Needs more info"}
              </button>
              <button
                onClick={() => decideMut.mutate("reject")}
                disabled={decideMut.isPending}
                className="rounded-md border border-red-400/40 bg-red-500/10 px-3 py-1.5 text-[12px] font-semibold text-red-200 disabled:opacity-50"
              >
                {decideMut.isPending ? "Working…" : "Reject"}
              </button>
              <button
                onClick={() => decideMut.mutate("approve")}
                disabled={decideMut.isPending}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-core px-3 py-1.5 text-[12px] font-semibold text-onyx disabled:opacity-50"
              >
                {decideMut.isPending && <Loader2 className="h-3 w-3 animate-spin" />}
                Approve
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
