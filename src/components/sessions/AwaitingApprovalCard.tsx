/**
 * Premium "Awaiting Approval" status card shown to a participant after
 * they upload their receipt and the host hasn't reviewed it yet. Glass
 * surface, animated emerald glow, queue position, live status pill.
 */
import { motion } from "framer-motion";
import { Loader2, ShieldCheck, Clock } from "lucide-react";
import { format } from "date-fns";

type Props = {
  referenceId: string | null;
  amountCents?: number | null;
  currency?: string | null;
  submittedAt?: string | null;
  queuePosition?: number | null;
  status?: "pending" | "approved" | "rejected" | "reupload_requested" | string;
};

export function AwaitingApprovalCard({
  referenceId,
  amountCents,
  currency,
  submittedAt,
  queuePosition,
  status = "pending",
}: Props) {
  const amount =
    typeof amountCents === "number" ? (amountCents / 100).toFixed(2) : "—";
  const submitted = submittedAt
    ? format(new Date(submittedAt), "PP · p")
    : "Just now";

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 220, damping: 22 }}
      className="relative overflow-hidden rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-emerald-950/40 via-background/60 to-background/30 p-5 backdrop-blur-xl shadow-[0_8px_40px_-8px_rgba(16,185,129,0.35)]"
    >
      {/* Animated emerald glow */}
      <motion.div
        aria-hidden
        className="pointer-events-none absolute -inset-12 rounded-full bg-emerald-400/10 blur-3xl"
        animate={{ opacity: [0.3, 0.65, 0.3], scale: [0.9, 1.05, 0.9] }}
        transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
      />

      <div className="relative flex items-start gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 ring-1 ring-emerald-400/30">
          <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
        </div>

        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold tracking-tight">
              Awaiting Approval
            </h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-400/30">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </span>
              {status === "pending" ? "In review" : status}
            </span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Your receipt is queued for the host. You'll be notified the moment
            it's verified.
          </p>

          <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-muted-foreground">Reference</dt>
              <dd className="font-mono text-sm font-semibold tracking-wider text-emerald-300">
                {referenceId ?? "—"}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Fee paid</dt>
              <dd className="text-sm font-semibold">
                {currency ?? "MYR"} {amount}
              </dd>
            </div>
            <div className="col-span-2 flex items-center justify-between gap-3 rounded-lg border border-white/5 bg-background/40 px-3 py-2">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Clock className="h-3.5 w-3.5" />
                <span className="text-[11px]">Submitted {submitted}</span>
              </div>
              {typeof queuePosition === "number" && queuePosition > 0 && (
                <div className="flex items-center gap-1.5 text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span className="text-[11px] font-medium">
                    #{queuePosition} in queue
                  </span>
                </div>
              )}
            </div>
          </dl>
        </div>
      </div>
    </motion.div>
  );
}
