import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Activity, AlertTriangle, ChevronLeft, Download, ArrowUpDown, Loader2 } from "lucide-react";
import {
  listMonitoring,
  listRecentFailures,
  cancelCampaign,
  logMonitoringExport,
} from "@/lib/campaigns.functions";
import { sendTestNotificationToSelf } from "@/lib/admin-notif-test.functions";
import {
  listNotificationEvents,
  listEventNotifications,
} from "@/lib/notification-events.functions";
import { getFcmStatus } from "@/lib/fcm.functions";
import { toast } from "sonner";
import { pushMetricsCsv, pushReceiptRate, type PushCampaignMetric } from "@/lib/push-metrics";

export const Route = createFileRoute("/admin/notifications/monitoring")({
  head: () => ({ meta: [{ title: "Delivery Monitoring · ILWIR Admin" }] }),
  component: MonitoringPage,
});

type Row = PushCampaignMetric;

type SortKey =
  | "created_at"
  | "title"
  | "status"
  | "sent_count"
  | "delivered_count"
  | "opened_count"
  | "clicked_count"
  | "failed_count"
  | "displayed_count"
  | "uncertain_count"
  | "ctr";

const CATEGORY_FILTERS: { value: string; label: string }[] = [
  { value: "clubs", label: "Club" },
  { value: "tournaments", label: "Tournament" },
  { value: "messages", label: "Chat" },
  { value: "store", label: "Store" },
  { value: "sessions", label: "Sessions" },
  { value: "general", label: "General" },
  { value: "deen", label: "Deen" },
  { value: "mentions", label: "Mentions" },
];

