import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getMyOrders } from "@/lib/orders.functions";
import { CheckCircle2, Circle, ExternalLink } from "lucide-react";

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
        <Circle className="mt-0.5 h-5 w-5 shrink-0 text-emerald-100/30" />
      )}
      <div className="text-sm text-emerald-100">{children}</div>
    </li>
  );
}

function SandboxChecklist() {
  const fn = useServerFn(getMyOrders);
  const { data } = useQuery({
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

  return (
    <div className="mx-auto max-w-3xl space-y-8 p-6">
      <header>
        <h1 className="font-display text-2xl font-bold text-emerald-50">
          Sandbox Test Checklist
        </h1>
        <p className="text-sm text-emerald-100/60">
          Polls your most recent orders every 4s. Each step ticks itself when the corresponding
          DB row appears.
        </p>
      </header>

      <section className="rounded-2xl border border-emerald-900/30 bg-black/30 p-5">
        <h2 className="font-semibold text-emerald-100">Rail 1 · HitPay (card/FPX/e-wallet)</h2>
        <ol className="mt-3 space-y-0">
          <Step done={!!latestHitpay}>
            Go to{" "}
            <Link to="/checkout" className="text-emerald-300 underline">
              /checkout
            </Link>
            , fill shipping, pick <b>Card / FPX / e-wallet</b>, hit <b>Pay securely</b>.
          </Step>
          <Step done={!!hpPayment}>
            HitPay sandbox order created · payment row provider=<code>hitpay</code> · status=
            <code>{hpPayment?.status ?? "—"}</code>
          </Step>
          <Step done={hpPayment?.status === "succeeded"}>
            Complete sandbox payment → webhook flips payment to <code>succeeded</code> and order
            to <code>paid</code>.
          </Step>
          <Step done={latestHitpay?.status === "paid"}>
            Order <code>{latestHitpay?.id?.slice(0, 8) ?? "—"}</code> status =
            <code> {latestHitpay?.status ?? "—"}</code>
          </Step>
        </ol>
        <p className="mt-3 text-xs text-emerald-100/50">
          Inspect HMAC + payload at{" "}
          <Link to="/admin/webhook-logs" className="inline-flex items-center gap-1 text-emerald-300">
            /admin/webhook-logs <ExternalLink className="h-3 w-3" />
          </Link>
        </p>
      </section>

      <section className="rounded-2xl border border-emerald-900/30 bg-black/30 p-5">
        <h2 className="font-semibold text-emerald-100">Rail 2 · DuitNow (manual receipt)</h2>
        <ol className="mt-3 space-y-0">
          <Step done={!!latestDuitnow}>
            /checkout → DuitNow QR → upload PNG/JPG receipt → Submit for review.
          </Step>
          <Step done={!!dnPayment}>
            Payment row created · provider=<code>duitnow</code> · status=
            <code>{dnPayment?.status ?? "—"}</code> · reference =
            <code>{dnPayment?.provider_ref ? " " + dnPayment.provider_ref.slice(0, 24) + "…" : " —"}</code>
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

      <p className="text-xs text-emerald-100/40">
        Tip: both rails share the same <b>order.id</b> as the receipt reference — see{" "}
        <code>provider_ref</code> on each payment row.
      </p>
    </div>
  );
}
