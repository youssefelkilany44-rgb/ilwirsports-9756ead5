import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { listWebhookEvents, listPaymentAuditLogs } from "@/lib/payment-debug.functions";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { CheckCircle2, XCircle, Webhook, ScrollText, Download, Radio } from "lucide-react";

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
  const qc = useQueryClient();

  const [provider, setProvider] = useState<string>("all");
  const [orderId, setOrderId] = useState("");
  const [status, setStatus] = useState<string>("all");
  const [realtime, setRealtime] = useState(true);
  const [connected, setConnected] = useState(false);

  // Poll every 20s as a fallback for the realtime broadcast (webhook_events
  // and payment_audit_logs are no longer in the supabase_realtime publication).
  // refetchIntervalInBackground defaults to false → automatically pauses when
  // the tab is hidden.
  const events = useQuery({
    queryKey: ["webhook-events"],
    queryFn: () => fetchEvents({ data: { limit: 200 } }),
    refetchInterval: realtime ? 20000 : 5000,
  });
  const audits = useQuery({
    queryKey: ["payment-audits"],
    queryFn: () => fetchAudits({ data: { limit: 200 } }),
    refetchInterval: realtime ? 20000 : 5000,
  });

  useEffect(() => {
    if (!realtime) {
      setConnected(false);
      return;
    }
    const ch = supabase
      .channel("admin-webhook-logs")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "webhook_events" },
        () => qc.invalidateQueries({ queryKey: ["webhook-events"] }),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "payment_audit_logs" },
        () => qc.invalidateQueries({ queryKey: ["payment-audits"] }),
      );
    safeSubscribe(ch, (s) => setConnected(s === "SUBSCRIBED"));
    return () => {
      safeRemoveChannel(ch);
    };
  }, [realtime, qc]);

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

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-emerald-50">Webhook & Audit Logs</h1>
          <p className="text-sm text-emerald-100/60 flex items-center gap-2">
            {realtime ? (
              <>
                <Radio className={`h-3 w-3 ${connected ? "text-emerald-400" : "text-amber-400"}`} />
                Realtime {connected ? "connected" : "connecting…"}
              </>
            ) : (
              "Polling every 5s"
            )}
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-emerald-100/70">
          <input
            type="checkbox"
            checked={realtime}
            onChange={(e) => setRealtime(e.target.checked)}
          />
          Realtime
        </label>
      </header>

      <div className="flex flex-wrap gap-2 rounded-2xl border border-emerald-900/30 bg-black/30 p-3 text-xs">
        <select
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
          className="rounded bg-black/40 px-2 py-1 text-emerald-100 border border-emerald-900/40"
        >
          <option value="all">All providers</option>
          <option value="hitpay">HitPay</option>
          <option value="duitnow">DuitNow</option>
        </select>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded bg-black/40 px-2 py-1 text-emerald-100 border border-emerald-900/40"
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
          className="flex-1 min-w-[200px] rounded bg-black/40 px-2 py-1 text-emerald-100 border border-emerald-900/40"
        />
        <button
          onClick={() =>
            downloadCsv(`webhook-events-${Date.now()}.csv`, filteredEvents as any[])
          }
          className="inline-flex items-center gap-1 rounded bg-emerald-600/20 px-3 py-1 text-emerald-200 hover:bg-emerald-600/30"
        >
          <Download className="h-3 w-3" /> Events CSV
        </button>
        <button
          onClick={() =>
            downloadCsv(`payment-audits-${Date.now()}.csv`, filteredAudits as any[])
          }
          className="inline-flex items-center gap-1 rounded bg-emerald-600/20 px-3 py-1 text-emerald-200 hover:bg-emerald-600/30"
        >
          <Download className="h-3 w-3" /> Audits CSV
        </button>
      </div>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-emerald-100">
          <Webhook className="h-4 w-4" /> Webhook events ({filteredEvents.length})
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
              {filteredEvents.map((e: any) => (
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
              {filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-emerald-100/40">
                    No events match these filters.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-lg font-semibold text-emerald-100">
          <ScrollText className="h-4 w-4" /> Payment status transitions ({filteredAudits.length})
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
              {filteredAudits.map((a: any) => (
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
              {filteredAudits.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-emerald-100/40">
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
