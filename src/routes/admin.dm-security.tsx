import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ShieldAlert, RefreshCw, Search, Settings2, Bell, Check } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { cn } from "@/lib/utils";
import {
  evaluateDmMediaPolicy,
  parseDmMediaPath,
  type DmMediaOperation,
} from "@/lib/dm-media-policy";
import { requireAdminSession } from "@/lib/admin-guard";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/admin/dm-security")({
  beforeLoad: ({ location }) => requireAdminSession("admin.dm-security", location.pathname),
  head: () => ({ meta: [{ title: "DM & Realtime Security — Admin" }] }),
  component: DmSecurityPage,
});

type AuthEvent = {
  id: string;
  event: string;
  email: string | null;
  error_code: string | null;
  error_message: string | null;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
};
type Filter = "all" | "failures" | "dm" | "realtime";

type SpikeConfig = {
  recentWindowMin: number;
  baseWindowMin: number;
  multiplier: number;
  minFailures: number;
  webhookUrl: string;
};
const DEFAULT_CFG: SpikeConfig = {
  recentWindowMin: 5,
  baseWindowMin: 25,
  multiplier: 3,
  minFailures: 10,
  webhookUrl: "",
};
const CFG_KEY = "ilwir:dm-sec:cfg:v1";
const HIST_KEY = "ilwir:dm-sec:history:v1";

type AlertRecord = {
  id: string;
  source?: "auth_rls" | "dm_media";
  detectedAt: string;
  recent: number;
  recentPerMin: number;
  basePerMin: number;
  ratio: number;
  threshold: number;
  multiplier: number;
  ackAt: string | null;
  webhookStatus: "pending" | "sent" | "failed" | "skipped";
};
type DmMediaLog = {
  id: string;
  message: string;
  user_id: string | null;
  context: Record<string, unknown> | null;
  last_seen_at: string;
  occurrences: number;
};
type SimResult = {
  role: string;
  operation: DmMediaOperation;
  allowed: boolean;
  expectedAllowed: boolean;
  outcome: "pass" | "fail";
  rule: string;
  reason: string;
  path: string;
};

function loadCfg(): SpikeConfig {
  if (typeof window === "undefined") return DEFAULT_CFG;
  try {
    const raw = window.localStorage.getItem(CFG_KEY);
    return raw ? { ...DEFAULT_CFG, ...JSON.parse(raw) } : DEFAULT_CFG;
  } catch {
    return DEFAULT_CFG;
  }
}
function saveCfg(cfg: SpikeConfig) {
  window.localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
}
function loadHist(): AlertRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HIST_KEY);
    return raw ? (JSON.parse(raw) as AlertRecord[]) : [];
  } catch {
    return [];
  }
}
function saveHist(h: AlertRecord[]) {
  window.localStorage.setItem(HIST_KEY, JSON.stringify(h.slice(0, 50)));
}
function contextValue(row: DmMediaLog, key: string, fallback = "—") {
  const value = row.context?.[key];
  return value == null || value === "" ? fallback : String(value);
}

