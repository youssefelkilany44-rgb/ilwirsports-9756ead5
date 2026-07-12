/**
 * ReviewStatusBanner — surfaces a competition's review state on its console.
 * Shown only when not 'approved'. Pending → amber. Rejected → red with note
 * + Resubmit. Approved → renders nothing.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, MessageCircle, RotateCcw, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { resubmitCompetitionForReview } from "@/lib/organizer.functions";

export function ReviewStatusBanner({
  competitionType,
  competitionId,
  reviewStatus,
  reviewNote,
  invalidateKey,
}: {
  competitionType: "league" | "tournament";
  competitionId: string;
  reviewStatus: "pending_review" | "approved" | "rejected" | string | null | undefined;
  reviewNote?: string | null;
  invalidateKey?: unknown[];
}) {
  const qc = useQueryClient();
  const resubmitFn = useServerFn(resubmitCompetitionForReview);
  const resubmit = useMutation({
    mutationFn: () => resubmitFn({ data: { competitionType, competitionId } }),
    onSuccess: () => {
      toast.success("Resubmitted for review");
      if (invalidateKey) qc.invalidateQueries({ queryKey: invalidateKey });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to resubmit"),
  });

  if (!reviewStatus || reviewStatus === "approved") return null;

  if (reviewStatus === "pending_review") {
    return (
      <div className="mb-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm text-amber-200">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="size-4 mt-0.5 shrink-0" />
          <div className="flex-1">
            <p className="font-semibold">Awaiting admin review</p>
            <p className="text-amber-200/80 text-[12.5px] mt-0.5">
              Your {competitionType} isn't visible to players yet. We'll notify you when a decision
              is made.
            </p>
            <Link
              to="/chats"
              className="mt-2 inline-flex items-center gap-1.5 text-[12px] font-medium underline-offset-2 hover:underline"
            >
              <MessageCircle className="size-3.5" /> Open support chat
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // rejected
  return (
    <div className="mb-4 rounded-2xl border border-red-500/40 bg-red-500/10 p-3.5 text-sm text-red-200">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="size-4 mt-0.5 shrink-0" />
        <div className="flex-1">
          <p className="font-semibold">Rejected</p>
          {reviewNote && <p className="text-red-200/80 text-[12.5px] mt-0.5">{reviewNote}</p>}
          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              onClick={() => resubmit.mutate()}
              disabled={resubmit.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 px-2.5 py-1 text-[12px] font-medium disabled:opacity-60"
            >
              {resubmit.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <RotateCcw className="size-3.5" />
              )}
              Resubmit
            </button>
            <Link
              to="/chats"
              className="inline-flex items-center gap-1.5 text-[12px] font-medium underline-offset-2 hover:underline"
            >
              <MessageCircle className="size-3.5" /> Open support chat
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
