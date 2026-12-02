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
import {
  listAdminProductReviews,
  moderateAdminProductReview,
  type AdminProductReviewItem,
} from "@/lib/store-reviews.functions";
import { ReviewStaffChip } from "@/components/reviews/ReviewStaffChip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export const Route = createFileRoute("/admin/reviews")({
  beforeLoad: async ({ location }) => requireAdminSession("admin-reviews", location.pathname),
  component: AdminReviewsModerationPage,
});

export type ReviewModerationFilter = "pending" | "hidden" | "deleted";
const FILTERS: readonly ReviewModerationFilter[] = ["pending", "hidden", "deleted"];

export type AdminModerationAction = "hide" | "restore" | "soft_delete" | "purge";

/** The server enforces the same floor (`reason` trimmed, min 8). The UI never sends less. */
export const MIN_MODERATION_REASON_LENGTH = 8;

const ACTION_DONE_COPY: Record<AdminModerationAction, string> = {
  hide: "hidden",
  restore: "restored",
  soft_delete: "deleted",
  purge: "purged",
};

/** "Review hidden" or "Comment purged": the noun follows the item, not a fixed word. */
export function moderationToastText(
  targetType: AdminReviewQueueItem["targetType"],
  action: AdminModerationAction,
): string {
  const noun = targetType === "article_comment" ? "Comment" : "Review";
  return `${noun} ${ACTION_DONE_COPY[action]}`;
}

export function isModerationReasonValid(reason: string): boolean {
  return reason.trim().length >= MIN_MODERATION_REASON_LENGTH;
}