function pct(n: number | null, d: number | null) {
  const rate = pushReceiptRate(n, d);
  return rate === null ? "—" : Math.round(rate * 100) + "%";
}
function ctrValue(r: Row): number {
  return pushReceiptRate(r.clicked_count, r.received_count) ?? -1;
}
function downloadCSV(filename: string, rows: Row[]) {
  const blob = new Blob([pushMetricsCsv(rows)], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

type FcmStatus = {
  apiKey: boolean;
  authDomain: boolean;
  projectId: boolean;
  messagingSenderId: boolean;
  appId: boolean;
  vapidKey: boolean;
  serviceAccount: boolean;
  serviceAccountError: string | null;
  serviceAccountErrorCode: string | null;
};

const SA_ERROR_HINTS: Record<string, string> = {
  missing_env:
    "Add FIREBASE_SERVICE_ACCOUNT_JSON as a server secret. Paste the full Firebase service-account JSON file contents (including the outer braces) — do not base64-encode it.",
  invalid_json:
    "FIREBASE_SERVICE_ACCOUNT_JSON exists but isn't valid JSON. Re-paste the file contents without escaping; ensure no surrounding quotes were added by the secrets UI.",
  missing_client_email:
    "Service-account JSON is missing 'client_email'. Re-download the service-account key from Firebase Console → Project settings → Service accounts → Generate new private key.",
  missing_private_key:
    "Service-account JSON is missing 'private_key'. Re-download the key file from Firebase Console; do not edit it by hand.",
  missing_project_id:
    "Service-account JSON is missing 'project_id'. Ensure the JSON you pasted is a service-account file, not an OAuth client config.",
  invalid_private_key_pem:
    "The 'private_key' field is not a valid PEM block. If you copy-pasted it through a UI that escaped newlines, the runtime auto-unescapes '\\n' — but the original key must still start with '-----BEGIN PRIVATE KEY-----' and end with '-----END PRIVATE KEY-----'.",
};

function FcmServiceAccountPanel({ status }: { status: FcmStatus | undefined }) {
  if (!status) return null;
  const healthy = status.serviceAccount;
  const code = status.serviceAccountErrorCode ?? "";
  const hint =
    code && SA_ERROR_HINTS[code]
      ? SA_ERROR_HINTS[code]
      : "Inspect server logs for [fcm.server] entries and verify all FIREBASE_* secrets are present.";

  return (
    <section
      className={`rounded-2xl border p-4 text-xs ${
        healthy
          ? "border-emerald-500/15 bg-background text-foreground/80"
          : "border-rose-500/30 bg-rose-950/30 text-rose-100/90"
      }`}
      aria-live="polite"
    >
      <div className="mb-2 flex items-center justify-between">
        <div className="font-semibold">
          FCM service account —{" "}
          <span className={healthy ? "text-emerald-300" : "text-rose-300"}>
            {healthy ? "OK" : "BLOCKED"}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-x-3 gap-y-1 text-[10px] sm:grid-cols-7">
          {(
            [
              ["apiKey", status.apiKey],
              ["authDomain", status.authDomain],
              ["projectId", status.projectId],
              ["senderId", status.messagingSenderId],
              ["appId", status.appId],
              ["vapidKey", status.vapidKey],
              ["serviceAccount", status.serviceAccount],
            ] as const
          ).map(([k, v]) => (
            <span key={k} className="inline-flex items-center gap-1">
              <span className={v ? "text-emerald-300" : "text-rose-300"}>{v ? "●" : "○"}</span>
              <span className="opacity-70">{k}</span>
            </span>
          ))}
        </div>
      </div>
      {!healthy && (
        <div className="space-y-2">
          <div className="rounded-lg border border-rose-500/30 bg-rose-950/40 p-2">
            <div className="mb-1 flex items-center gap-2">
              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-rose-200">
                {code || "unknown_error"}
              </span>
              <button
                type="button"
                onClick={async () => {
                  const blob = `${code}: ${status.serviceAccountError}\n\nHint: ${hint}`;
                  try {
                    await navigator.clipboard.writeText(blob);
                    toast.success("Copied troubleshooting details");
                  } catch {
                    toast.error("Clipboard unavailable");
                  }
                }}
                className="rounded border border-rose-400/30 px-2 py-0.5 text-[10px] text-rose-100 hover:bg-rose-500/20"
              >
                Copy for ops
              </button>
            </div>
            <div className="font-mono text-[11px] leading-snug text-rose-100/90">
              {status.serviceAccountError}
            </div>
          </div>
          <div className="text-[11px] text-rose-100/80">
            <span className="font-semibold">Fix:</span> {hint}
          </div>
        </div>
      )}
    </section>
  );
}

function MonitoringPage() {
  const monFn = useServerFn(listMonitoring);
  const failsFn = useServerFn(listRecentFailures);
  const cancelFn = useServerFn(cancelCampaign);
  const logExportFn = useServerFn(logMonitoringExport);
  const sendTestFn = useServerFn(sendTestNotificationToSelf);
  const fcmStatusFn = useServerFn(getFcmStatus);
  const { data: fcmStatus } = useQuery({
    queryKey: ["fcm-config-status"],
    queryFn: () => fcmStatusFn(),
    refetchInterval: 60_000,
  });
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    error: string | null;
    config: Record<string, boolean> | null;
    result: {
      attempted: number;
      history: number;
      tokens: number;
      pushed: number;
      skipped: number;
      failed: number;
      steps: { step: string; ok: boolean; detail?: string }[];
    } | null;
  } | null>(null);
  const [sendingTest, setSendingTest] = useState(false);

  const monQ = useQuery({
    queryKey: ["mon-list"],
    queryFn: () => monFn({ data: { limit: 200 } }),
    refetchInterval: 15_000,
  });
  const failuresQ = useQuery({
    queryKey: ["mon-failures"],
    queryFn: () => failsFn({ data: { limit: 30 } }),
    refetchInterval: 30_000,
  });

  const allRows = useMemo(() => monQ.data?.campaigns ?? [], [monQ.data?.campaigns]);
  const trend = monQ.data?.trend24h ?? [];
  const maxBucket = Math.max(1, ...trend);

  // Filters
  const [activeCats, setActiveCats] = useState<Set<string>>(new Set());
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [hideTests, setHideTests] = useState(true);
  // Sort
  const [sortKey, setSortKey] = useState<SortKey>("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  function toggleCat(c: string) {
    setActiveCats((prev) => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });
  }

  function clickSort(k: SortKey) {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(k);
      setSortDir(k === "title" ? "asc" : "desc");
    }
  }

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = allRows.filter((r) => {
      if (hideTests && r.is_test) return false;
      if (activeCats.size > 0 && !activeCats.has(r.category ?? "general")) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (q && !r.title.toLowerCase().includes(q)) return false;
      return true;
    });
    const dir = sortDir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let av: number | string;
      let bv: number | string;
      if (sortKey === "ctr") {
        av = ctrValue(a);
        bv = ctrValue(b);
      } else if (sortKey === "title" || sortKey === "status") {
        av = (a[sortKey] ?? "").toString().toLowerCase();
        bv = (b[sortKey] ?? "").toString().toLowerCase();
      } else if (sortKey === "created_at") {
        av = new Date(a.created_at).getTime();
        bv = new Date(b.created_at).getTime();
      } else {
        av = a[sortKey] ?? 0;
        bv = b[sortKey] ?? 0;
      }
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });
  }, [allRows, activeCats, statusFilter, search, hideTests, sortKey, sortDir]);

  // Aggregates for the current filtered selection.
  const totals = useMemo(
    () =>
      rows
        .filter((r) => r.proof_state === "verified_receipts")
        .reduce(
          (acc, r) => ({
            sent: acc.sent + (r.sent_count ?? 0),
            delivered: acc.delivered + (r.delivered_count ?? 0),
            opened: acc.opened + (r.opened_count ?? 0),
            clicked: acc.clicked + (r.clicked_count ?? 0),
            failed: acc.failed + (r.failed_count ?? 0),
            displayed: acc.displayed + (r.displayed_count ?? 0),
            uncertain: acc.uncertain + (r.uncertain_count ?? 0),
          }),
          { sent: 0, delivered: 0, displayed: 0, opened: 0, clicked: 0, failed: 0, uncertain: 0 },
        ),
    [rows],
  );

  function SortHeader({ k, label }: { k: SortKey; label: string }) {
    const active = sortKey === k;
    return (
      <button
        type="button"
        onClick={() => clickSort(k)}
        className={`inline-flex items-center gap-1 ${active ? "text-foreground" : ""}`}
      >
        {label}
        <ArrowUpDown className={`h-3 w-3 ${active ? "opacity-100" : "opacity-30"}`} />
      </button>
    );
  }

  if (monQ.isLoading) {
    return (
      <div className="grid min-h-[50dvh] place-items-center text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading delivery monitoring…
        </span>
      </div>
    );
  }

  if (monQ.isError) {
    return (
      <div role="alert" className="mx-auto max-w-xl space-y-3 p-8 text-center">
        <p className="text-sm text-rose-200">
          Delivery monitoring could not be loaded. No campaign data was changed.
        </p>
        <button
          type="button"
          onClick={() => void monQ.refetch()}
          className="min-h-11 rounded-lg border border-rose-400/40 px-4 text-xs"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-6 pb-24">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to={"/admin/notifications" as never}
            className="text-muted-foreground hover:text-muted-foreground"
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="font-display text-2xl font-black text-foreground">
              Delivery Monitoring
            </h1>
            <p className="text-sm text-foreground/60">
              {rows.length} of {monQ.data?.total_campaigns ?? allRows.length} campaigns shown ·
              verified receipt totals
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            data-testid="monitoring-export-csv"
            onClick={() => {
              const filename = `ilwir-monitoring-${new Date().toISOString().slice(0, 10)}.csv`;
              downloadCSV(filename, rows);
              logExportFn({
                data: {
                  rowCount: rows.length,
                  filename,
                  filters: {
                    categories: Array.from(activeCats),
                    status: statusFilter,
                    search: search || undefined,
                    sortKey,
                    sortDir,
                    hideTests,
                  },
                },
              }).catch((e) => console.warn("[monitoring] audit log failed", e));
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 px-3 py-1.5 text-xs text-muted-foreground hover:bg-emerald-500/10"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </button>
          <button
            type="button"
            disabled={sendingTest}
            onClick={async () => {
              setSendingTest(true);
              setTestResult(null);
              try {
                const r = await sendTestFn({ data: {} });
                setTestResult(r as never);
                if (r.ok) toast.success("Test dispatched — check your devices");
                else toast.error(`Test failed: ${r.error ?? "see steps below"}`);
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setSendingTest(false);
              }
            }}
            className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-emerald-500/20 disabled:opacity-50"
          >
            {sendingTest ? "Sending…" : "Send me a test through the full pipeline"}
          </button>
          <Link
            to={"/admin/notifications/campaigns" as never}
            className="rounded-lg border border-emerald-500/30 px-3 py-1.5 text-xs text-muted-foreground hover:bg-emerald-500/10"
          >
            New campaign
          </Link>
        </div>
      </header>

      <FcmServiceAccountPanel status={fcmStatus} />

      {testResult && (
        <section className="rounded-2xl border border-emerald-500/15 bg-card p-4 text-xs text-foreground/80">
          <div className="mb-2 font-semibold text-foreground">
            Pipeline test —{" "}
            <span className={testResult.ok ? "text-emerald-300" : "text-rose-300"}>
              {testResult.ok ? "OK" : "FAILED"}
            </span>
          </div>
          {testResult.config && (
            <div className="mb-3 grid grid-cols-2 gap-1 sm:grid-cols-4">
              {Object.entries(testResult.config).map(([k, v]) => (
                <div key={k} className="flex items-center gap-1.5">
                  <span className={v ? "text-emerald-300" : "text-rose-300"}>{v ? "●" : "○"}</span>
                  <span className="text-muted-foreground">{k}</span>
                </div>
              ))}
            </div>
          )}
          {testResult.result && (
            <>
              <div className="mb-2 text-muted-foreground">
                attempted {testResult.result.attempted} · history {testResult.result.history} ·
                tokens {testResult.result.tokens} · pushed {testResult.result.pushed} · skipped{" "}
                {testResult.result.skipped} · failed {testResult.result.failed}
              </div>
              <ol className="space-y-1 font-mono">
                {testResult.result.steps.map((s, i) => (
                  <li key={i} className={s.ok ? "text-muted-foreground/80" : "text-rose-300"}>
                    {s.ok ? "✓" : "✗"} {s.step} {s.detail ? `— ${s.detail}` : ""}
                  </li>
                ))}
              </ol>
            </>
          )}
        </section>
      )}

      {/* Filters */}
      <section className="space-y-3 rounded-2xl border border-emerald-500/15 bg-card p-4">
        <div className="flex flex-wrap gap-2">
          {CATEGORY_FILTERS.map((c) => {
            const active = activeCats.has(c.value);
            return (
              <button
                key={c.value}
                type="button"
                onClick={() => toggleCat(c.value)}
                className={`rounded-full border px-3 py-1 text-xs transition ${
                  active
                    ? "border-emerald-400 bg-emerald-500/20 text-foreground"
                    : "border-emerald-500/20 text-muted-foreground hover:bg-emerald-500/10"
                }`}
              >
                {c.label}
              </button>
            );
          })}
          {activeCats.size > 0 && (
            <button
              type="button"
              onClick={() => setActiveCats(new Set())}
              className="text-xs text-emerald-300/70 hover:text-muted-foreground"
            >
              Clear
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title…"
            className="rounded-md border border-emerald-500/20 bg-background px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-emerald-500/20 bg-background px-2 py-1.5 text-xs text-foreground"
          >
            <option value="all">All statuses</option>
            {["draft", "queued", "scheduled", "sending", "sent", "failed", "cancelled"].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={hideTests}
              onChange={(e) => setHideTests(e.target.checked)}
            />
            Hide test sends
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
          <Stat label="Provider accepted · devices" v={totals.sent} />
          <Stat label="Received · people" v={totals.delivered} />
          <Stat label="Displayed · people" v={totals.displayed} />
          <Stat label="Opened · people" v={totals.opened} />
          <Stat label="Clicked" v={totals.clicked} />
          <Stat label="Failed · devices" v={totals.failed} tone="rose" />
          <Stat label="Uncertain · devices" v={totals.uncertain} tone="rose" />
        </div>
      </section>

      <p className="text-xs text-muted-foreground">
        Totals cover verified campaigns in this selection. Older records show unknown; inbox reads
        do not count as push opens. Provider acceptance counts devices, while received, displayed,
        opened and clicked count distinct people per campaign.
      </p>
      <section className="rounded-2xl border border-emerald-500/15 bg-card p-6">
        <div className="flex items-center gap-2 text-sm text-foreground/80">
          <Activity className="h-4 w-4 text-emerald-300" /> Verified recipients received · all
          campaigns (last 24h)
        </div>
        <div className="mt-4 flex h-32 items-end gap-1">
          {trend.map((v, i) => (
            <div
              key={i}
              className="flex-1 rounded-t bg-gradient-to-t from-emerald-700/40 to-emerald-400/80"
              style={{ height: `${(v / maxBucket) * 100}%`, minHeight: 2 }}
              title={`${v} recipients received`}
            />
          ))}
        </div>
      </section>

      <section className="overflow-x-auto rounded-2xl border border-emerald-500/15">
        <table className="w-full text-left text-sm">
          <thead className="bg-emerald-500/5 text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-3 py-2">
                <SortHeader k="title" label="Campaign" />
              </th>
              <th className="px-3 py-2">
                <SortHeader k="status" label="Status" />
              </th>
              <th className="px-3 py-2">
                <SortHeader k="sent_count" label="Provider accepted" />
              </th>
              <th className="px-3 py-2">
                <SortHeader k="delivered_count" label="Received" />
              </th>
              <th className="px-3 py-2">
                <SortHeader k="displayed_count" label="Displayed" />
              </th>
              <th className="px-3 py-2">
                <SortHeader k="uncertain_count" label="Uncertain" />
              </th>
              <th className="px-3 py-2">
                <SortHeader k="opened_count" label="Opened" />
              </th>
              <th className="px-3 py-2">
                <SortHeader k="clicked_count" label="Clicked" />
              </th>
              <th className="px-3 py-2">
                <SortHeader k="failed_count" label="Failed" />
              </th>
              <th className="px-3 py-2">
                <SortHeader k="ctr" label="CTR" />
              </th>
              <th className="px-3 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-500/10 text-foreground/80">
            {rows.map((c) => (
              <tr key={c.id} className={c.is_test ? "opacity-60" : ""}>
                <td className="px-3 py-2">
                  <Link
                    to={"/admin/notifications/campaigns/$campaignId" as never}
                    params={{ campaignId: c.id } as never}
                    className="font-medium text-foreground hover:text-emerald-300 underline-offset-2 hover:underline"
                  >
                    {c.title}
                  </Link>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    {c.category ?? "general"} · {new Date(c.created_at).toLocaleString()}
                  </div>
                </td>
                <td className="px-3 py-2 text-muted-foreground">
                  {c.status}
                  {c.proof_state === "legacy_ambiguous" && (
                    <span className="block text-[10px]">Legacy · unknown proof</span>
                  )}
                </td>
                <td className="px-3 py-2">{c.sent_count ?? "—"}</td>
                <td className="px-3 py-2">{c.delivered_count ?? "—"}</td>
                <td className="px-3 py-2">{c.displayed_count ?? "—"}</td>
                <td className="px-3 py-2">{c.uncertain_count ?? "—"}</td>
                <td className="px-3 py-2">{c.opened_count ?? "—"}</td>
                <td className="px-3 py-2">{c.clicked_count ?? "—"}</td>
                <td className="px-3 py-2 text-rose-200/80">{c.failed_count ?? "—"}</td>
                <td className="px-3 py-2">{pct(c.clicked_count, c.delivered_count)}</td>
                <td className="px-3 py-2 text-right">
                  {["draft", "queued", "scheduled"].includes(c.status) && (
                    <button
                      onClick={async () => {
                        try {
                          await cancelFn({ data: { id: c.id } });
                          toast.success("Cancelled");
                          void monQ.refetch();
                        } catch (e) {
                          toast.error((e as Error).message);
                        }
                      }}
                      className="text-xs text-rose-300 hover:underline"
                    >
                      Cancel
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={11} className="px-4 py-6 text-center text-muted-foreground">
                  No campaigns match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <section className="rounded-2xl border border-rose-500/15 bg-card p-6">
        <div className="flex items-center gap-2 text-sm text-rose-100/80">
          <AlertTriangle className="h-4 w-4 text-rose-300" /> Recent delivery failures
        </div>
        <ul className="mt-3 space-y-1 text-xs text-rose-100/70">
          {failuresQ.isLoading && <li>Loading recent failures…</li>}
          {failuresQ.isError && (
            <li className="text-rose-200">
              Recent failures could not be loaded.{" "}
              <button type="button" onClick={() => void failuresQ.refetch()} className="underline">
                Try again
              </button>
            </li>
          )}
          {(failuresQ.data?.rows ?? []).map((f) => {
            const row = f as {
              id: string;
              title: string | null;
              category: string | null;
              created_at: string;
              status: string;
            };
            return (
              <li key={row.id} className="font-mono">
                {new Date(row.created_at).toLocaleString()} · {row.category ?? "?"} · {row.status} ·{" "}
                {row.title}
              </li>
            );
          })}
          {!failuresQ.isLoading &&
            !failuresQ.isError &&
            (failuresQ.data?.rows.length ?? 0) === 0 && (
              <li className="text-rose-200/40">No failures in the last batch.</li>
            )}
        </ul>
      </section>

      <NotificationEventsDoc />
    </div>
  );
}

function NotificationEventsDoc() {
  const fetchEvents = useServerFn(listNotificationEvents);
  const fetchEventRows = useServerFn(listEventNotifications);
  const eventsQ = useQuery({
    queryKey: ["admin", "notification-events"],
    queryFn: () => fetchEvents(),
    staleTime: 60_000,
  });
  const rows = useMemo(() => eventsQ.data?.events ?? [], [eventsQ.data?.events]);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [expanded, setExpanded] = useState<string | null>(null);

  const categories = useMemo(() => Array.from(new Set(rows.map((r) => r.category))).sort(), [rows]);
  const filtered = rows.filter(
    (r) =>
      (categoryFilter === "all" || r.category === categoryFilter) &&
      (statusFilter === "all" || r.status === statusFilter),
  );

  const drillQ = useQuery({
    queryKey: ["admin", "notification-event-rows", expanded],
    queryFn: () => fetchEventRows({ data: { event: expanded!, limit: 50 } }),
    enabled: !!expanded,
    staleTime: 30_000,
  });
  const drill = drillQ.data;
  const drillLoading = drillQ.isFetching;

  return (
    <section className="rounded-2xl border border-emerald-500/15 bg-card p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Notification Events{" "}
            <Link
              to={"/admin/notifications/hitpay-simulator" as never}
              className="ml-2 rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] text-muted-foreground hover:bg-emerald-500/25"
            >
              HitPay simulator →
            </Link>
          </h2>
          <p className="text-xs text-muted-foreground">
            Registry of every transactional event the app can fire. Click a row to inspect recent
            <code className="mx-1 rounded bg-card px-1">notification_history</code> deliveries.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-md border border-emerald-500/20 bg-card px-2 py-1 text-foreground"
          >
            <option value="all">All categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-md border border-emerald-500/20 bg-card px-2 py-1 text-foreground"
          >
            <option value="all">All status</option>
            <option value="wired">Wired</option>
            <option value="pending">Pending</option>
          </select>
          {eventsQ.isLoading && <span className="text-muted-foreground">Loading…</span>}
          {eventsQ.isError && (
            <button
              type="button"
              onClick={() => void eventsQ.refetch()}
              className="text-rose-200 underline"
            >
              Retry event registry
            </button>
          )}
        </div>
      </div>
      {!eventsQ.isError && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Event</th>
                <th className="px-3 py-2">Recipient</th>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Push</th>
                <th className="px-3 py-2">Email fallback</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Last history record</th>
                <th className="px-3 py-2">History records · 24h</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-500/10 text-foreground/85">
              {filtered.map((r) => (
                <Fragment key={r.event}>
                  <tr
                    className="cursor-pointer hover:bg-emerald-500/5"
                    onClick={() => setExpanded((cur) => (cur === r.event ? null : r.event))}
                  >
                    <td className="px-3 py-2">
                      <div className="font-medium text-foreground">{r.label}</div>
                      <code className="text-[10px] text-muted-foreground">{r.event}</code>
                    </td>
                    <td className="px-3 py-2">{r.recipient}</td>
                    <td className="px-3 py-2">{r.category}</td>
                    <td className="px-3 py-2">{r.push ? "✓" : "—"}</td>
                    <td className="px-3 py-2">{r.emailTemplate ?? "—"}</td>
                    <td className="px-3 py-2">
                      <span
                        className={
                          r.status === "wired"
                            ? "rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-muted-foreground"
                            : "rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-200"
                        }
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {r.lastFiredAt ? new Date(r.lastFiredAt).toLocaleString() : "—"}
                    </td>
                    <td className="px-3 py-2">{r.lastDayCount}</td>
                  </tr>
                  {expanded === r.event && (
                    <tr key={`${r.event}-drill`} className="bg-card">
                      <td colSpan={8} className="px-3 py-3">
                        {drillLoading && (
                          <p className="text-muted-foreground">Loading event records…</p>
                        )}
                        {drillQ.isError && (
                          <div className="space-y-2 text-rose-200">
                            <p>Event records could not be loaded.</p>
                            <button
                              type="button"
                              onClick={() => void drillQ.refetch()}
                              className="underline"
                            >
                              Try again
                            </button>
                          </div>
                        )}
                        {!drillLoading && !drillQ.isError && (
                          <div className="space-y-2">
                            <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                              Recent {drill?.rows?.length ?? 0} history records (dedupe prefix:
                              <code className="ml-1 rounded bg-card px-1">{r.dedupePrefix}</code>)
                            </p>
                            <p className="text-xs text-muted-foreground">
                              History records show the notification workflow. Device columns use
                              signed push receipts; legacy evidence is unknown. Inbox reads do not
                              establish push receipt.
                            </p>
                            <div className="overflow-x-auto rounded border border-emerald-500/10">
                              <table className="w-full text-[11px]">
                                <thead className="text-[10px] uppercase tracking-wider text-muted-foreground">
                                  <tr>
                                    <th className="px-2 py-1 text-left">Created</th>
                                    <th className="px-2 py-1 text-left">User</th>
                                    <th className="px-2 py-1 text-left">Dedupe key</th>
                                    <th className="px-2 py-1 text-left">Status</th>
                                    <th className="px-2 py-1 text-left">Device received</th>
                                    <th className="px-2 py-1 text-left">Push opened</th>
                                    <th className="px-2 py-1 text-left">Push clicked</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {(drill?.rows ?? []).map((h) => (
                                    <tr key={h.id} className="border-t border-emerald-500/5">
                                      <td className="px-2 py-1 text-muted-foreground">
                                        {new Date(h.created_at).toLocaleString()}
                                      </td>
                                      <td className="px-2 py-1 font-mono text-[10px] text-muted-foreground">
                                        {String(h.user_id).slice(0, 8)}…
                                      </td>
                                      <td className="px-2 py-1 font-mono text-[10px] text-muted-foreground">
                                        {h.dedupe_key ?? "—"}
                                      </td>
                                      <td className="px-2 py-1">{h.status}</td>
                                      <td className="px-2 py-1 text-muted-foreground">
                                        {h.received_at
                                          ? new Date(h.received_at).toLocaleTimeString()
                                          : "—"}
                                      </td>
                                      <td className="px-2 py-1 text-muted-foreground">
                                        {h.opened_at
                                          ? new Date(h.opened_at).toLocaleTimeString()
                                          : "—"}
                                      </td>
                                      <td className="px-2 py-1 text-muted-foreground">
                                        {h.clicked_at
                                          ? new Date(h.clicked_at).toLocaleTimeString()
                                          : "—"}
                                      </td>
                                    </tr>
                                  ))}
                                  {(drill?.rows ?? []).length === 0 && (
                                    <tr>
                                      <td
                                        colSpan={7}
                                        className="px-2 py-3 text-center text-muted-foreground"
                                      >
                                        No event records yet.
                                      </td>
                                    </tr>
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {!eventsQ.isLoading && !eventsQ.isError && filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-6 text-center text-muted-foreground">
                    No events match current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Stat({ label, v, tone }: { label: string; v: number; tone?: "rose" }) {
  return (
    <div
      className={`rounded-lg border px-3 py-2 ${
        tone === "rose"
          ? "border-rose-500/20 bg-rose-500/5"
          : "border-emerald-500/20 bg-emerald-500/5"
      }`}
    >
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p
        className={`text-lg font-semibold ${tone === "rose" ? "text-rose-200" : "text-foreground"}`}
      >
        {v.toLocaleString()}
      </p>
    </div>
  );
}
