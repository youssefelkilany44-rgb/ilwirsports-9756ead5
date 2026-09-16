import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  LayoutDashboard,
  Loader2,
  QrCode,
  Settings2,
  ShieldCheck,
  ShieldQuestion,
} from "lucide-react";

/**
 * Host-only quick actions grid for /sessions/$sessionId.
 *
 * Extracted verbatim from the route on 2026-09-16 (Spec 012 Phase 8 route
 * recovery). The route keeps ownership of manage-sheet state and the
 * Host Operations navigation guard; this component only renders.
 */
export type HostQuickActionsProps = {
  sessionId: string;
  /** session.access ("private" gates the Join Requests console). */
  access: string | null | undefined;
  /** session.fee_cents (> 0 shows the Payments console). */
  feeCents: number;
  hostOpsNavigating: boolean;
  hostOpsError: string | null;
  onOpenManage: () => void;
  onOpenHostOperations: (event: any) => void;
};

export function HostQuickActions({
  sessionId,
  access,
  feeCents,
  hostOpsNavigating,
  hostOpsError,
  onOpenManage,
  onOpenHostOperations,
}: HostQuickActionsProps) {
  return (
    <section className="mt-6 grid grid-cols-2 gap-3 px-5">
      <button
        type="button"
        onClick={onOpenManage}
        className="col-span-2 flex w-full items-center gap-3 rounded-2xl border border-emerald-core/40 bg-gradient-onyx p-4 text-left transition hover:border-emerald-core active:scale-[0.99]"
      >
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-emerald-core/15 text-emerald-glow">
          <Settings2 className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
            Manage session
          </p>
          <p className="mt-0.5 font-display text-sm font-bold text-pearl">
            Edit, reschedule, lock or cancel
          </p>
          <p className="mt-1 text-[11px] text-mist">
            Squad gets calm, batched updates — no spam.
          </p>
        </div>
        <ArrowRight className="h-4 w-4 shrink-0 text-emerald-glow" />
      </button>
      <Link
        to="/sessions/$sessionId/host"
        params={{ sessionId }}
        onClick={onOpenHostOperations}
        aria-busy={hostOpsNavigating}
        className={`col-span-2 flex w-full items-center gap-3 rounded-2xl border border-[var(--border-active-gold)] bg-gradient-onyx p-4 text-left transition hover:shadow-emerald-soft active:scale-[0.99] ${hostOpsNavigating ? "pointer-events-none opacity-70" : ""}`}
      >
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gold/15 text-gold">
          {hostOpsNavigating ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <LayoutDashboard className="h-5 w-5" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-gold">
            Host Operations
          </p>
          <p className="mt-0.5 font-display text-sm font-bold text-pearl">
            {hostOpsNavigating ? "Opening host dashboard…" : "Open the live host dashboard"}
          </p>
          <p className="mt-1 text-[11px] text-mist">
            Track participants, XP feed, payments & launch live polls.
          </p>
        </div>
        <ArrowRight className="h-4 w-4 shrink-0 text-gold" />
      </Link>
      {hostOpsError && (
        <p className="col-span-2 -mt-1 rounded-2xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-[11px] font-semibold text-destructive">
          {hostOpsError}
        </p>
      )}
      <Link
        to="/sessions/$sessionId/scan"
        params={{ sessionId }}
        className="rounded-2xl border border-border bg-gradient-onyx p-4 transition hover:border-emerald-core/60"
      >
        <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-core/15 text-emerald-glow">
          <QrCode className="h-4 w-4" />
        </div>
        <p className="mt-3 font-display text-sm font-bold text-pearl">Attendance Scanner</p>
        <p className="mt-0.5 text-[10px] uppercase tracking-[0.22em] text-mist">
          Scan player QRs
        </p>
      </Link>
      {access === "private" && (
        <Link
          to="/sessions/$sessionId/requests"
          params={{ sessionId }}
          className="rounded-2xl border border-[var(--border-active-gold)] bg-gradient-onyx p-4 transition hover:border-gold/80"
        >
          <div className="grid h-10 w-10 place-items-center rounded-full bg-gold/15 text-gold">
            <ShieldQuestion className="h-4 w-4" />
          </div>
          <p className="mt-3 font-display text-sm font-bold text-pearl">
            Join Requests Console
          </p>
          <p className="mt-0.5 text-[10px] uppercase tracking-[0.22em] text-mist">
            Approve or reject
          </p>
        </Link>
      )}
      {feeCents > 0 && (
        <Link
          to="/sessions/$sessionId/payments"
          params={{ sessionId }}
          className="rounded-2xl border border-border bg-gradient-onyx p-4 transition hover:border-gold/60"
        >
          <div className="grid h-10 w-10 place-items-center rounded-full bg-gold/15 text-gold">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <p className="mt-3 font-display text-sm font-bold text-pearl">Payments Console</p>
          <p className="mt-0.5 text-[10px] uppercase tracking-[0.22em] text-mist">
            Approve receipts
          </p>
        </Link>
      )}
    </section>
  );
}
