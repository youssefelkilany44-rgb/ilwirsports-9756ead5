import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { listWebhookEvents, listPaymentAuditLogs } from "@/lib/payment-debug.functions";
import { CheckCircle2, XCircle, Webhook, ScrollText } from "lucide-react";

export const Route = createFileRoute("/admin/webhook-logs")({
  head: () => ({ meta: [{ title: "Webhook Logs — Admin" }] }),
  component: WebhookLogsPage,
});

function WebhookLogsPage() {
  const fetchEvents = useServerFn(listWebhookEvents);
  const fetchAudits = useServerFn(listPaymentAuditLogs);

  const events = useQuery({
    queryKey: ["webhook-events"],
    queryFn: () => fetchEvents({ data: { limit: 100 } }),
    refetchInterval: 5000,
  });
  const audits = useQuery({
    queryKey: ["payment-audits"],
    queryFn: () => fetchAudits({ data: { limit: 100 } }),
    refetchInterval: 5000,
  });

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-6">
      <header>
        <h1 className="font-display text-2xl font-bold text-emerald-50">Webhook & Audit Logs</h1>
        <p className="text-sm text-emerald-100/60">
          Live (refreshes every 5s). HitPay HMAC verification, payload, and order/payment state transitions.
        </p>
      </header>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-emerald-100">
          <Webhook className="h-4 w-4" /> Webhook events
        </h2>
        <div className="overflow-x-auto rounded-2xl border border-emerald-900/30 bg-black/30">
          <table className="w-full text-xs">
            <thead className="text-left text-emerald-100/40">
              <tr>
                <th className="p-2">When</th>
                <th className="p-2">Provider</th>
                <th className="p-2">Event</th>
                <th className="p-2">HMAC</th>
                <th className="p-2">HTTP</th>
                <th className="p-2">Order</th>
                <th className="p-2">Payload</th>
              </tr>
            </thead>
            <tbody>
              {(events.data ?? []).map((e: any) => (
                <tr key={e.id} className="border-t border-emerald-900/20 align-top">
                  <td className="p-2 font-mono text-emerald-100/60">
                    {new Date(e.created_at).toLocaleTimeString()}
                  </td>
                  <td className="p-2 text-emerald-100">{e.provider}</td>
                  <td className="p-2 text-emerald-100">{e.event_type ?? "—"}</td>
                  <td className="p-2">
                    {e.signature_valid === true ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    ) : e.signature_valid === false ? (
                      <XCircle className="h-4 w-4 text-rose-400" />
                    ) : (
                      <span className="text-emerald-100/40">—</span>
                    )}
                  </td>
                  <td className="p-2 text-emerald-100">{e.http_status}</td>
                  <td className="p-2 font-mono text-emerald-100/70">
                    {e.order_id ? e.order_id.slice(0, 8) : "—"}
                  </td>
                  <td className="p-2">
                    <details>
                      <summary className="cursor-pointer text-emerald-300">view</summary>
                      <pre className="mt-2 max-w-md overflow-x-auto rounded bg-black/60 p-2 text-emerald-100/80">
                        {JSON.stringify(e.payload, null, 2)}
                      </pre>
                      {e.error ? (
                        <p className="mt-1 text-rose-300">Error: {e.error}</p>
                      ) : null}
                    </details>
                  </td>
                </tr>
              ))}
              {(events.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-emerald-100/40">
                    No webhook events yet — trigger a sandbox HitPay purchase.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-emerald-100">
          <ScrollText className="h-4 w-4" /> Payment status transitions
        </h2>
        <div className="overflow-x-auto rounded-2xl border border-emerald-900/30 bg-black/30">
          <table className="w-full text-xs">
            <thead className="text-left text-emerald-100/40">
              <tr>
                <th className="p-2">When</th>
                <th className="p-2">Action</th>
                <th className="p-2">Previous</th>
                <th className="p-2">New</th>
                <th className="p-2">Payment</th>
                <th className="p-2">Actor</th>
                <th className="p-2">Reason</th>
              </tr>
            </thead>
            <tbody>
              {(audits.data ?? []).map((a: any) => (
                <tr key={a.id} className="border-t border-emerald-900/20">
                  <td className="p-2 font-mono text-emerald-100/60">
                    {new Date(a.created_at).toLocaleTimeString()}
                  </td>
                  <td className="p-2 text-emerald-100">{a.action}</td>
                  <td className="p-2 text-emerald-100/70">{a.previous_status ?? "—"}</td>
                  <td className="p-2 text-emerald-100">{a.new_status ?? "—"}</td>
                  <td className="p-2 font-mono text-emerald-100/60">
                    {a.payment_id ? a.payment_id.slice(0, 8) : "—"}
                  </td>
                  <td className="p-2 font-mono text-emerald-100/60">
                    {a.actor_id ? a.actor_id.slice(0, 8) : "system"}
                  </td>
                  <td className="p-2 text-emerald-100/70">{a.reason ?? ""}</td>
                </tr>
              ))}
              {(audits.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-emerald-100/40">
                    No status transitions logged yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
