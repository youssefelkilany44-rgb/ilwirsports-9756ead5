/**
 * /me/organizing/payouts — per-organizer payout history.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Banknote, CheckCircle2, Clock, XCircle, Loader2 } from "lucide-react";
import { listOrganizerPayouts, getOrganizerEarnings } from "@/lib/payouts.functions";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/_authenticated/me/organizing/payouts")({
  head: () => ({ meta: [{ title: "My Payouts — ILWIR" }, { name: "robots", content: "noindex" }] }),
  component: MyPayouts,
});

const fmt = (cents: number) => `RM ${(cents / 100).toFixed(2)}`;

function MyPayouts() {
  const listFn = useServerFn(listOrganizerPayouts);
  const earningsFn = useServerFn(getOrganizerEarnings);
  const { data: listing } = useQuery({
    queryKey: ["my-payouts"],
    queryFn: () => listFn({ data: {} }),
  });
  const { data: earnings } = useQuery({
    queryKey: ["my-earnings"],
    queryFn: () => earningsFn({ data: {} }),
  });

  const items = (listing?.items ?? []) as any[];
  return (
    <main className="mx-auto max-w-3xl pb-6">
      <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/me/organizing" />
        <h1 className="font-display text-sm font-bold text-pearl">Payouts</h1>
      </div>
      <div className="px-4 pt-6">
        <header className="mb-5">
          <p className="text-[10px] uppercase tracking-[0.28em] text-emerald-glow">Payouts</p>
          <h1 className="font-display text-2xl font-bold text-pearl mt-1">Your payout history</h1>
        </header>

        {earnings && (
          <div className="grid grid-cols-3 gap-2 mb-5">
            <Stat label="Paid out" value={fmt(earnings.paid_out_cents)} tone="emerald" />
            <Stat
              label="In progress"
              value={fmt(earnings.in_flight_cents + earnings.pending_payout_cents)}
              tone="amber"
            />
            <Stat label="Unbatched" value={fmt(earnings.unbatched_net_cents)} tone="muted" />
          </div>
        )}

        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border/70 bg-card/40 p-6 text-center text-sm text-muted-foreground">
            No payouts yet. Once your competitions earn over RM 50 in a cycle, a payout is queued.
          </div>
        ) : (
          <ul className="grid gap-2.5">
            {items.map((p) => (
              <li key={p.id} className="rounded-2xl border border-border bg-card/70 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                      {new Date(p.period_start).toLocaleDateString()} →{" "}
                      {new Date(p.period_end).toLocaleDateString()}
                    </div>
                    <div className="font-display text-lg font-bold text-pearl mt-0.5">
                      {fmt(p.net_cents)}
                    </div>
                    <div className="text-[12px] text-muted-foreground">
                      {p.order_count} order{p.order_count === 1 ? "" : "s"} · gross{" "}
                      {fmt(p.gross_cents)} · commission {fmt(p.commission_cents)}
                    </div>
                    {p.hitpay_payout_id && (
                      <div className="text-[11px] text-muted-foreground mt-1">
                        Ref: {p.hitpay_payout_id}
                      </div>
                    )}
                    {p.failed_reason && (
                      <div className="text-[12px] text-red-300 mt-1">{p.failed_reason}</div>
                    )}
                  </div>
                  <StatusPill status={p.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "emerald" | "amber" | "muted";
}) {
  const colors =
    tone === "emerald" ? "text-emerald-300" : tone === "amber" ? "text-amber-300" : "text-pearl";
  return (
    <div className="rounded-2xl border border-border bg-card/70 p-3">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`font-display text-lg font-bold mt-0.5 ${colors}`}>{value}</div>
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, { icon: typeof Clock; cls: string; label: string }> = {
    pending: { icon: Clock, cls: "bg-amber-500/10 text-amber-300", label: "Pending" },
    in_progress: { icon: Loader2, cls: "bg-blue-500/10 text-blue-300", label: "In progress" },
    paid: { icon: CheckCircle2, cls: "bg-emerald-500/10 text-emerald-300", label: "Paid" },
    failed: { icon: XCircle, cls: "bg-red-500/10 text-red-300", label: "Failed" },
  };
  const m = map[status] ?? map.pending;
  const Icon = m.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium shrink-0 ${m.cls}`}
    >
      <Icon className="size-3.5" /> {m.label}
    </span>
  );
}
