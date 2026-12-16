/**
 * Admin · Push Diagnostics
 *
 * Two side-by-side panels for debugging FCM delivery:
 *   1. Registered devices — every fcm_tokens row (last 200), the user, the
 *      platform / user agent / last_seen_at, and the outcome of the most
 *      recent push_dispatch_attempts row for that token. Presence in
 *      fcm_tokens = valid (invalid tokens are auto-purged by push-dispatch).
 *   2. Dispatch attempt log — last N push_dispatch_attempts rows with
 *      delivered / failed / invalid-token status and the FCM error string.
 *
 * Both queries run in admin-guarded server functions with RLS enforced.
 */
import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  RefreshCw,
  Search,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  Trash2,
  Radar,
  RotateCcw,
  Download,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdminSession } from "@/lib/admin-guard";
import {
  listUserFcmTokens,
  listPushDispatchAttempts,
  bulkDeleteFcmTokens,
  probeFcmTokens,
  retryDispatchAttempts,
  testPushDispatch,
  type AdminAttemptRow,
} from "@/lib/push-diagnostics.functions";
import { csvCell } from "@/lib/csv";

export const Route = createFileRoute("/admin/push-diagnostics")({
  beforeLoad: ({ location }) => requireAdminSession("/admin/push-diagnostics", location.pathname),
  head: () => ({
    meta: [
      { title: "Push Diagnostics · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: PushDiagnosticsScreen,
});

function formatTime(iso: string | null) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function PushDiagnosticsScreen() {
  const listTokens = useServerFn(listUserFcmTokens);
  const listAttempts = useServerFn(listPushDispatchAttempts);
  const bulkDelete = useServerFn(bulkDeleteFcmTokens);
  const probe = useServerFn(probeFcmTokens);
  const retry = useServerFn(retryDispatchAttempts);
  const testDispatch = useServerFn(testPushDispatch);

  const [tokenSearch, setTokenSearch] = useState("");
  const [onlyFailed, setOnlyFailed] = useState(false);
  const [attemptLimit, setAttemptLimit] = useState(100);
  const [selectedTokens, setSelectedTokens] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState<null | "delete" | "probe">(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [dispatchBusy, setDispatchBusy] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<null | {
    ok: boolean;
    status: number;
    body: string;
    endpoint: string;
    secretPresent: boolean;
    error?: string;
  }>(null);

  async function handleTestDispatch() {
    setDispatchBusy(true);
    try {
      const r = await testDispatch({});
      setDispatchResult(r);
      if (r.ok) toast.success(`Dispatch OK · HTTP ${r.status}`);
      else toast.error(`Dispatch failed · HTTP ${r.status}${r.error ? ` · ${r.error}` : ""}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Test dispatch failed");
    } finally {
      setDispatchBusy(false);
    }
  }

  const tokensQ = useQuery({
    queryKey: ["admin", "fcm-tokens"],
    queryFn: () => listTokens({}),
    staleTime: 30_000,
  });

  const attemptsQ = useQuery({
    queryKey: ["admin", "push-attempts", attemptLimit, onlyFailed],
    queryFn: () => listAttempts({ data: { limit: attemptLimit, onlyFailed } }),
    staleTime: 15_000,
  });

  const filteredTokens = useMemo(() => {
    const q = tokenSearch.trim().toLowerCase();
    const rows = tokensQ.data ?? [];
    if (!q) return rows;
    return rows.filter(
      (r) =>
        (r.handle ?? "").toLowerCase().includes(q) ||
        (r.display_name ?? "").toLowerCase().includes(q) ||
        r.user_id.toLowerCase().includes(q) ||
        r.token_tail.toLowerCase().includes(q) ||
        r.platform.toLowerCase().includes(q),
    );
  }, [tokensQ.data, tokenSearch]);

  const attempts = attemptsQ.data ?? [];
  const deliveredCount = attempts.filter((a) => a.ok).length;
  const failedCount = attempts.length - deliveredCount;

  const selectedIds = useMemo(
    () => filteredTokens.filter((r) => selectedTokens.has(r.id)).map((r) => r.id),
    [filteredTokens, selectedTokens],
  );
  const allVisibleSelected =
    filteredTokens.length > 0 && filteredTokens.every((r) => selectedTokens.has(r.id));
  function toggleAllVisible(next: boolean) {
    setSelectedTokens((prev) => {
      const s = new Set(prev);
      for (const r of filteredTokens) {
        if (next) s.add(r.id);
        else s.delete(r.id);
      }
      return s;
    });
  }
  function toggleOne(id: string, next: boolean) {
    setSelectedTokens((prev) => {
      const s = new Set(prev);
      if (next) s.add(id);
      else s.delete(id);
      return s;
    });
  }

  async function handleBulkDelete() {
    if (selectedIds.length === 0) return;
    if (
      !confirm(
        `Delete ${selectedIds.length} FCM token(s)? Users will need to re-enable notifications.`,
      )
    )
      return;
    setBulkBusy("delete");
    try {
      const r = await bulkDelete({ data: { ids: selectedIds } });
      toast.success(`Deleted ${r.deleted} token(s).`);
      setSelectedTokens(new Set());
      await tokensQ.refetch();
    } catch (e) {
      toast.error((e as Error)?.message ?? "Delete failed");
    } finally {
      setBulkBusy(null);
    }
  }

  async function handleBulkProbe() {
    if (selectedIds.length === 0) return;
    setBulkBusy("probe");
    try {
      const r = await probe({ data: { ids: selectedIds.slice(0, 50) } });
      toast.success(`Probed ${r.probed} · ${r.ok} ok · ${r.failed} failed`);
      await Promise.all([tokensQ.refetch(), attemptsQ.refetch()]);
    } catch (e) {
      toast.error((e as Error)?.message ?? "Probe failed");
    } finally {
      setBulkBusy(null);
    }
  }

  async function handleRetryAttempt(id: string) {
    setRetryingId(id);
    try {
      const r = await retry({ data: { ids: [id] } });
      if (r.missingToken > 0) toast.warning("Token no longer registered.");
      else if (r.ok > 0) toast.success("Retry delivered.");
      else toast.error(r.results[0]?.error ?? "Retry failed");
      await attemptsQ.refetch();
    } catch (e) {
      toast.error((e as Error)?.message ?? "Retry failed");
    } finally {
      setRetryingId(null);
    }
  }

  function handleExportCsv() {
    if (attempts.length === 0) {
      toast.info("Nothing to export.");
      return;
    }
    const header = [
      "created_at",
      "user_id",
      "handle",
      "token_tail",
      "platform",
      "category",
      "title",
      "source",
      "ok",
      "status_code",
      "invalid_token",
      "error",
    ];
    // Formula-neutralised, not just quoted: a value starting with =, +, - or @ is
    // a spreadsheet formula, and this text comes from other users.
    const esc = (v: unknown) => csvCell(v);
    const lines = [header.join(",")];
    for (const a of attempts as AdminAttemptRow[]) {
      lines.push(
        [
          a.created_at,
          a.user_id,
          a.handle ?? "",
          a.token_tail,
          a.platform ?? "",
          a.category ?? "",
          a.title ?? "",
          a.source ?? "",
          a.ok,
          a.status_code ?? "",
          a.invalid_token,
          a.error ?? "",
        ]
          .map(esc)
          .join(","),
      );
    }
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `push-dispatch-attempts-${new Date().toISOString().slice(0, 19)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="font-display text-2xl font-bold text-pearl">Push Diagnostics</h1>
        <p className="mt-1 text-sm text-mist">
          FCM registration + dispatch attempt log. Use this when a user reports missing pushes:
          confirm a token exists, then check the last attempt for delivery status and FCM error.
        </p>
      </header>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle>Test FCM dispatch</CardTitle>
            <CardDescription>
              Calls <code className="text-emerald-glow">/api/public/push-dispatch</code> with the
              canonical cron Bearer token. Verifies the endpoint responds; delivery outcome shows in
              the attempts log below.
            </CardDescription>
          </div>
          <Button size="sm" onClick={handleTestDispatch} disabled={dispatchBusy}>
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${dispatchBusy ? "animate-spin" : ""}`} />
            {dispatchBusy ? "Dispatching…" : "Run test dispatch"}
          </Button>
        </CardHeader>
        {dispatchResult && (
          <CardContent>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant={dispatchResult.ok ? "default" : "destructive"}>
                HTTP {dispatchResult.status || "—"}
              </Badge>
              <Badge variant="outline">
                cron_secret: {dispatchResult.secretPresent ? "present" : "missing"}
              </Badge>
              <code className="truncate text-mist">{dispatchResult.endpoint}</code>
            </div>
            {dispatchResult.error && (
              <p className="mt-2 text-xs text-rose-300">{dispatchResult.error}</p>
            )}
            <pre className="mt-2 max-h-40 overflow-auto rounded-md border border-border bg-card p-2 text-[11px] text-foreground/80">
              {dispatchResult.body || "(empty response body)"}
            </pre>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle>Registered devices</CardTitle>
            <CardDescription>
              Last 200 fcm_tokens rows. A token is <span className="text-emerald-glow">valid</span>{" "}
              while it's still in the table — push-dispatch deletes invalid tokens automatically.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => tokensQ.refetch()}
            disabled={tokensQ.isFetching}
          >
            <RefreshCw
              className={`mr-1.5 h-3.5 w-3.5 ${tokensQ.isFetching ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-mist" />
            <Input
              value={tokenSearch}
              onChange={(e) => setTokenSearch(e.target.value)}
              placeholder="Search user, token tail, platform…"
              className="pl-8"
            />
          </div>
          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-glow/30 bg-emerald-glow/5 px-3 py-2 text-xs text-pearl">
              <span className="font-medium">{selectedIds.length} selected</span>
              <div className="ml-auto flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleBulkProbe}
                  disabled={bulkBusy !== null}
                >
                  <Radar
                    className={`mr-1.5 h-3.5 w-3.5 ${bulkBusy === "probe" ? "animate-pulse" : ""}`}
                  />
                  Re-run diagnostics
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={handleBulkDelete}
                  disabled={bulkBusy !== null}
                >
                  <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                  Delete tokens
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSelectedTokens(new Set())}>
                  Clear
                </Button>
              </div>
            </div>
          )}
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-white/5 text-[11px] uppercase tracking-wider text-mist">
                <tr>
                  <th className="w-8 px-3 py-2 text-left">
                    <Checkbox
                      checked={allVisibleSelected}
                      onCheckedChange={(v) => toggleAllVisible(!!v)}
                      aria-label="Select all visible"
                    />
                  </th>
                  <th className="px-3 py-2 text-left">User</th>
                  <th className="px-3 py-2 text-left">Platform</th>
                  <th className="px-3 py-2 text-left">Token</th>
                  <th className="px-3 py-2 text-left">Last seen</th>
                  <th className="px-3 py-2 text-left">Valid</th>
                  <th className="px-3 py-2 text-left">Last attempt</th>
                </tr>
              </thead>
              <tbody>
                {tokensQ.isLoading && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-mist">
                      Loading…
                    </td>
                  </tr>
                )}
                {!tokensQ.isLoading && filteredTokens.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-mist">
                      No devices.
                    </td>
                  </tr>
                )}
                {filteredTokens.map((r) => (
                  <tr key={r.id} className="border-t border-border/60">
                    <td className="px-3 py-2">
                      <Checkbox
                        checked={selectedTokens.has(r.id)}
                        onCheckedChange={(v) => toggleOne(r.id, !!v)}
                        aria-label={`Select ${r.token_tail}`}
                      />
                    </td>
                    <td className="px-3 py-2">
                      <div className="text-pearl">{r.display_name ?? r.handle ?? "—"}</div>
                      <div className="text-[10px] text-mist">
                        {r.handle ? `@${r.handle}` : r.user_id.slice(0, 8)}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant="outline" className="uppercase text-[10px]">
                        {r.platform}
                      </Badge>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-mist">…{r.token_tail}</td>
                    <td className="px-3 py-2 text-[11px] text-mist">
                      {formatTime(r.last_seen_at)}
                    </td>
                    <td className="px-3 py-2">
                      {r.valid ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-glow" />
                      ) : (
                        <ShieldAlert className="h-4 w-4 text-rose-300" />
                      )}
                    </td>
                    <td className="px-3 py-2 text-[11px]">
                      {r.last_attempt_at ? (
                        <div>
                          <span
                            className={r.last_attempt_ok ? "text-emerald-glow" : "text-rose-300"}
                          >
                            {r.last_attempt_ok ? "delivered" : "failed"}
                          </span>
                          <span className="text-mist"> · {formatTime(r.last_attempt_at)}</span>
                          {r.last_attempt_error && (
                            <div
                              className="text-mist truncate max-w-[240px]"
                              title={r.last_attempt_error}
                            >
                              {r.last_attempt_error}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-mist">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle>Dispatch attempts</CardTitle>
            <CardDescription>
              Per-token FCM send results.{" "}
              <span className="text-emerald-glow">{deliveredCount} delivered</span>
              {" · "}
              <span className="text-rose-300">{failedCount} failed</span> in the current view.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={attemptLimit}
              onChange={(e) => setAttemptLimit(Number(e.target.value))}
              className="rounded-md border border-border bg-transparent px-2 py-1 text-xs text-pearl"
            >
              <option value={50}>Last 50</option>
              <option value={100}>Last 100</option>
              <option value={250}>Last 250</option>
              <option value={500}>Last 500</option>
            </select>
            <Button
              variant={onlyFailed ? "default" : "outline"}
              size="sm"
              onClick={() => setOnlyFailed((v) => !v)}
            >
              <AlertTriangle className="mr-1.5 h-3.5 w-3.5" />
              Only failed
            </Button>
            <Button variant="outline" size="sm" onClick={handleExportCsv}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => attemptsQ.refetch()}
              disabled={attemptsQ.isFetching}
            >
              <RefreshCw
                className={`mr-1.5 h-3.5 w-3.5 ${attemptsQ.isFetching ? "animate-spin" : ""}`}
              />
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-white/5 text-[11px] uppercase tracking-wider text-mist">
                <tr>
                  <th className="px-3 py-2 text-left">When</th>
                  <th className="px-3 py-2 text-left">User</th>
                  <th className="px-3 py-2 text-left">Token</th>
                  <th className="px-3 py-2 text-left">Platform</th>
                  <th className="px-3 py-2 text-left">Category</th>
                  <th className="px-3 py-2 text-left">Result</th>
                  <th className="px-3 py-2 text-left">Reason</th>
                  <th className="px-3 py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {attemptsQ.isLoading && (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-mist">
                      Loading…
                    </td>
                  </tr>
                )}
                {!attemptsQ.isLoading && attempts.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-3 py-6 text-center text-mist">
                      No attempts recorded yet.
                    </td>
                  </tr>
                )}
                {attempts.map((a) => (
                  <tr key={a.id} className="border-t border-border/60">
                    <td className="px-3 py-2 text-[11px] text-mist whitespace-nowrap">
                      {formatTime(a.created_at)}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-pearl">
                      {a.handle ? `@${a.handle}` : a.user_id.slice(0, 8)}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-mist">…{a.token_tail}</td>
                    <td className="px-3 py-2 text-[11px] text-mist uppercase">
                      {a.platform ?? "—"}
                    </td>
                    <td className="px-3 py-2 text-[11px] text-mist">{a.category ?? "—"}</td>
                    <td className="px-3 py-2">
                      {a.ok ? (
                        <Badge className="bg-emerald-glow/20 text-emerald-glow border-emerald-glow/40">
                          delivered
                        </Badge>
                      ) : a.invalid_token ? (
                        <Badge className="bg-rose-500/20 text-rose-300 border-rose-500/40">
                          invalid token
                        </Badge>
                      ) : (
                        <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/40">
                          failed
                        </Badge>
                      )}
                    </td>
                    <td
                      className="px-3 py-2 text-[11px] text-mist max-w-[260px] truncate"
                      title={a.error ?? ""}
                    >
                      {a.error ?? (a.ok ? "—" : "unknown")}
                      {a.status_code ? (
                        <span className="text-mist"> · {a.status_code}</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {!a.ok && !a.invalid_token && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleRetryAttempt(a.id)}
                          disabled={retryingId === a.id}
                        >
                          <RotateCcw
                            className={`mr-1 h-3 w-3 ${retryingId === a.id ? "animate-spin" : ""}`}
                          />
                          Retry
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

