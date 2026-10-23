import { useState } from "react";
import { useStaffLens } from "@/hooks/use-staff-lens";
import {
  moderateArticleComment,
  moderateSessionReview,
} from "@/lib/session-reviews.functions";

export type ReviewModerationAction = "hide" | "restore" | "soft_delete";

export type ReviewStaffChipProps = {
  targetId: string;
  targetType?: "session_review" | "article_comment";
  currentStatus?: string;
  defaultReason?: string;
  onModerated?: (
    action: ReviewModerationAction,
    reason: string,
    result?: Record<string, unknown> | null,
  ) => void | Promise<void>;
};

const DEFAULT_REASONS: Record<ReviewModerationAction, string> = {
  hide: "Hidden via inline staff lens moderation",
  restore: "Restored via inline staff lens moderation",
  soft_delete: "Soft-deleted via inline admin lens moderation",
};

/**
 * T185 (FR-089) — Inline moderation chip for session reviews and article comments.
 *
 * Strictly gated by `useStaffLens()`:
 * - Hidden (`null`) when Staff Lens is off (`!enabled`) or the viewer is not staff (`!isStaff`).
 * - Moderator + Admin see `Hide` and `Restore`.
 * - Only Admin (`isAdmin === true`) sees `Delete` (`soft_delete`, 30-day recoverable).
 */
export function ReviewStaffChip({
  targetId,
  targetType = "session_review",
  currentStatus,
  defaultReason = "",
  onModerated,
}: ReviewStaffChipProps) {
  const { enabled, isStaff, isAdmin } = useStaffLens();
  const [reason, setReason] = useState(defaultReason);
  const [busyAction, setBusyAction] = useState<ReviewModerationAction | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [errorNote, setErrorNote] = useState<string | null>(null);

  if (!enabled || !isStaff) {
    return null;
  }

  async function runAction(action: ReviewModerationAction) {
    if (action === "soft_delete" && !isAdmin) {
      setErrorNote("Admin role required to delete reviews.");
      return;
    }
    const effectiveReason = reason.trim().length >= 8 ? reason.trim() : DEFAULT_REASONS[action];
    setBusyAction(action);
    setErrorNote(null);
    setStatusNote(null);
    try {
      let payload: Record<string, unknown> | null = null;
      if (targetType === "article_comment") {
        const res = (await moderateArticleComment({
          data: { comment_id: targetId, action, reason: effectiveReason },
        })) as any;
        payload = res?.result ?? null;
      } else {
        const res = (await moderateSessionReview({
          data: { review_id: targetId, action, reason: effectiveReason },
        })) as any;
        payload = res?.aggregate ?? null;
      }
      await onModerated?.(action, effectiveReason, payload);
      setStatusNote(
        action === "hide"
          ? "Hidden"
          : action === "restore"
            ? "Restored"
            : "Moved to 30-day deleted queue",
      );
    } catch (err: any) {
      setErrorNote(err?.message ?? "Moderation action failed");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div
      data-testid="review-staff-chip"
      aria-label="Staff review moderation controls"
      className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/30 bg-obsidian/90 px-3 py-2 text-xs text-ivory"
    >
      <span className="font-mono text-[11px] uppercase tracking-wider text-emerald-400">
        Staff Lens{currentStatus ? ` · ${currentStatus}` : ""}
      </span>
      <input
        type="text"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (min 8 chars)…"
        aria-label="Moderation reason"
        className="min-w-[160px] flex-1 rounded-md border border-white/15 bg-black/40 px-2 py-1 text-xs text-ivory placeholder:text-mist/60 focus:border-emerald-400 focus:outline-none"
      />
      <button
        type="button"
        disabled={busyAction !== null}
        onClick={() => void runAction("hide")}
        className="rounded-md border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
      >
        Hide
      </button>
      <button
        type="button"
        disabled={busyAction !== null}
        onClick={() => void runAction("restore")}
        className="rounded-md border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
      >
        Restore
      </button>
      {isAdmin && (
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => void runAction("soft_delete")}
          className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 font-medium text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
        >
          Delete
        </button>
      )}
      {statusNote && (
        <span role="status" className="text-[11px] text-emerald-300">
          {statusNote}
        </span>
      )}
      {errorNote && (
        <span role="alert" className="text-[11px] text-rose-300">
          {errorNote}
        </span>
      )}
    </div>
  );
}
