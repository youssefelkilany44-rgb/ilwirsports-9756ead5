import { createFileRoute } from "@tanstack/react-router";
import { TabGuide } from "@/components/admin/TabGuide";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  listPendingManualPayments,
  approveManualPayment,
  rejectManualPayment,
} from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Check, X, ExternalLink } from "lucide-react";
import { requireAdminSession } from "@/lib/admin-guard";
import { HitpaySettingsPanel } from "@/components/admin/HitpaySettingsPanel";

export const Route = createFileRoute("/admin/payments")({
  head: () => ({ meta: [{ title: "Admin · Payments — ILWIR" }] }),
  beforeLoad: async ({ location }) => {
    await requireAdminSession("admin.payments.beforeLoad", location.pathname);
  },
  component: AdminPaymentsPage,
});

function fmt(cents: number, c = "MYR") {
  return new Intl.NumberFormat("en-MY", { style: "currency", currency: c }).format(cents / 100);
}

function AdminPaymentsPage() {
  const list = useServerFn(listPendingManualPayments);
  const approve = useServerFn(approveManualPayment);
  const reject = useServerFn(rejectManualPayment);
  const qc = useQueryClient();
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-payments"],
    queryFn: () => list(),
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-payments"] });
  const approveMut = useMutation({
    mutationFn: (payment_id: string) => approve({ data: { payment_id } }),
    onSuccess: () => {
      toast.success("Approved");
      refresh();
    },
    onError: (e: any) => toast.error(e.message),
  });
  const rejectMut = useMutation({
    mutationFn: (v: { payment_id: string; reason?: string }) => reject({ data: v }),
    onSuccess: () => {
      toast.success("Rejected");
      refresh();
    },
    onError: (e: any) => toast.error(e.message),
  });

  // C2-05: the HitPay settings panel is independent of the receipts list, so it renders in every state.
  if (isLoading)
    return (
      <div className="mx-auto max-w-3xl space-y-8 p-5 pb-24">
        <TabGuide tab="payments" />
        <HitpaySettingsPanel />
        <div className="p-8 text-mist">Loading…</div>
      </div>
    );
  if (error)
    return (
      <div className="mx-auto max-w-3xl space-y-8 p-5 pb-24">
        <TabGuide tab="payments" />
        <HitpaySettingsPanel />
        <div role="alert" className="p-8 text-rose-400">
          Pending receipts could not be loaded. Try again in a minute.
        </div>
      </div>
    );

  const items = Array.isArray(data) ? (data as any[]) : [];
  return (
    <div className="mx-auto max-w-3xl space-y-8 p-5 pb-24">
      <TabGuide tab="payments" />
      <HitpaySettingsPanel />
      <h1 className="font-display text-3xl font-bold text-pearl">Pending receipts</h1>
      <p className="mt-1 text-sm text-mist">{items.length} awaiting review</p>

      {items.length === 0 ? (
        <p className="mt-10 text-center text-mist">All clear.</p>
      ) : (
        <div className="mt-5 space-y-4">
          {items.map((p) => {
            const o = p.orders;
            return (
              <div key={p.id} className="rounded-2xl border border-border bg-card p-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="font-mono text-xs text-mist">Order {o?.id?.slice(0, 8)}</p>
                    <p className="mt-1 font-semibold text-pearl">{o?.shipping_name}</p>
                    <p className="text-xs text-mist">{o?.shipping_phone}</p>
                    <p className="text-xs text-mist">
                      {o?.shipping_address}, {o?.shipping_postcode} {o?.shipping_city},{" "}
                      {o?.shipping_country}
                    </p>
                    <p className="mt-2 text-lg font-bold text-pearl">
                      {fmt(p.amount_cents, p.currency)}
                    </p>
                    {p.receipt_confidence && (
                      <p
                        className={`mt-1 inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ring-1 ${
                          p.receipt_confidence === "high_confidence"
                            ? "bg-emerald-500/15 text-emerald-200 ring-emerald-400/40"
                            : p.receipt_confidence === "mismatch"
                              ? "bg-rose-500/15 text-rose-200 ring-rose-400/40"
                              : "bg-amber-500/15 text-amber-200 ring-amber-400/40"
                        }`}
                      >
                        OCR {String(p.receipt_confidence).replace(/_/g, " ")}
                      </p>
                    )}
                    {p.receipt_ocr?.amount_cents != null && (
                      <p className="mt-1 text-[11px] text-mist">
                        Receipt reads {fmt(Number(p.receipt_ocr.amount_cents), p.currency)}
                        {p.receipt_ocr?.txn_id ? ` · ref ${p.receipt_ocr.txn_id}` : ""}
                      </p>
                    )}
                    <ul className="mt-2 space-y-0.5 text-xs text-mist">
                      {(o?.order_items ?? []).map((it: any) => (
                        <li key={it.id}>
                          {it.quantity} × {it.product_title}
                          {it.variant_label ? ` · ${it.variant_label}` : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                  {p.receipt_url && (
                    <a
                      href={p.receipt_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block w-32 shrink-0"
                    >
                      <div className="overflow-hidden rounded-xl border border-border bg-onyx/40">
                        <img
                          src={p.receipt_url}
                          alt="receipt"
                          className="h-32 w-full object-cover"
                        />
                      </div>
                      <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-emerald-400">
                        Open <ExternalLink className="h-3 w-3" />
                      </span>
                    </a>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => {
                      // Real-money approval on one tap is a misclick away from
                      // marking an unverified receipt paid. Confirm with the
                      // amount on screen.
                      if (
                        !window.confirm(
                          `Approve this payment${(p as any)?.amount_cents ? ` (${((p as any).amount_cents / 100).toFixed(2)} ${(p as any)?.currency ?? "MYR"})` : ""} and mark the order PAID?`,
                        )
                      ) {
                        return;
                      }
                      approveMut.mutate(p.id);
                    }}
                    disabled={approveMut.isPending}
                  >
                    <Check className="mr-1 h-4 w-4" /> Approve
                  </Button>
                  <Input
                    placeholder="Reason (optional)"
                    value={reasons[p.id] ?? ""}
                    onChange={(e) => setReasons({ ...reasons, [p.id]: e.target.value })}
                    className="h-9 max-w-xs"
                  />
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() =>
                      rejectMut.mutate({ payment_id: p.id, reason: reasons[p.id] || undefined })
                    }
                    disabled={rejectMut.isPending}
                  >
                    <X className="mr-1 h-4 w-4" /> Reject
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
