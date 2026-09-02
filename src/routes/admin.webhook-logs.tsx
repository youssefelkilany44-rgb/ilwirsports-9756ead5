import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { listWebhookEvents, listPaymentAuditLogs } from "@/lib/payment-debug.functions";
import { retryHitpayWebhookEvent } from "@/lib/staff-surfaces.functions";
import { CheckCircle2, XCircle, Webhook, ScrollText, Download, RefreshCw, RotateCcw } from "lucide-react";

export const Route = createFileRoute("/admin/webhook-logs")({
  head: () => ({ meta: [{ title: "Webhook Logs — Admin" }] }),
  component: WebhookLogsPage,
});

function toCsv(rows: any[]): string {
  if (!rows.length) return "";
  const cols = Array.from(
    rows.reduce((s, r) => {
      Object.keys(r ?? {}).forEach((k) => s.add(k));
      return s;
    }, new Set<string>()),
  ) as string[];
  const esc = (v: any) => {
    if (v == null) return "";
    const s = typeof v === "object" ? JSON.stringify(v) : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n");
}

function downloadCsv(filename: string, rows: any[]) {
  const blob = new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function WebhookLogsPage() {
  const fetchEvents = useServerFn(listWebhookEvents);
  const fetchAudits = useServerFn(listPaymentAuditLogs);
  const retryWebhook = useServerFn(retryHitpayWebhookEvent);

  const [provider, setProvider] = useState<string>("all");
  const [orderId, setOrderId] = useState("");
  const [status, setStatus] = useState<string>("all");
  const [busyRetryId, setBusyRetryId] = useState<string | null>(null);

  // webhook_events and payment_audit_logs are NOT in the supabase_realtime
  // publication, so we poll every 20s instead of claiming a live socket.
  // refetchIntervalInBackground defaults to false → pauses when the tab is hidden.
  const events = useQuery({
    queryKey: ["webhook-events"],
    queryFn: () => fetchEvents({ data: { limit: 200 } }),
    refetchInterval: 20000,
  });
  const audits = useQuery({
    queryKey: ["payment-audits"],
    queryFn: () => fetchAudits({ data: { limit: 200 } }),
    refetchInterval: 20000,
  });

  const filteredEvents = useMemo(() => {
    const trimmedOrder = orderId.trim().toLowerCase();
    return (events.data ?? []).filter((e: any) => {
      if (provider !== "all" && e.provider !== provider) return false;
      if (status !== "all") {
        if (status === "valid" && e.signature_valid !== true) return false;
        if (status === "invalid" && e.signature_valid !== false) return false;
        if (status === "unknown" && e.signature_valid !== null) return false;
      }
      if (trimmedOrder && !(e.order_id ?? "").toLowerCase().includes(trimmedOrder)) return false;
      return true;
    });
  }, [events.data, provider, status, orderId]);

  const filteredAudits = useMemo(() => {
    const trimmedOrder = orderId.trim().toLowerCase();
    if (!trimmedOrder) return audits.data ?? [];
    return (audits.data ?? []).filter((a: any) =>
      (a.order_id ?? "").toLowerCase().includes(trimmedOrder),
    );
  }, [audits.data, orderId]);

  const refreshing = events.isFetching || audits.isFetching;

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-foreground">Webhook & Audit Logs</h1>
          <p className="text-sm text-foreground/60 flex items-center gap-2">
            <RefreshCw className={`h-3 w-3 text-emerald-400 ${refreshing ? "animate-spin" : ""}`} />
            Auto-refreshing every 20s
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            events.refetch();
            audits.refetch();
          }}
          className="inline-flex items-center gap-1 rounded bg-emerald-600/20 px-3 py-1 text-xs text-muted-foreground hover:bg-emerald-600/30"
        >
          <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} /> Refresh now
        </button>
      </header>

      <div className="flex flex-wrap gap-2 rounded-2xl border border-border bg-card p-3 text-xs">
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
          className="rounded bg-card px-2 py-1 text-foreground border border-border"
        >
          <option value="all">All providers</option>
          <option value="hitpay">HitPay</option>
          <option value="duitnow">DuitNow</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded bg-card px-2 py-1 text-foreground border border-border"
        >
          <option value="all">All HMAC</option>
          <option value="valid">HMAC valid</option>
          <option value="invalid">HMAC invalid</option>
          <option value="unknown">HMAC n/a</option>
        </select>
        <input
          value={orderId}
          onChange={(e) => setOrderId(e.target.value)}
          placeholder="Filter by order id (substring)"
          className="flex-1 min-w-[200px] rounded bg-card px-2 py-1 text-foreground border border-border"
        />
        <button
          onClick={() => downloadCsv(`webhook-events-${Date.now()}.csv`, filteredEvents as any[])}
          className="inline-flex items-center gap-1 rounded bg-emerald-600/20 px-3 py-1 text-muted-foreground hover:bg-emerald-600/30"
        >
          <Download className="h-3 w-3" /> Events CSV
        </button>
        <button
          onClick={() => downloadCsv(`payment-audits-${Date.now()}.csv`, filteredAudits as any[])}
          className="inline-flex items-center gap-1 rounded bg-emerald-600/20 px-3 py-1 text-muted-foreground hover:bg-emerald-600/30"
        >
          <Download className="h-3 w-3" /> Audits CSV
        </button>
      </div>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-foreground">
          <Webhook className="h-4 w-4" /> Webhook events ({filteredEvents.length})
        </h2>
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full text-xs">
            <thead className="text-left text-foreground/40">
              <tr>
                <th className="p-2">When</th>
                <th className="p-2">Provider</th>
                <th className="p-2">Event</th>
                <th className="p-2">HMAC</th>
                <th className="p-2">HTTP</th>
                <th className="p-2">Order</th>
                <th className="p-2">Payload</th>
                <th className="p-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredEvents.map((e: any) => (
                <tr key={e.id} className="border-t border-emerald-900/20 align-top">
                  <td className="p-2 font-mono text-foreground/60">
                    {new Date(e.created_at).toLocaleTimeString()}
                  </td>
                  <td className="p-2 text-foreground">{e.provider}</td>
                  <td className="p-2 text-foreground">{e.event_type ?? "—"}</td>
                  <td className="p-2">
                    {e.signature_valid === true ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    ) : e.signature_valid === false ? (
                      <XCircle className="h-4 w-4 text-rose-400" />
                    ) : (
                      <span className="text-foreground/40">—</span>
                    )}
                  </td>
                  <td className="p-2 text-foreground">{e.http_status}</td>
                  <td className="p-2 font-mono text-foreground/70">
                    {e.order_id ? e.order_id.slice(0, 8) : "—"}
                  </td>
                  <td className="p-2">
                    <details>
                      <summary className="cursor-pointer text-emerald-300">view</summary>
                      <pre className="mt-2 max-w-md overflow-x-auto rounded bg-card p-2 text-foreground/80">
                        {JSON.stringify(e.payload, null, 2)}
                      </pre>
                      {e.error ? <p className="mt-1 text-rose-300">Error: {e.error}</p> : null}
                    </details>
                  </td>
                  <td className="p-2">
                    {e.provider === "hitpay" && e.order_id && (
                      <button
                        type="button"
                        disabled={busyRetryId === e.id}
                        onClick={async () => {
                          setBusyRetryId(e.id);
                          try {
                            await retryWebhook({
                              data: {
                                eventId: e.id,
                                reason: "Staff manual retry from admin webhook logs",
                              },
                            });
                            toast.success("Webhook retry completed (idempotent)");
                            events.refetch();
                          } catch (err) {
                            toast.error((err as Error).message);
                          } finally {
                            setBusyRetryId(null);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-40"
                      >
                        <RotateCcw className="h-3 w-3" /> Retry
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-foreground/40">
                    No events match these filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-foreground">
          <ScrollText className="h-4 w-4" /> Payment status transitions ({filteredAudits.length})
        </h2>
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full text-xs">
            <thead className="text-left text-foreground/40">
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
              {filteredAudits.map((a: any) => (
                <tr key={a.id} className="border-t border-emerald-900/20">
                  <td className="p-2 font-mono text-foreground/60">
                    {new Date(a.created_at).toLocaleTimeString()}
                  </td>
                  <td className="p-2 text-foreground">{a.action}</td>
                  <td className="p-2 text-foreground/70">{a.previous_status ?? "—"}</td>
                  <td className="p-2 text-foreground">{a.new_status ?? "—"}</td>
                  <td className="p-2 font-mono text-foreground/60">
                    {a.payment_id ? a.payment_id.slice(0, 8) : "—"}
                  </td>
                  <td className="p-2 font-mono text-foreground/60">
                    {a.actor_id ? a.actor_id.slice(0, 8) : "system"}
                  </td>
                  <td className="p-2 text-foreground/70">{a.reason ?? ""}</td>
                </tr>
              ))}
              {filteredAudits.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-foreground/40">
                    No status transitions match.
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
