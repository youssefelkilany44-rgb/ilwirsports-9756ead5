import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Beaker, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { simulateOrderStatus } from "@/lib/hitpay-simulator.functions";

export const Route = createFileRoute(
  "/_authenticated/admin/notifications/hitpay-simulator",
)({
  head: () => ({
    meta: [
      { title: "HitPay Webhook Simulator · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: HitpaySimulatorPage,
});

function HitpaySimulatorPage() {
  const simulate = useServerFn(simulateOrderStatus);
  const [orderId, setOrderId] = useState("");
  const [status, setStatus] = useState<"paid" | "shipped">("paid");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<any[]>([]);

  const run = async () => {
    if (!orderId) return toast.error("Enter an order ID");
    setBusy(true);
    try {
      const r = await simulate({ data: { orderId, status } });
      setResults((prev) => [
        { at: new Date().toISOString(), status, ...r },
        ...prev,
      ].slice(0, 20));
      toast.success(
        `Simulated ${status}: history=${r.notify.history}, pushed=${r.notify.pushed}, emailed=${r.notify.emailed}, skipped=${r.notify.skipped}`,
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#02080a] text-emerald-50">
      <div className="mx-auto max-w-3xl px-5 pb-24 pt-6 sm:pt-10">
        <Link
          to="/admin/notifications/monitoring"
          className="mb-6 inline-flex items-center gap-2 text-sm text-emerald-200/70 hover:text-emerald-100"
        >
          <ArrowLeft className="h-4 w-4" /> Back to monitoring
        </Link>

        <header className="mb-6">
          <div className="flex items-center gap-2">
            <Beaker className="h-5 w-5 text-emerald-300" />
            <h1 className="font-display text-2xl font-black tracking-tight">
              HitPay Webhook Simulator
            </h1>
          </div>
          <p className="mt-2 text-sm text-emerald-100/60">
            Replays an <code className="rounded bg-black/30 px-1">order_paid</code> or
            <code className="ml-1 rounded bg-black/30 px-1">order_shipped</code> event
            against any order to verify dedupe and notification fallback. Re-run with
            the same order &amp; status to confirm dedupe (history rows should NOT grow).
          </p>
        </header>

        <section className="rounded-2xl border border-emerald-500/15 bg-[#04140a] p-5">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_auto]">
            <input
              value={orderId}
              onChange={(e) => setOrderId(e.target.value.trim())}
              placeholder="Order UUID"
              className="rounded-md border border-emerald-500/20 bg-black/30 px-3 py-2 text-sm text-emerald-50 placeholder:text-emerald-200/30"
            />
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as any)}
              className="rounded-md border border-emerald-500/20 bg-black/30 px-3 py-2 text-sm text-emerald-50"
            >
              <option value="paid">order_paid</option>
              <option value="shipped">order_shipped</option>
            </select>
            <button
              onClick={run}
              disabled={busy}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-emerald-500 px-4 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Fire"}
            </button>
          </div>
        </section>

        <section className="mt-6">
          <h2 className="mb-2 text-sm font-semibold text-emerald-50">Recent runs</h2>
          {results.length === 0 && (
            <p className="text-xs text-emerald-200/40">No runs yet.</p>
          )}
          <ul className="space-y-2">
            {results.map((r, idx) => (
              <li
                key={idx}
                className="rounded-lg border border-emerald-500/10 bg-[#03110a] p-3 text-xs"
              >
                <div className="flex items-center justify-between">
                  <code className="text-emerald-200/60">
                    {new Date(r.at).toLocaleTimeString()} · {r.status} · order{" "}
                    {String(r.order.id).slice(0, 8)}…
                  </code>
                  <span className="text-emerald-200/60">
                    history={r.notify.history} · pushed={r.notify.pushed} · emailed=
                    {r.notify.emailed} · skipped={r.notify.skipped}
                  </span>
                </div>
                <details className="mt-2">
                  <summary className="cursor-pointer text-emerald-200/50">Steps</summary>
                  <pre className="mt-1 overflow-x-auto rounded bg-black/40 p-2 text-[10px] text-emerald-100/70">
                    {JSON.stringify(r.notify.steps, null, 2)}
                  </pre>
                </details>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
