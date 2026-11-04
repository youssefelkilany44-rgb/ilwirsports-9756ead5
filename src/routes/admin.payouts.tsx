import { csvSafeCell } from "@/lib/csv-safe";
/**
 * /admin/payouts — admin payout queue: compute, mark paid, mark failed, retry, reveal bank.
 */
import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  CheckCircle2,
  Clock,
  XCircle,
  Loader2,
  Eye,
  Play,
  RotateCcw,
  Download,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { PlayerChip } from "@/components/identity/PlayerChip";
import { StoreAdminSurfaceState } from "@/components/admin/StoreAdminSurfaceState";

import {
  listOrganizerPayouts,
  computeOrganizerPayouts,
  markOrganizerPayoutPaid,
  markOrganizerPayoutFailed,
  retryOrganizerPayout,
  adminRevealBankAccount,
} from "@/lib/payouts.functions";

export const Route = createFileRoute("/admin/payouts")({
  head: () => ({
    meta: [{ title: "Payouts · ILWIR Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminPayouts,
});

const fmt = (cents: number) => `RM ${((cents ?? 0) / 100).toFixed(2)}`;

type StatusTab = "pending" | "in_progress" | "paid" | "failed" | "all";
const TABS: { key: StatusTab; label: string }[] = [
  { key: "pending", label: "Pending" },
  { key: "in_progress", label: "In Progress" },
  { key: "paid", label: "Paid" },
  { key: "failed", label: "Failed" },
  { key: "all", label: "All" },
];

function lastWeekRange() {
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  const day = end.getUTCDay() || 7;
  end.setUTCDate(end.getUTCDate() - day);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 6);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}
function lastMonthRange() {
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

function AdminPayouts() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<StatusTab>("pending");
  const listFn = useServerFn(listOrganizerPayouts);
  const computeFn = useServerFn(computeOrganizerPayouts);
  const markPaidFn = useServerFn(markOrganizerPayoutPaid);
  const markFailedFn = useServerFn(markOrganizerPayoutFailed);
  const retryFn = useServerFn(retryOrganizerPayout);
  const revealFn = useServerFn(adminRevealBankAccount);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["admin-payouts", tab],
    queryFn: () => listFn({ data: { status: tab } }),
  });
  const items = (data?.items ?? []) as any[];

  const [paidDialog, setPaidDialog] = useState<{ id: string; net: number } | null>(null);
  const [paidRef, setPaidRef] = useState("");
  const [paidNote, setPaidNote] = useState("");

  const [failDialog, setFailDialog] = useState<{ id: string } | null>(null);
  const [failReason, setFailReason] = useState("");

  const compute = useMutation({
    mutationFn: async (cadence: "weekly" | "monthly") => {
      const { start, end } = cadence === "weekly" ? lastWeekRange() : lastMonthRange();
      // Live-fire money computation behind an explicit confirm: the server
      // supports dryRun previews, but these buttons skip straight to live.
      if (
        !window.confirm(
          `Compute ${cadence} payouts for ${start} → ${end} LIVE? This creates real payout rows. Use the dry-run preview first if unsure.`,
        )
      ) {
        throw new Error("Cancelled by operator");
      }
      return computeFn({ data: { periodStart: start, periodEnd: end, dryRun: false } });
    },
    onSuccess: (r: any) => {
      toast.success(
        `Computed payouts: ${r.inserted ?? 0} created, ${r.skipped?.length ?? 0} skipped.`,
      );
      qc.invalidateQueries({ queryKey: ["admin-payouts"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Compute failed"),
  });

  const csv = useMemo(() => {
    const header =
      "id,organizer,period_start,period_end,gross_cents,commission_cents,net_cents,order_count,status,bank_name,holder,last4\n";
    const lines = items.map((r) => {
      const o = r.organizer ?? {};
      return [
        r.id,
        (o.display_name ?? o.username ?? r.organizer_user_id).replace(/,/g, " "),
        r.period_start,
        r.period_end,
        r.gross_cents,
        r.commission_cents,
        r.net_cents,
        r.order_count,
        r.status,
        (o.payout_bank_name ?? "").replace(/,/g, " "),
        (o.payout_holder_name ?? "").replace(/,/g, " "),
        o.payout_bank_account_last4 ?? "",
      ]
        .map(csvSafeCell)
        .join(",");
    });
    return header + lines.join("\n");
  }, [items]);

  function downloadCsv() {
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ilwir-payouts-${tab}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function onReveal(userId: string) {
    try {
      const res = await revealFn({ data: { userId } });
      if (res?.account) {
        await navigator.clipboard.writeText(res.account);
        toast.success(`Copied to clipboard: ${res.account}`);
      } else {
        toast.error("No account on file");
      }
    } catch (e: any) {
      toast.error(e?.message ?? "Reveal failed");
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-6">
      <header className="mb-4 flex items-start justify-between gap-3 flex-wrap">
        <div>
          <p className="text-[10px] uppercase tracking-[0.28em] text-emerald-glow">Admin</p>
          <h1 className="font-display text-2xl font-bold text-pearl mt-1">Payouts queue</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Weekly (Pro / Elite) and monthly (Free / Plus) batches. Execute the bank transfer in
            HitPay then mark paid here with the reference.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={() => compute.mutate("weekly")}
            disabled={compute.isPending}
          >
            <Play className="size-3.5 mr-1" /> Run weekly now
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => compute.mutate("monthly")}
            disabled={compute.isPending}
          >
            <Play className="size-3.5 mr-1" /> Run monthly now
          </Button>
          <Button variant="outline" size="sm" onClick={downloadCsv}>
            <Download className="size-3.5 mr-1" /> CSV
          </Button>
        </div>
      </header>

      <div className="flex gap-1.5 mb-4 rounded-full border border-border bg-card/40 p-1 w-fit">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3 py-1.5 rounded-full text-[12px] font-medium transition-colors ${
              tab === t.key
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-pearl"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error ? (
        <StoreAdminSurfaceState
          surfaceId="payouts"
          surfaceName="the payout queue"
          isLoading={false}
          error={error}
          onRetry={() => refetch()}
        />
      ) : isLoading ? (
        <div className="grid gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-24 rounded-2xl border border-border bg-card/60" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/70 bg-card/40 p-6 text-center text-sm text-muted-foreground">
          No payouts in this state.
        </div>
      ) : (
        <ul className="grid gap-2.5">
          {items.map((p) => {
            const o = p.organizer ?? {};
            return (
              <li key={p.id} className="rounded-2xl border border-border bg-card/70 p-3.5">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="min-w-0 flex items-start gap-3">
                    <PlayerChip
                      userId={p.organizer_user_id}
                      avatarUrl={o.avatar_url}
                      displayName={o.display_name ?? o.username ?? "Organizer"}
                      tier={o.display_tier ?? "free"}
                      verified={o.is_verified}
                      size="md"
                      subline={null}
                    />
                    <div>
                      <div className="text-[11px] text-muted-foreground">
                        {new Date(p.period_start).toLocaleDateString()} →{" "}
                        {new Date(p.period_end).toLocaleDateString()} · {p.order_count} order
                        {p.order_count === 1 ? "" : "s"}
                      </div>
                      <div className="text-[12px] text-muted-foreground mt-0.5">
                        gross {fmt(p.gross_cents)} · commission {fmt(p.commission_cents)}
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-1 flex items-center gap-2">
                        {o.payout_bank_name ?? "—"} · {o.payout_holder_name ?? "—"} · ••••{" "}
                        {o.payout_bank_account_last4 ?? "—"}
                        <button
                          onClick={() => onReveal(p.organizer_user_id)}
                          className="text-primary hover:underline inline-flex items-center gap-1"
                        >
                          <Eye className="size-3" /> reveal
                        </button>
                      </div>
                      {p.hitpay_payout_id && (
                        <div className="text-[11px] text-emerald-300 mt-1">
                          Ref: {p.hitpay_payout_id}
                        </div>
                      )}
                      {p.failed_reason && (
                        <div className="text-[12px] text-red-300 mt-1">{p.failed_reason}</div>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <div className="font-display text-xl font-bold text-pearl">
                      {fmt(p.net_cents)}
                    </div>
                    <StatusPill status={p.status} />
                    <div className="flex gap-2">
                      {(p.status === "pending" || p.status === "in_progress") && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => {
                              setPaidDialog({ id: p.id, net: p.net_cents });
                              setPaidRef("");
                              setPaidNote("");
                            }}
                          >
                            Mark paid
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setFailDialog({ id: p.id });
                              setFailReason("");
                            }}
                          >
                            Mark failed
                          </Button>
                        </>
                      )}
                      {p.status === "failed" && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={async () => {
                            try {
                              await retryFn({ data: { payoutId: p.id } });
                              toast.success("Retry scheduled");
                              qc.invalidateQueries({ queryKey: ["admin-payouts"] });
                            } catch (e: any) {
                              toast.error(e?.message ?? "Retry failed");
                            }
                          }}
                        >
                          <RotateCcw className="size-3.5 mr-1" /> Retry
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={!!paidDialog} onOpenChange={(o) => !o && setPaidDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark payout paid</DialogTitle>
            <DialogDescription>
              Sending {paidDialog ? fmt(paidDialog.net) : ""}. Paste the HitPay / bank reference
              from the executed transfer.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <input
              value={paidRef}
              onChange={(e) => setPaidRef(e.target.value)}
              placeholder="HitPay payout id or bank ref"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-pearl"
            />
            <Textarea
              value={paidNote}
              onChange={(e) => setPaidNote(e.target.value)}
              placeholder="Internal note (optional)"
              maxLength={500}
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setPaidDialog(null)}>
                Cancel
              </Button>
              <Button
                disabled={paidRef.trim().length < 1}
                onClick={async () => {
                  if (!paidDialog) return;
                  try {
                    await markPaidFn({
                      data: {
                        payoutId: paidDialog.id,
                        hitpayPayoutId: paidRef.trim(),
                        note: paidNote.trim() || undefined,
                      },
                    });
                    toast.success("Marked paid");
                    setPaidDialog(null);
                    qc.invalidateQueries({ queryKey: ["admin-payouts"] });
                  } catch (e: any) {
                    toast.error(e?.message ?? "Failed");
                  }
                }}
              >
                Confirm
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!failDialog} onOpenChange={(o) => !o && setFailDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark payout failed</DialogTitle>
            <DialogDescription>Give a reason the organizer will see.</DialogDescription>
          </DialogHeader>
          <Textarea
            value={failReason}
            onChange={(e) => setFailReason(e.target.value)}
            placeholder="e.g. Bank rejected — IBAN mismatch"
            maxLength={500}
          />
          <div className="flex justify-end gap-2 mt-3">
            <Button variant="ghost" onClick={() => setFailDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={failReason.trim().length < 3}
              onClick={async () => {
                if (!failDialog) return;
                try {
                  await markFailedFn({
                    data: { payoutId: failDialog.id, reason: failReason.trim() },
                  });
                  toast.success("Marked failed");
                  setFailDialog(null);
                  qc.invalidateQueries({ queryKey: ["admin-payouts"] });
                } catch (e: any) {
                  toast.error(e?.message ?? "Failed");
                }
              }}
            >
              Confirm
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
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
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${m.cls}`}
    >
      <Icon className="size-3.5" /> {m.label}
    </span>
  );
}