function DmSecurityPage() {
  const [events, setEvents] = useState<AuthEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("failures");
  const [query, setQuery] = useState("");
  const debounced = useDebouncedValue(query, 200);
  const [cfg, setCfg] = useState<SpikeConfig>(() => loadCfg());
  const [draftCfg, setDraftCfg] = useState<SpikeConfig>(cfg);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [history, setHistory] = useState<AlertRecord[]>(() => loadHist());
  const [dmMediaLogs, setDmMediaLogs] = useState<DmMediaLog[]>([]);
  const [simPath, setSimPath] = useState("");
  const [simResults, setSimResults] = useState<SimResult[]>([]);
  const lastAuthSpikeIdRef = useRef<string | null>(null);
  const lastDmMediaSpikeIdRef = useRef<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    const [eventRes, mediaRes] = await Promise.all([
      supabase
        .from("auth_event_log")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500),
      supabase
        .from("client_errors")
        .select("id,message,user_id,context,last_seen_at,occurrences")
        .eq("source", "dm-media-storage")
        .order("last_seen_at", { ascending: false })
        .limit(100),
    ]);
    if (eventRes.error) setError(eventRes.error.message);
    else setEvents((eventRes.data ?? []) as AuthEvent[]);
    if (!mediaRes.error) setDmMediaLogs((mediaRes.data ?? []) as DmMediaLog[]);
    setLoading(false);
  }
  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    const ch = supabase
      .channel("admin-dm-security")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "auth_event_log" },
        (payload) => setEvents((prev) => [payload.new as AuthEvent, ...prev].slice(0, 500)),
      );
    safeSubscribe(ch);
    return () => {
      void safeRemoveChannel(ch);
    };
  }, []);

  const filtered = useMemo(() => {
    const q = debounced.trim().toLocaleLowerCase();
    return events.filter((e) => {
      if (filter === "failures" && !e.error_code) return false;
      if (filter === "dm" && !/dm|message/i.test(e.event)) return false;
      if (
        filter === "realtime" &&
        !/realtime|rls|channel/i.test(`${e.event} ${e.error_code ?? ""}`)
      )
        return false;
      if (!q) return true;
      return [e.event, e.email, e.error_code, e.error_message, e.ip].some((v) =>
        (v ?? "").toLocaleLowerCase().includes(q),
      );
    });
  }, [events, debounced, filter]);

  const counts = useMemo(
    () => ({
      total: events.length,
      failures: events.filter((e) => !!e.error_code).length,
    }),
    [events],
  );

  const spike = useMemo(() => {
    const now = Date.now();
    const winR = cfg.recentWindowMin * 60_000;
    const winB = cfg.baseWindowMin * 60_000;
    let recent = 0,
      base = 0;
    for (const e of events) {
      if (!e.error_code) continue;
      const age = now - new Date(e.created_at).getTime();
      if (age <= winR) recent += 1;
      else if (age <= winR + winB) base += 1;
    }
    const recentPerMin = recent / cfg.recentWindowMin;
    const basePerMin = base / cfg.baseWindowMin || 0.0001;
    const ratio = recentPerMin / basePerMin;
    const active = recent >= cfg.minFailures && ratio >= cfg.multiplier;
    // Bucket spike events into windows so we record one alert per window, not per render.
    const bucket = Math.floor(now / winR);
    return { active, recent, basePerMin, recentPerMin, ratio, bucket };
  }, [events, cfg]);

  const dmMediaSpike = useMemo(() => {
    const now = Date.now();
    const winR = cfg.recentWindowMin * 60_000;
    const winB = cfg.baseWindowMin * 60_000;
    let recent = 0,
      base = 0;
    for (const row of dmMediaLogs) {
      const occurrences = Math.max(1, Number(row.occurrences) || 1);
      const age = now - new Date(row.last_seen_at).getTime();
      if (age <= winR) recent += occurrences;
      else if (age <= winR + winB) base += occurrences;
    }
    const recentPerMin = recent / cfg.recentWindowMin;
    const basePerMin = base / cfg.baseWindowMin || 0.0001;
    const ratio = recentPerMin / basePerMin;
    const active = recent >= cfg.minFailures && ratio >= cfg.multiplier;
    const bucket = Math.floor(now / winR);
    return { active, recent, basePerMin, recentPerMin, ratio, bucket };
  }, [dmMediaLogs, cfg]);

  // Record + (optionally) notify on a new spike — debounced to one entry per recent-window bucket.
  useEffect(() => {
    if (!spike.active) return;
    const id = `${spike.bucket}`;
    if (lastAuthSpikeIdRef.current === id) return;
    lastAuthSpikeIdRef.current = id;
    const record: AlertRecord = {
      id: `${Date.now()}-${id}`,
      source: "auth_rls",
      detectedAt: new Date().toISOString(),
      recent: spike.recent,
      recentPerMin: spike.recentPerMin,
      basePerMin: spike.basePerMin,
      ratio: spike.ratio,
      threshold: cfg.minFailures,
      multiplier: cfg.multiplier,
      ackAt: null,
      webhookStatus: cfg.webhookUrl ? "pending" : "skipped",
    };
    setHistory((prev) => {
      const next = [record, ...prev].slice(0, 50);
      saveHist(next);
      return next;
    });
    if (cfg.webhookUrl) {
      (async () => {
        try {
          const res = await fetch(cfg.webhookUrl, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ type: "dm_security.spike", alert: record }),
          });
          updateHistory(record.id, { webhookStatus: res.ok ? "sent" : "failed" });
        } catch {
          updateHistory(record.id, { webhookStatus: "failed" });
        }
      })();
    }
  }, [spike.active, spike.bucket]);

  useEffect(() => {
    if (!dmMediaSpike.active) return;
    const id = `dm-media-${dmMediaSpike.bucket}`;
    if (lastDmMediaSpikeIdRef.current === id) return;
    lastDmMediaSpikeIdRef.current = id;
    const record: AlertRecord = {
      id: `${Date.now()}-${id}`,
      source: "dm_media",
      detectedAt: new Date().toISOString(),
      recent: dmMediaSpike.recent,
      recentPerMin: dmMediaSpike.recentPerMin,
      basePerMin: dmMediaSpike.basePerMin,
      ratio: dmMediaSpike.ratio,
      threshold: cfg.minFailures,
      multiplier: cfg.multiplier,
      ackAt: null,
      webhookStatus: cfg.webhookUrl ? "pending" : "skipped",
    };
    console.warn("[dm-media-alert] rejection spike", record);
    setHistory((prev) => {
      const next = [record, ...prev].slice(0, 50);
      saveHist(next);
      return next;
    });
    if (cfg.webhookUrl) {
      (async () => {
        try {
          const res = await fetch(cfg.webhookUrl, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              type: "dm_media.rejection_spike",
              alert: record,
              latest: dmMediaLogs.slice(0, 5),
            }),
          });
          updateHistory(record.id, { webhookStatus: res.ok ? "sent" : "failed" });
        } catch {
          updateHistory(record.id, { webhookStatus: "failed" });
        }
      })();
    }
  }, [dmMediaSpike.active, dmMediaSpike.bucket]);

  const updateHistory = useCallback((id: string, patch: Partial<AlertRecord>) => {
    setHistory((prev) => {
      const next = prev.map((a) => (a.id === id ? { ...a, ...patch } : a));
      saveHist(next);
      return next;
    });
  }, []);

  function commitCfg() {
    setCfg(draftCfg);
    saveCfg(draftCfg);
    setSettingsOpen(false);
    toast.success("Alert thresholds saved");
  }
  function resetCfg() {
    setDraftCfg(DEFAULT_CFG);
  }
  function clearHistory() {
    if (!window.confirm("Clear alert history?")) return;
    setHistory([]);
    saveHist([]);
  }
  async function runSimulation() {
    const parsed = parseDmMediaPath(simPath);
    if (!parsed) {
      toast.error("Use {threadId}/{senderId}/{fileName}");
      return;
    }
    const { data: thread, error } = await supabase
      .from("dm_threads")
      .select("id,user_a,user_b")
      .eq("id", parsed.threadId)
      .maybeSingle();
    if (error) {
      toast.error(error.message);
      return;
    }
    const participant = thread?.user_a === parsed.senderId ? thread?.user_b : thread?.user_a;
    const actors = [
      { role: "sender", userId: parsed.senderId, expects: { upload: true, read: true } },
      { role: "recipient", userId: participant, expects: { upload: false, read: true } },
      { role: "thread participant", userId: participant, expects: { upload: false, read: true } },
      {
        role: "outsider",
        userId: "00000000-0000-4000-8000-000000000000",
        expects: { upload: false, read: false },
      },
    ].filter(
      (a): a is { role: string; userId: string; expects: Record<"upload" | "read", boolean> } =>
        !!a.userId,
    );
    setSimResults(
      actors.flatMap((actor) =>
        (["upload", "read"] as const).map((operation) => {
          const evaluated = evaluateDmMediaPolicy({
            operation,
            path: simPath,
            userId: actor.userId,
            thread: thread as any,
          });
          const expectedAllowed = actor.expects[operation];
          return {
            role: actor.role,
            operation,
            path: simPath,
            expectedAllowed,
            outcome: evaluated.allowed === expectedAllowed ? "pass" : "fail",
            ...evaluated,
          };
        }),
      ),
    );
  }

  return (
    <div className="min-h-screen bg-onyx text-pearl">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-gold/15 bg-onyx/95 px-3 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/admin" />
        <div className="flex-1">
          <h1 className="flex items-center gap-2 text-sm font-semibold tracking-wide">
            <ShieldAlert className="h-4 w-4 text-emerald-glow" /> DM & Realtime Security
          </h1>
          <p className="text-[11px] text-mist">
            Live auth + RLS-rejection feed. {counts.failures}/{counts.total} failing events loaded.
            <span className="ml-1 text-amber-300/80">
              Browser-session tool — spike detection &amp; webhook alerts only fire while this tab
              is open.
            </span>
          </p>
          {(() => {
            const total = history.length;
            const unacked = history.filter((h) => !h.ackAt).length;
            const last = history[0];
            const lastWebhook = history.find((h) => h.webhookStatus !== "pending");
            const wStatus = lastWebhook?.webhookStatus ?? "none yet";
            const wColor =
              wStatus === "sent"
                ? "text-emerald-300"
                : wStatus === "failed"
                  ? "text-red-300"
                  : wStatus === "skipped"
                    ? "text-mist"
                    : "text-amber-300/80";
            return (
              <p className="mt-0.5 text-[10.5px] text-mist">
                Spikes this session: <span className="text-pearl font-semibold">{total}</span>
                {unacked > 0 && <span className="ml-1 text-red-300">({unacked} unacked)</span>}
                {last && (
                  <span className="ml-2">
                    · last {last.source === "dm_media" ? "dm-media" : "auth/RLS"} spike{" "}
                    {new Date(last.detectedAt).toLocaleTimeString()} ({last.recent} failures,{" "}
                    {last.ratio.toFixed(1)}× baseline)
                  </span>
                )}
                <span className="ml-2">
                  · last webhook: <span className={wColor}>{wStatus}</span>
                  {lastWebhook && (
                    <span className="text-mist">
                      {" "}
                      · {new Date(lastWebhook.detectedAt).toLocaleTimeString()}
                    </span>
                  )}
                </span>
              </p>
            );
          })()}
        </div>
        <button
          onClick={() => setSettingsOpen((v) => !v)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-mist hover:text-pearl"
          aria-label="Alert settings"
        >
          <Settings2 className="h-4 w-4" />
        </button>
        <button
          onClick={() => void load()}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full text-mist hover:text-pearl"
          aria-label="Refresh"
        >
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        </button>
      </header>

      <div className="space-y-3 px-3 py-3">
        {spike.active && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/50 bg-red-500/10 p-3 text-[12px] text-red-100"
          >
            <p className="font-semibold">⚠ Spike detected</p>
            <p className="mt-0.5 text-red-200/90">
              {spike.recent} failing events in the last {cfg.recentWindowMin} min (
              {spike.recentPerMin.toFixed(1)}/min) — {spike.ratio.toFixed(1)}× the{" "}
              {cfg.baseWindowMin}-min baseline ({spike.basePerMin.toFixed(2)}/min).
            </p>
          </div>
        )}

        {dmMediaSpike.active && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/50 bg-red-500/10 p-3 text-[12px] text-red-100"
          >
            <p className="font-semibold">⚠ dm-media rejection spike</p>
            <p className="mt-0.5 text-red-200/90">
              {dmMediaSpike.recent} storage/RLS rejections in the last {cfg.recentWindowMin} min (
              {dmMediaSpike.recentPerMin.toFixed(1)}/min) — {dmMediaSpike.ratio.toFixed(1)}× the{" "}
              {cfg.baseWindowMin}-min baseline.
            </p>
          </div>
        )}

        {settingsOpen && (
          <section className="space-y-3 rounded-lg border border-gold/20 bg-card p-3 text-[12px]">
            <h2 className="flex items-center gap-2 text-pearl">
              <Settings2 className="h-3.5 w-3.5" /> Alert thresholds
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <NumField
                label="Recent window (min)"
                value={draftCfg.recentWindowMin}
                min={1}
                max={60}
                onChange={(v) => setDraftCfg({ ...draftCfg, recentWindowMin: v })}
              />
              <NumField
                label="Baseline window (min)"
                value={draftCfg.baseWindowMin}
                min={5}
                max={240}
                onChange={(v) => setDraftCfg({ ...draftCfg, baseWindowMin: v })}
              />
              <NumField
                label="Baseline multiplier (×)"
                value={draftCfg.multiplier}
                min={1}
                max={20}
                step={0.5}
                onChange={(v) => setDraftCfg({ ...draftCfg, multiplier: v })}
              />
              <NumField
                label="Min failures in window"
                value={draftCfg.minFailures}
                min={1}
                max={1000}
                onChange={(v) => setDraftCfg({ ...draftCfg, minFailures: v })}
              />
            </div>
            <div className="space-y-1">
              <label className="flex items-center gap-1 text-mist">
                <Bell className="h-3 w-3" /> Webhook URL (optional)
              </label>
              <input
                value={draftCfg.webhookUrl}
                onChange={(e) => setDraftCfg({ ...draftCfg, webhookUrl: e.target.value })}
                placeholder="https://hooks.example.com/dm-security"
                className="w-full rounded-md border border-gold/20 bg-onyx px-2 py-1.5 text-pearl placeholder:text-mist/60 focus:outline-none focus:border-emerald-core/60"
              />
              <p className="text-[10px] text-mist">
                POSTs {`{ type: "dm_security.spike", alert }`} once per recent-window when a spike
                fires.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={resetCfg}
                className="rounded-full border border-gold/20 px-3 py-1 text-mist hover:text-pearl"
              >
                Reset defaults
              </button>
              <button
                onClick={commitCfg}
                className="rounded-full border border-emerald-core/60 bg-emerald-core/15 px-3 py-1 text-pearl"
              >
                Save
              </button>
            </div>
          </section>
        )}

        {history.length > 0 && (
          <section className="rounded-lg border border-gold/15 bg-card p-3 text-[12px]">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-pearl">Alert history ({history.length})</h2>
              <button onClick={clearHistory} className="text-[10px] text-mist hover:text-pearl">
                Clear
              </button>
            </div>
            <ul className="space-y-1.5">
              {history.map((a) => (
                <li
                  key={a.id}
                  className={cn(
                    "flex items-start justify-between gap-3 rounded-md border px-2 py-1.5",
                    a.ackAt
                      ? "border-gold/15 bg-onyx/60 text-mist"
                      : "border-red-500/40 bg-red-500/5",
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <p className={cn("font-semibold", a.ackAt ? "text-mist" : "text-pearl")}>
                      {a.source === "dm_media" ? "dm-media" : "auth/RLS"} · {a.recent} failures ·{" "}
                      {a.ratio.toFixed(1)}× baseline
                    </p>
                    <p className="text-[10px] text-mist">
                      {new Date(a.detectedAt).toLocaleString()} · threshold ≥{a.threshold} & ≥
                      {a.multiplier}× · webhook: {a.webhookStatus}
                    </p>
                  </div>
                  {!a.ackAt && (
                    <button
                      onClick={() => updateHistory(a.id, { ackAt: new Date().toISOString() })}
                      className="inline-flex h-7 items-center gap-1 rounded-full border border-emerald-core/60 bg-emerald-core/15 px-2 text-[10px] text-pearl"
                    >
                      <Check className="h-3 w-3" /> Ack
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="rounded-lg border border-gold/15 bg-card p-3 text-[12px]">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-pearl">dm-media rejection feed ({dmMediaLogs.length})</h2>
            <button onClick={() => void load()} className="text-[10px] text-mist hover:text-pearl">
              Refresh
            </button>
          </div>
          <ul className="space-y-1.5">
            {dmMediaLogs.length === 0 && (
              <li className="text-mist">No dm-media storage/RLS rejections logged.</li>
            )}
            {dmMediaLogs.slice(0, 8).map((row) => (
              <li
                key={row.id}
                className="rounded-md border border-red-500/30 bg-red-500/5 px-2 py-1.5"
              >
                <p className="font-mono text-[10px] text-red-200">
                  rule {contextValue(row, "rule", "unknown_rule")} · policy{" "}
                  {contextValue(row, "policy", contextValue(row, "failingPolicy", "storage_rls"))} ·{" "}
                  {contextValue(row, "operation", "op")}
                </p>
                <p className="truncate text-mist">
                  user {contextValue(row, "userId", row.user_id ?? "—")} · path{" "}
                  {contextValue(row, "path")}
                </p>
                <p className="font-mono text-[10px] text-mist">
                  request {contextValue(row, "requestId", contextValue(row, "request_id"))}
                </p>
                <p className="text-[10px] text-mist">
                  {new Date(row.last_seen_at).toLocaleString()} · {row.occurrences}× · {row.message}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-2 rounded-lg border border-gold/15 bg-card p-3 text-[12px]">
          <h2 className="text-pearl">Simulate dm-media upload/read</h2>
          <div className="flex gap-2">
            <input
              value={simPath}
              onChange={(e) => setSimPath(e.target.value)}
              placeholder="{threadId}/{senderId}/{fileName}"
              className="flex-1 rounded-md border border-gold/20 bg-onyx px-2 py-1.5 font-mono text-[11px] text-pearl placeholder:text-mist/60 focus:outline-none"
            />
            <button
              onClick={() => void runSimulation()}
              className="rounded-full border border-emerald-core/60 bg-emerald-core/15 px-3 py-1 text-pearl"
            >
              Run
            </button>
          </div>
          {simResults.length > 0 && (
            <ul className="grid gap-1 md:grid-cols-2">
              {simResults.map((r) => (
                <li
                  key={`${r.role}-${r.operation}`}
                  className={cn(
                    "rounded-md border px-2 py-1.5",
                    r.outcome === "pass"
                      ? "border-emerald-core/40 bg-emerald-core/10"
                      : "border-red-500/40 bg-red-500/5",
                  )}
                >
                  <span className="font-semibold">
                    {r.role} {r.operation}: {r.allowed ? "ALLOW" : "BLOCK"} · expected{" "}
                    {r.expectedAllowed ? "ALLOW" : "BLOCK"} · {r.outcome.toUpperCase()}
                  </span>
                  <br />
                  <span className="text-mist">
                    {r.rule} — {r.reason}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <div className="flex flex-wrap gap-2">
          {(["all", "failures", "dm", "realtime"] as Filter[]).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={cn(
                "rounded-full border px-3 py-1 text-[11px] capitalize transition",
                filter === f
                  ? "border-emerald-core/60 bg-emerald-core/15 text-pearl"
                  : "border-gold/20 bg-card text-mist hover:text-pearl",
              )}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-full border border-gold/20 bg-card px-3 py-1.5">
          <Search className="h-4 w-4 text-mist" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by event, email, IP, error…"
            className="flex-1 bg-transparent text-[13px] text-pearl placeholder:text-mist focus:outline-none"
          />
        </div>

        {error && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-[12px] text-red-200">
            {error}
          </p>
        )}

        <ul className="space-y-2">
          {filtered.length === 0 && !loading && (
            <li className="rounded-lg border border-gold/15 bg-card p-4 text-center text-[12px] text-mist">
              No events match these filters.
            </li>
          )}
          {filtered.map((e) => (
            <li
              key={e.id}
              className={cn(
                "rounded-lg border bg-card p-3 text-[12px]",
                e.error_code ? "border-red-500/40" : "border-gold/15",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="font-semibold text-pearl">{e.event}</span>
                <time className="shrink-0 text-[10px] text-mist">
                  {new Date(e.created_at).toLocaleString()}
                </time>
              </div>
              {e.error_code && (
                <p className="mt-1 text-red-300">
                  <span className="font-mono">{e.error_code}</span>
                  {e.error_message ? <> — {e.error_message}</> : null}
                </p>
              )}
              <p className="mt-1 text-mist">
                {e.email ?? "—"} · <span className="font-mono">{e.ip ?? "—"}</span>
              </p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function NumField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <label className="space-y-1">
      <span className="text-mist">{label}</span>
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full rounded-md border border-gold/20 bg-onyx px-2 py-1.5 text-pearl tabular-nums focus:outline-none focus:border-emerald-core/60"
      />
    </label>
  );
}
