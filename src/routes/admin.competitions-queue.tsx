/**
 * /admin/competitions-queue — admin review queue for community-organized
 * leagues + tournaments. Approve / Reject (with required note) / open the
 * organizer↔staff support chat.
 */
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Trophy, Swords, CheckCircle2, XCircle, MessageCircle, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

import { PlayerChip } from "@/components/identity/PlayerChip";
import { listCompetitionsPendingReview, decideCompetitionReview } from "@/lib/organizer.functions";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";

export const Route = createFileRoute("/admin/competitions-queue")({
  head: () => ({
    meta: [{ title: "Competitions Review · ILWIR Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: Page,
});

type StatusFilter = "pending_review" | "approved" | "rejected";

function Page() {
  const [status, setStatus] = useState<StatusFilter>("pending_review");
  const [rejectTarget, setRejectTarget] = useState<{
    type: "league" | "tournament";
    id: string;
    name: string;
  } | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const qc = useQueryClient();

  const listFn = useServerFn(listCompetitionsPendingReview);
  const decideFn = useServerFn(decideCompetitionReview);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-competitions-queue", status],
    queryFn: () => listFn({ data: { status } }),
  });

  const decide = useMutation({
    mutationFn: (args: {
      type: "league" | "tournament";
      id: string;
      decision: "approve" | "reject";
      note?: string;
    }) =>
      decideFn({
        data: {
          competitionType: args.type,
          competitionId: args.id,
          decision: args.decision,
          note: args.note,
        },
      }),
    onSuccess: (_r, args) => {
      toast.success(args.decision === "approve" ? "Approved" : "Rejected");
      qc.invalidateQueries({ queryKey: ["admin-competitions-queue"] });
      setRejectTarget(null);
      setRejectNote("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const items = (data?.items ?? []) as any[];

  return (
    <main className="mx-auto max-w-5xl px-4 py-6">
      <header className="mb-5">
        <p className="text-[10px] uppercase tracking-[0.28em] text-emerald-glow">Admin</p>
        <h1 className="font-display text-2xl font-bold text-pearl mt-1">
          Competition review queue
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Community-organized leagues and tournaments awaiting admin approval.
        </p>
      </header>

      <AdminSurfaceGuide entryId="competitions-queue" />

      <div className="flex gap-1.5 mb-4 rounded-full border border-border bg-card/40 p-1 w-fit">
        {(["pending_review", "approved", "rejected"] as StatusFilter[]).map((s) => (
          <button
            key={s}
            onClick={() => setStatus(s)}
            className={`px-3 py-1.5 rounded-full text-[12px] font-medium transition-colors ${
              status === s
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-pearl"
            }`}
          >
            {s === "pending_review" ? "Pending" : s === "approved" ? "Approved" : "Rejected"}
          </button>
        ))}
      </div>

      {error ? (
        <StoreAdminSurfaceState
          surfaceId="competitions-queue"
          surfaceName="competition reviews"
          isLoading={false}
          error={error}
          onRetry={() => refetch()}
        />
      ) : isLoading ? (
        <div className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 rounded-2xl border border-border bg-card/60" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/70 bg-card/40 p-6 text-center text-sm text-muted-foreground">
          Nothing here.
        </div>
      ) : (
        <ul className="grid gap-2.5">
          {items.map((r) => {
            const isLeague = r._type === "league";
            const Icon = isLeague ? Trophy : Swords;
            const consoleHref = isLeague
              ? `/leagues/${r.id}/console`
              : `/tournaments/${r.id}/manage`;
            return (
              <li
                key={`${r._type}:${r.id}`}
                className="rounded-2xl border border-border bg-card/70 p-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                      <Icon className="size-3" />
                      <span>{isLeague ? "League" : "Tournament"}</span>
                      {r.sport && (
                        <>
                          <span>·</span>
                          <span>{r.sport}</span>
                        </>
                      )}
                      {r.fee_cents != null && (
                        <>
                          <span>·</span>
                          <span>
                            {r.fee_cents > 0 ? `RM ${(r.fee_cents / 100).toFixed(0)}` : "Free"}
                          </span>
                        </>
                      )}
                      <span>·</span>
                      <span>{new Date(r.created_at).toLocaleDateString()}</span>
                    </div>
                    <h3 className="font-display text-base font-bold text-pearl mt-0.5 truncate">
                      {r.name}
                    </h3>
                    {r.organizer && (
                      <div className="mt-1.5 flex items-center gap-2">
                        <PlayerChip
                          userId={r.organizer.id}
                          avatarUrl={r.organizer.avatar_url}
                          displayName={r.organizer.display_name ?? r.organizer.username}
                          tier={r.organizer.display_tier}
                          verified={r.organizer.is_verified}
                          size="xs"
                          noOpen
                        />
                        {r.organizer.can_organize && (
                          <span className="text-[9px] uppercase tracking-wider rounded-full bg-gold/15 text-gold px-1.5 py-0.5 font-semibold">
                            Organizer
                          </span>
                        )}
                      </div>
                    )}
                    {r.review_note && status === "rejected" && (
                      <p className="text-[12px] text-red-300/80 mt-1.5">{r.review_note}</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    {status === "pending_review" && (
                      <>
                        <Button
                          size="sm"
                          onClick={() =>
                            decide.mutate({ type: r._type, id: r.id, decision: "approve" })
                          }
                          disabled={decide.isPending}
                          className="bg-emerald-glow/20 hover:bg-emerald-glow/30 text-emerald-glow"
                        >
                          {decide.isPending ? (
                            <Loader2 className="size-3.5 mr-1 animate-spin" />
                          ) : (
                            <CheckCircle2 className="size-3.5 mr-1" />
                          )}
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setRejectTarget({ type: r._type, id: r.id, name: r.name })}
                          className="text-red-300 hover:text-red-200"
                        >
                          <XCircle className="size-3.5 mr-1" /> Reject
                        </Button>
                      </>
                    )}
                    <Link
                      to="/chats"
                      className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-pearl"
                    >
                      <MessageCircle className="size-3.5" /> Chat
                    </Link>
                    <Link
                      to={consoleHref as any}
                      className="text-[12px] text-primary hover:underline"
                    >
                      View console
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={!!rejectTarget}
        onOpenChange={(v) => {
          if (!v) {
            setRejectTarget(null);
            setRejectNote("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reject "{rejectTarget?.name}"</DialogTitle>
            <DialogDescription>
              The organizer will see this note in their support chat and on the competition console.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
            placeholder="e.g. Please add venue details and a clearer schedule before resubmitting."
            rows={4}
          />
          <div className="flex justify-end gap-2 mt-2">
            <Button
              variant="ghost"
              onClick={() => {
                setRejectTarget(null);
                setRejectNote("");
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={() =>
                rejectTarget &&
                decide.mutate({
                  type: rejectTarget.type,
                  id: rejectTarget.id,
                  decision: "reject",
                  note: rejectNote,
                })
              }
              disabled={decide.isPending || rejectNote.trim().length < 5}
              className="bg-red-500/20 hover:bg-red-500/30 text-red-200"
            >
              {decide.isPending && <Loader2 className="size-3.5 mr-1.5 animate-spin" />}
              Reject
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
