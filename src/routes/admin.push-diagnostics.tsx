/**
 * Admin registration inventory and historical provider log.
 * Legacy success flags do not prove device receipt or current registration validity.
 * Canonical self-tests and signed receipts are linked explicitly below.
 */
import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { RefreshCw, Search, AlertTriangle, Trash2, Radar, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { csvSpreadsheetCell } from "@/lib/csv-safe";
import { requireAdminSession } from "@/lib/admin-guard";
import {
  listUserFcmTokens,
  listPushDispatchAttempts,
  bulkDeleteFcmTokens,
  probeFcmTokens,
  type AdminAttemptRow,
} from "@/lib/push-diagnostics.functions";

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

  const [tokenSearch, setTokenSearch] = useState("");
  const [onlyFailed, setOnlyFailed] = useState(false);
  const [attemptLimit, setAttemptLimit] = useState(100);
  const [selectedTokens, setSelectedTokens] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState<null | "delete" | "probe">(null);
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
  const legacySuccessCount = attempts.filter((a) => a.ok).length;
  const legacyFailureCount = attempts.length - legacySuccessCount;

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

  function handleExportCsv() {
    if (attempts.length === 0) {
      toast.info("Nothing to export.");
      return;
    }
    const header = [
      "evidence",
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
    const esc = csvSpreadsheetCell;
    const lines = [header.join(",")];
    for (const a of attempts as AdminAttemptRow[]) {
      lines.push(
        [
          "legacy_unverified",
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
          Registration inventory and historical provider logs. Registration and legacy success flags
          do not prove receipt on a device.
        </p>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Test your own device</CardTitle>
          <CardDescription>
            Select a device registered to your administrator account in the self-test page. Provider
            acceptance, device receipt and display are recorded separately.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button asChild>
            <Link to="/admin/notifications/deep-link-tester">Open own-device tester</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/admin/notifications/monitoring">View campaign receipts</Link>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle>Registered devices</CardTitle>
            <CardDescription>
              Latest 200 registration records. Presence means registered, not reachable. Historical
              attempts below match the account and token suffix; they cannot verify the current
              registration or prove device delivery.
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
          {tokensQ.isError && (
            <p role="alert" className="text-sm text-rose-300">
              Registered devices could not be loaded. Refresh to try again.
            </p>
          )}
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
                  <th className="px-3 py-2 text-left">Registration</th>
                  <th className="px-3 py-2 text-left">Legacy attempt</th>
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
                {!tokensQ.isLoading && !tokensQ.isError && filteredTokens.length === 0 && (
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
                      <Badge variant="outline">Registered</Badge>
                    </td>
                    <td className="px-3 py-2 text-[11px]">
                      {r.last_attempt_at ? (
                        <div>
                          <span
                            className={r.last_attempt_ok ? "text-emerald-glow" : "text-rose-300"}
                          >
                            {r.last_attempt_ok ? "legacy success" : "legacy non-success"}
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
            <CardTitle>Legacy provider log</CardTitle>
            <CardDescription>
              Historical reported outcomes, without signed device evidence.{" "}
              <span className="text-emerald-glow">{legacySuccessCount} reported success</span>
              {" · "}
              <span className="text-rose-300">{legacyFailureCount} other outcomes</span> in this
              limited view. Use campaign receipts above for current evidence.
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
          {attemptsQ.isError && (
            <p role="alert" className="mb-3 text-sm text-rose-300">
              Historical attempts could not be loaded. Refresh to try again.
            </p>
          )}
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
                {!attemptsQ.isLoading && !attemptsQ.isError && attempts.length === 0 && (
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
                          legacy success
                        </Badge>
                      ) : a.invalid_token ? (
                        <Badge className="bg-rose-500/20 text-rose-300 border-rose-500/40">
                          legacy token rejection
                        </Badge>
                      ) : (
                        <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/40">
                          legacy non-success
                        </Badge>
                      )}
                    </td>
                    <td
                      className="px-3 py-2 text-[11px] text-mist max-w-[260px] truncate"
                      title={a.error ?? ""}
                    >
                      {a.error ?? (a.ok ? "—" : "unknown")}
                      {a.status_code ? <span className="text-mist"> · {a.status_code}</span> : null}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <span className="text-[11px] text-mist">Legacy resend blocked</span>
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
