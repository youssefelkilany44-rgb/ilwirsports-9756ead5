import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getMyOrders } from "@/lib/orders.functions";
import { CheckCircle2, Circle, ExternalLink, Download } from "lucide-react";

function downloadChecklistCsv(rows: Array<Record<string, any>>) {
  const cols = [
    "rail",
    "step",
    "done",
    "order_id",
    "order_status",
    "payment_status",
    "payment_provider",
    "provider_ref",
  ];
  const esc = (v: any) => {
    if (v == null) return "";
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `sandbox-checklist-${Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export const Route = createFileRoute("/admin/sandbox-checklist")({
  head: () => ({ meta: [{ title: "Sandbox Checklist — Admin" }] }),
  component: SandboxChecklist,
});

function Step({ done, children }: { done: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 py-2">
      {done ? (
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
      ) : (
        <Circle className="mt-0.5 h-5 w-5 shrink-0 text-foreground/30" />
      )}
      <div className="text-sm text-foreground">{children}</div>
    </li>
  );
}

function SandboxChecklist() {
  const fn = useServerFn(getMyOrders);
  const { data, error, refetch } = useQuery({
    queryKey: ["my-orders-checklist"],
    queryFn: () => fn() as any,
    refetchInterval: 4000,
  });

  const orders = (data ?? []) as any[];
  const latestHitpay = orders.find((o) =>
    (o.payments ?? []).some((p: any) => p.provider === "hitpay"),
  );
  const latestDuitnow = orders.find((o) =>
    (o.payments ?? []).some((p: any) => p.provider === "duitnow"),
  );

  const hpPayment = latestHitpay?.payments?.find((p: any) => p.provider === "hitpay");
  const dnPayment = latestDuitnow?.payments?.find((p: any) => p.provider === "duitnow");

  const checklistRows = [
    {
      rail: "hitpay",
      step: "checkout submitted",
      done: !!latestHitpay,
      order_id: latestHitpay?.id,
      order_status: latestHitpay?.status,
      payment_status: hpPayment?.status,
      payment_provider: hpPayment?.provider,
      provider_ref: hpPayment?.provider_ref,
    },
    {
      rail: "hitpay",
      step: "payment row created",
      done: !!hpPayment,
      order_id: latestHitpay?.id,
      order_status: latestHitpay?.status,
      payment_status: hpPayment?.status,
      payment_provider: hpPayment?.provider,
      provider_ref: hpPayment?.provider_ref,
    },
    {
      rail: "hitpay",
      step: "payment succeeded",
      done: hpPayment?.status === "succeeded",
      order_id: latestHitpay?.id,
      order_status: latestHitpay?.status,
      payment_status: hpPayment?.status,
      payment_provider: hpPayment?.provider,
      provider_ref: hpPayment?.provider_ref,
    },
    {
      rail: "hitpay",
      step: "order paid",
      done: latestHitpay?.status === "paid",
      order_id: latestHitpay?.id,
      order_status: latestHitpay?.status,
      payment_status: hpPayment?.status,
      payment_provider: hpPayment?.provider,
      provider_ref: hpPayment?.provider_ref,
    },
    {
      rail: "duitnow",
      step: "receipt uploaded",
      done: !!latestDuitnow,
      order_id: latestDuitnow?.id,
      order_status: latestDuitnow?.status,
      payment_status: dnPayment?.status,
      payment_provider: dnPayment?.provider,
      provider_ref: dnPayment?.provider_ref,
    },
    {
      rail: "duitnow",
      step: "payment row created",
      done: !!dnPayment,
      order_id: latestDuitnow?.id,
      order_status: latestDuitnow?.status,
      payment_status: dnPayment?.status,
      payment_provider: dnPayment?.provider,
      provider_ref: dnPayment?.provider_ref,
    },
    {
      rail: "duitnow",
      step: "order pending_review",
      done: latestDuitnow?.status === "pending_review",
      order_id: latestDuitnow?.id,
      order_status: latestDuitnow?.status,
      payment_status: dnPayment?.status,
      payment_provider: dnPayment?.provider,
      provider_ref: dnPayment?.provider_ref,
    },
    {
      rail: "duitnow",
      step: "order paid",
      done: latestDuitnow?.status === "paid",
      order_id: latestDuitnow?.id,
      order_status: latestDuitnow?.status,
      payment_status: dnPayment?.status,
      payment_provider: dnPayment?.provider,
      provider_ref: dnPayment?.provider_ref,
    },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-8 p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">
            Sandbox Test Checklist
          </h1>
          <p className="text-sm text-foreground/60">
            Polls your most recent orders every 4s. Each step ticks itself when the corresponding DB
            row appears.
          </p>
        </div>
        <button
          onClick={() => downloadChecklistCsv(checklistRows)}
          className="inline-flex items-center gap-1 rounded bg-emerald-600/20 px-3 py-1 text-xs text-muted-foreground hover:bg-emerald-600/30"
        >
          <Download className="h-3 w-3" /> Export CSV
        </button>
      </header>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200"
        >
          <span>Couldn't read your recent orders, so every step below is stale.</span>
          <button
            type="button"
            onClick={() => void refetch()}
            className="min-h-11 rounded-lg border border-rose-300/30 px-4 font-semibold text-foreground hover:bg-rose-300/10"
          >
            Retry
          </button>
        </div>
      )}

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-semibold text-foreground">Rail 1 · HitPay (card/FPX/e-wallet)</h2>
        <ol className="mt-3 space-y-0">
          <Step done={!!latestHitpay}>
            Go to{" "}
            <Link to="/checkout" search={{ order_id: undefined }} className="text-emerald-300 underline">
              /checkout
            </Link>
            , fill shipping, pick <b>Card / FPX / e-wallet</b>, hit <b>Pay securely</b>.
          </Step>
          <Step done={!!hpPayment}>
            HitPay sandbox order created · payment row provider=<code>hitpay</code> · status=
            <code>{hpPayment?.status ?? "—"}</code>
          </Step>
          <Step done={hpPayment?.status === "succeeded"}>
            Complete sandbox payment → webhook flips payment to <code>succeeded</code> and order to{" "}
            <code>paid</code>.
          </Step>
          <Step done={latestHitpay?.status === "paid"}>
            Order <code>{latestHitpay?.id?.slice(0, 8) ?? "—"}</code> status =
            <code> {latestHitpay?.status ?? "—"}</code>
          </Step>
        </ol>
        <p className="mt-3 text-xs text-foreground/50">
          Inspect HMAC + payload at{" "}
          <Link
            to="/admin/webhook-logs"
            className="inline-flex items-center gap-1 text-emerald-300"
          >
            /admin/webhook-logs <ExternalLink className="h-3 w-3" />
          </Link>
        </p>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="font-semibold text-foreground">Rail 2 · DuitNow (manual receipt)</h2>
        <ol className="mt-3 space-y-0">
          <Step done={!!latestDuitnow}>
            /checkout → DuitNow QR → upload PNG/JPG receipt → Submit for review.
          </Step>
          <Step done={!!dnPayment}>
            Payment row created · provider=<code>duitnow</code> · status=
            <code>{dnPayment?.status ?? "—"}</code> · reference =
            <code>
              {dnPayment?.provider_ref ? " " + dnPayment.provider_ref.slice(0, 24) + "…" : " —"}
            </code>
          </Step>
          <Step done={latestDuitnow?.status === "pending_review"}>
            Order moves to <code>pending_review</code> automatically.
          </Step>
          <Step done={latestDuitnow?.status === "paid"}>
            Admin approves in{" "}
            <Link to="/admin/payments" className="text-emerald-300 underline">
              /admin/payments
            </Link>{" "}
            → order flips to <code>paid</code>.
          </Step>
        </ol>
      </section>

      <p className="text-xs text-foreground/40">
        Tip: both rails share the same <b>order.id</b> as the receipt reference — see{" "}
        <code>provider_ref</code> on each payment row.
      </p>
    </div>
  );
}