export function AdminReviewsModerationPage() {
  const listFn = useServerFn(listModeratedReviews);
  const modReviewFn = useServerFn(moderateSessionReview);
  const modCommentFn = useServerFn(moderateArticleComment);
  const listStoreReviewsFn = useServerFn(listAdminProductReviews);
  const modStoreReviewFn = useServerFn(moderateAdminProductReview);
  const qc = useQueryClient();

  const [section, setSection] = useState<"community" | "store">("community");
  const [storeStatusFilter, setStoreStatusFilter] = useState<"all" | "visible" | "hidden">("all");
  const [storeReplyById, setStoreReplyById] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<ReviewModerationFilter>("pending");
  const [reasonById, setReasonById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{
    item: AdminReviewQueueItem;
    action: "soft_delete" | "purge";
  } | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-reviews-queue", filter],
    queryFn: () => listFn({ data: { filter } }),
    enabled: section === "community",
  });

  const storeQ = useQuery({
    queryKey: ["admin-product-reviews", storeStatusFilter],
    queryFn: () => listStoreReviewsFn({ data: { status: storeStatusFilter } }),
    enabled: section === "store",
    throwOnError: false,
  });

  async function handleStoreReviewAction(
    item: AdminProductReviewItem,
    action: "hide" | "restore" | "reply",
  ) {
    setBusyId(item.id);
    try {
      if (action === "reply") {
        const reply_text = (storeReplyById[item.id] ?? "").trim();
        if (reply_text.length < 2) {
          toast.error("Write a store reply first.");
          return;
        }
        await modStoreReviewFn({ data: { review_id: item.id, action: "reply", reply_text } });
        toast.success("Store reply saved");
        setStoreReplyById((prev) => ({ ...prev, [item.id]: "" }));
      } else {
        const reason = (reasonById[item.id] ?? "").trim();
        if (!isModerationReasonValid(reason)) {
          toast.error(`Write a moderation reason of at least ${MIN_MODERATION_REASON_LENGTH} characters.`);
          return;
        }
        await modStoreReviewFn({ data: { review_id: item.id, action, reason } });
        toast.success(action === "hide" ? "Product review hidden" : "Product review restored");
      }
      void qc.invalidateQueries({ queryKey: ["admin-product-reviews"] });
    } catch (err: unknown) {
      toast.error(err instanceof Error && err.message ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  }

  const items: AdminReviewQueueItem[] = data?.items ?? [];
  const isAdmin = Boolean(data?.isAdmin);

  async function handleAction(item: AdminReviewQueueItem, action: AdminModerationAction) {
    // No silent boilerplate: a reason the moderator typed is the only reason we send.
    const reason = (reasonById[item.id] ?? "").trim();
    if (!isModerationReasonValid(reason)) {
      toast.error(`Write a moderation reason of at least ${MIN_MODERATION_REASON_LENGTH} characters.`);
      return;
    }

    setBusyId(item.id);
    try {
      if (item.targetType === "article_comment") {
        await modCommentFn({ data: { comment_id: item.id, action, reason } });
      } else {
        await modReviewFn({ data: { review_id: item.id, action, reason } });
      }
      toast.success(moderationToastText(item.targetType, action));
      void qc.invalidateQueries({ queryKey: ["admin-reviews-queue"] });
    } catch (err: unknown) {
      toast.error(err instanceof Error && err.message ? err.message : "Moderation failed");
    } finally {
      setBusyId(null);
    }
  }

  function requestAction(item: AdminReviewQueueItem, action: AdminModerationAction) {
    if (action === "soft_delete" || action === "purge") {
      setConfirming({ item, action });
      return;
    }
    void handleAction(item, action);
  }

  const reasonOk = (item: AdminReviewQueueItem) => isModerationReasonValid(reasonById[item.id] ?? "");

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
          onClick={() => void (section === "store" ? storeQ.refetch() : refetch())}
          className="rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:border-primary"
        >
          Refresh queue
        </button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setSection("community")}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            section === "community"
              ? "bg-primary text-primary-foreground"
              : "border border-border bg-card/40 text-muted-foreground hover:text-foreground"
          }`}
        >
          Sessions &amp; Articles
        </button>
        <button
          type="button"
          data-testid="admin-store-reviews-tab"
          onClick={() => setSection("store")}
          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
            section === "store"
              ? "bg-primary text-primary-foreground"
              : "border border-border bg-card/40 text-muted-foreground hover:text-foreground"
          }`}
        >
          Store Product Reviews
        </button>
      </div>

      {section === "store" ? (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap gap-2">
            {(["all", "visible", "hidden"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStoreStatusFilter(st)}
                className={`rounded-full border px-3 py-1 text-xs capitalize transition ${
                  storeStatusFilter === st
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-card/40 text-muted-foreground hover:border-primary/60"
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {storeQ.isLoading && (
            <p className="text-sm text-muted-foreground">Loading store product reviews…</p>
          )}
          {storeQ.error && (
            <p role="alert" className="text-sm text-rose-400">
              {(storeQ.error as Error).message || "Failed to load store product reviews."}
            </p>
          )}
          {!storeQ.isLoading && !storeQ.error && (storeQ.data?.items?.length ?? 0) === 0 && (
            <div className="rounded-xl border border-border bg-card/40 p-8 text-center text-sm text-muted-foreground">
              No store product reviews found.
            </div>
          )}

          {(storeQ.data?.items ?? []).map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-border bg-card/40 p-4 text-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-card px-2 py-0.5 font-mono text-xs uppercase text-muted-foreground">
                    {item.product_title}
                  </span>
                  <span className="font-medium text-foreground">{item.author_name}</span>
                  <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300">
                    {item.verified_kind === "free_claim" ? "Verified Free Claim" : "Verified Purchase"}
                  </span>
                  <span className="text-xs text-amber-300">{item.rating} ★</span>
                  <span className="rounded border border-border px-2 py-0.5 text-xs capitalize">
                    {item.status}
                  </span>
                </div>
                <span className="text-xs text-muted-foreground">{item.created_at?.slice(0, 10)}</span>
              </div>

              <p className="mt-2 whitespace-pre-wrap text-foreground">
                {item.body || "(Star rating only)"}
              </p>

              {item.photo_url && (
                <img
                  src={item.photo_url}
                  alt="Customer review attachment"
                  className="mt-2 max-h-40 rounded-lg object-cover ring-1 ring-border"
                />
              )}

              {item.admin_reply && (
                <div className="mt-2 rounded-lg border border-amber-400/25 bg-amber-400/5 px-3 py-2 text-xs">
                  <span className="font-semibold text-amber-300">Official Store Reply: </span>
                  <span>{item.admin_reply}</span>
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={storeReplyById[item.id] ?? ""}
                  onChange={(e) =>
                    setStoreReplyById((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  placeholder="Write an official ILWIR Store reply…"
                  className="min-w-[200px] flex-1 rounded-md border border-border bg-background/60 px-2.5 py-1 text-xs"
                />
                <button
                  type="button"
                  disabled={busyId === item.id || (storeReplyById[item.id] ?? "").trim().length < 2}
                  onClick={() => void handleStoreReviewAction(item, "reply")}
                  className="rounded-md border border-primary/40 bg-primary/15 px-3 py-1 text-xs font-medium text-primary hover:bg-primary/25 disabled:opacity-50"
                >
                  Save reply
                </button>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={reasonById[item.id] ?? ""}
                  onChange={(e) =>
                    setReasonById((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  placeholder={`Moderation reason (min ${MIN_MODERATION_REASON_LENGTH} chars)…`}
                  className="min-w-[200px] flex-1 rounded-md border border-border bg-background/60 px-2.5 py-1 text-xs"
                />
                {item.status !== "visible" && (
                  <button
                    type="button"
                    disabled={busyId === item.id || !isModerationReasonValid(reasonById[item.id] ?? "")}
                    onClick={() => void handleStoreReviewAction(item, "restore")}
                    className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    Restore
                  </button>
                )}
                {item.status !== "hidden" && (
                  <button
                    type="button"
                    disabled={busyId === item.id || !isModerationReasonValid(reasonById[item.id] ?? "")}
                    onClick={() => void handleStoreReviewAction(item, "hide")}
                    className="rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                  >
                    Hide
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      ) : (
      <>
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

      {error ? (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 text-sm text-rose-400">
          <span>{(error as Error).message || "Failed to load moderation queue."}</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="rounded-md border border-border px-3 py-1 text-xs font-medium text-foreground hover:border-primary"
          >
            Try again
          </button>
        </div>
      ) : null}

      {!isLoading && !error && items.length === 0 ? (
        <div className="mt-8 rounded-xl border border-border bg-card/40 p-8 text-center text-sm text-muted-foreground">
          No <span className="capitalize text-foreground">{filter}</span> reviews or comments.
        </div>
      ) : null}

      {!error && items.length > 0 && (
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
                  placeholder={`Moderation reason (min ${MIN_MODERATION_REASON_LENGTH} chars)…`}
                  aria-label={`Moderation reason for ${item.id}`}
                  aria-invalid={!reasonOk(item)}
                  className="min-w-[200px] flex-1 rounded-md border border-border bg-background/60 px-2.5 py-1 text-xs"
                />
                {(item.status === "hidden" ||
                  item.status === "pending" ||
                  (item.status === "deleted" && item.isRecoverable)) && (
                  <button
                    type="button"
                    disabled={busyId === item.id || !reasonOk(item)}
                    onClick={() => requestAction(item, "restore")}
                    className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    {item.status === "pending" ? "Approve / Restore" : "Restore"}
                  </button>
                )}
                {item.status !== "hidden" && (
                  <button
                    type="button"
                    disabled={busyId === item.id || !reasonOk(item)}
                    onClick={() => requestAction(item, "hide")}
                    className="rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                  >
                    Hide
                  </button>
                )}
                {isAdmin && item.status !== "deleted" && (
                  <button
                    type="button"
                    disabled={busyId === item.id || !reasonOk(item)}
                    onClick={() => requestAction(item, "soft_delete")}
                    className="rounded-md border border-rose-500/40 bg-rose-500/15 px-3 py-1 text-xs font-medium text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                  >
                    Delete (30d)
                  </button>
                )}
                {isAdmin && item.status === "deleted" && (
                  <button
                    type="button"
                    disabled={busyId === item.id || !reasonOk(item)}
                    onClick={() => requestAction(item, "purge")}
                    className="rounded-md border border-rose-600/60 bg-rose-600/20 px-3 py-1 text-xs font-medium text-rose-100 hover:bg-rose-600/30 disabled:opacity-50"
                  >
                    Hard Purge
                  </button>
                )}
              </div>
              {!reasonOk(item) && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Write a reason of at least {MIN_MODERATION_REASON_LENGTH} characters to act on this item.
                </p>
              )}

              {item.targetType === "session_review" && (
                <ReviewStaffChip
                  targetId={item.id}
                  currentStatus={item.status}
                  onModerated={() => {
                    void qc.invalidateQueries({ queryKey: ["admin-reviews-queue"] });
                  }}
                />
              )}
            </article>
          ))}
        </div>
      )}

      <AlertDialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirming?.action === "purge" ? "Hard purge this item?" : "Delete this item for 30 days?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirming?.action === "purge"
                ? "This permanently removes the item. It cannot be recovered."
                : "It moves to the deleted queue and can be restored within 30 days."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const pending = confirming;
                setConfirming(null);
                if (pending) void handleAction(pending.item, pending.action);
              }}
            >
              {confirming?.action === "purge" ? "Hard purge" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      </>
      )}
    </div>
  );
}
