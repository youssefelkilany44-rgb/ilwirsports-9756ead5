import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { requireAdminSession } from "@/lib/admin-guard";
import {
  listModeratedReviews,
  moderateArticleComment,
  moderateSessionReview,
  type AdminReviewQueueItem,
} from "@/lib/session-reviews.functions";

export const Route = createFileRoute("/admin/reviews" as any)({
  beforeLoad: async ({ location }) => requireAdminSession("admin-reviews", location.pathname),
  component: AdminReviewsModerationPage,
});

export type ReviewModerationFilter = "pending" | "hidden" | "deleted";
const FILTERS: readonly ReviewModerationFilter[] = ["pending", "hidden", "deleted"];

export function AdminReviewsModerationPage() {
  const listFn = useServerFn(listModeratedReviews);
  const modReviewFn = useServerFn(moderateSessionReview);
  const modCommentFn = useServerFn(moderateArticleComment);
  const qc = useQueryClient();

  const [filter, setFilter] = useState<ReviewModerationFilter>("pending");
  const [reasonById, setReasonById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-reviews-queue", filter],
    queryFn: () => listFn({ data: { filter } }),
  });

  const items: AdminReviewQueueItem[] = data?.items ?? [];
  const isAdmin = Boolean(data?.isAdmin);

  async function handleAction(
    item: AdminReviewQueueItem,
    action: "hide" | "restore" | "soft_delete" | "purge",
  ) {
    const rawReason = (reasonById[item.id] ?? "").trim();
    const effectiveReason =
      rawReason.length >= 8
        ? rawReason
        : `Staff moderation (${action}) via /admin/reviews`;

    setBusyId(item.id);
    try {
      if (item.targetType === "article_comment") {
        await modCommentFn({
          data: { comment_id: item.id, action, reason: effectiveReason },
        });
      } else {
        await modReviewFn({
          data: { review_id: item.id, action, reason: effectiveReason },
        });
      }
      toast.success(`Review ${action === "restore" ? "restored" : action}`);
      void qc.invalidateQueries({ queryKey: ["admin-reviews-queue"] });
    } catch (err: any) {
      toast.error(err?.message ?? "Moderation failed");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="p-6 text-foreground">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Reviews &amp; Comments Moderation</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Pending guest reviews, hidden items, and soft-deleted items recoverable for 30 days.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          className="rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:border-primary"
        >
          Refresh queue
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Moderation queue filters">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="tab"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={`rounded-full border px-3 py-1 text-xs capitalize transition ${
              filter === f
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card/40 text-muted-foreground hover:border-primary/60"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {isLoading && <p className="mt-4 text-sm text-muted-foreground">Loading moderation queue…</p>}
      {error && (
        <p role="alert" className="mt-4 text-sm text-rose-400">
          {(error as Error).message || "Failed to load moderation queue."}
        </p>
      )}

      {!isLoading && items.length === 0 ? (
        <div className="mt-8 rounded-xl border border-border bg-card/40 p-8 text-center text-sm text-muted-foreground">
          No <span className="capitalize text-foreground">{filter}</span> reviews or comments.
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {items.map((item) => (
            <article
              key={`${item.targetType}:${item.id}`}
              className="rounded-xl border border-border bg-card/40 p-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-card px-2 py-0.5 font-mono text-xs uppercase text-muted-foreground">
                    {item.targetType === "session_review" ? "Session Review" : "Article Comment"}
                  </span>
                  <span className="font-medium text-foreground">{item.authorLabel}</span>
                  <span className="rounded border border-border px-2 py-0.5 text-xs capitalize">
                    {item.reviewerKind}
                  </span>
                  {item.verifiedAttendance && (
                    <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300">
                      QR Verified
                    </span>
                  )}
                  {item.stars !== null && (
                    <span className="text-xs text-amber-300">{item.stars} ★</span>
                  )}
                </div>
                <span className="text-xs text-muted-foreground">
                  {item.createdAt?.slice(0, 10)}
                </span>
              </div>

              <p className="mt-2 whitespace-pre-wrap text-foreground">
                {item.body || "(No written comment)"}
              </p>

              {item.moderationReason && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Last moderation reason: <span className="text-foreground">{item.moderationReason}</span>
                </p>
              )}

              {item.status === "deleted" && item.recoverableUntil && (
                <p className="mt-1 text-xs text-amber-200">
                  {item.isRecoverable
                    ? `Recoverable until ${item.recoverableUntil.slice(0, 10)} (30-day window)`
                    : "30-day recovery window expired"}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={reasonById[item.id] ?? ""}
                  onChange={(e) =>
                    setReasonById((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  placeholder="Moderation reason (min 8 chars)…"
                  aria-label={`Moderation reason for ${item.id}`}
                  className="min-w-[200px] flex-1 rounded-md border border-border bg-background/60 px-2.5 py-1 text-xs"
                />
                {(item.status === "hidden" ||
                  item.status === "pending" ||
                  (item.status === "deleted" && item.isRecoverable)) && (
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleAction(item, "restore")}
                    className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    {item.status === "pending" ? "Approve / Restore" : "Restore"}
                  </button>
                )}
                {item.status !== "hidden" && (
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleAction(item, "hide")}
                    className="rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                  >
                    Hide
                  </button>
                )}
                {isAdmin && item.status !== "deleted" && (
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleAction(item, "soft_delete")}
                    className="rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                  >
                    Delete (30d)
                  </button>
                )}
                {isAdmin && item.status === "deleted" && (
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    onClick={() => void handleAction(item, "purge")}
                    className="rounded-md border border-rose-600/60 bg-rose-600/20 px-3 py-1 text-xs font-medium text-rose-100 hover:bg-rose-600/30 disabled:opacity-50"
                  >
                    Hard Purge
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
