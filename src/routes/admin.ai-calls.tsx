/**
 * Admin · AI Confirm Calls
 *
 * Searchable, filterable, sortable audit feed for every ai_call.* event in
 * admin_audit_log, plus a synthetic-session dry-run simulator that shows
 * the exact decision the live pipeline would take (call / skip + reason)
 * without touching Bland or session_call_attempts.
 */
import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Loader2,
  Search,
  RefreshCw,
  Plus,
  Trash2,
  Wand2,
  Download,
  Copy,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { requireAdminSession } from "@/lib/admin-guard";
import { listAiCallAudits, simulateAiConfirm } from "@/lib/ai-call-admin.functions";
import {
  getAiCallConfig,
  updateAiCallConfig,
  placeAdminTestCall,
  getAdminTestCall,
  getAiCallsFlagStatus,
  listRecentAiCalls,
  previewCallScript,
  type AiCallConfig,
} from "@/lib/bland-calls.functions";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";

export const Route = createFileRoute("/admin/ai-calls")({
  beforeLoad: ({ location }) => requireAdminSession("/admin/ai-calls", location.pathname),
  head: () => ({
    meta: [
      { title: "AI Confirm Calls · ILWIR Admin" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AiCallsAdminScreen,
});

type AuditRow = {
  id: string;
  created_at: string;
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  resource_id: string | null;
  metadata: Record<string, any> | null;
  actor: { display_name?: string | null; username?: string | null } | null;
};

const ACTIONS = [
  { value: "any", label: "Any action" },
  { value: "ai_call.trigger.manual", label: "Manual trigger" },
  { value: "ai_call.trigger.auto", label: "Auto trigger" },
  { value: "ai_call.placed", label: "Placed" },
  { value: "ai_call.skipped", label: "Skipped" },
  { value: "ai_call.webhook", label: "Webhook outcome" },
  { value: "ai_call.toggle", label: "Toggle" },
] as const;

const WEBHOOK_STATUSES = [
  { value: "any", label: "Any status" },
  { value: "answered", label: "Answered" },
  { value: "no_answer", label: "No answer" },
  { value: "voicemail", label: "Voicemail" },
  { value: "failed", label: "Failed" },
] as const;

function AiCallsAdminScreen() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-6">
      <header className="space-y-1">
        <h1 className="font-display text-2xl font-bold text-pearl">AI Confirm Calls</h1>
        <p className="text-sm text-mist">
          Global kill switch lives at{" "}
          <a href="/admin/features" className="underline">
            /admin/features
          </a>{" "}
          (the <span className="font-mono">ai_calls</span> flag). Test to yourself before enabling
          for hosts.
        </p>
      </header>
      <AdminSurfaceGuide routePattern="/admin/ai-calls" />
      <FlagStatusBanner />
      <AiCallConfigPanel />
      <AiCallTestPanel />
      <AiCallHistoryPanel />
      <SimulatePanel />
      <AuditPanel />
    </div>
  );
}

/* ─────────── Live flag status banner + cron truth ─────────── */

function FlagStatusBanner() {
  const load = useServerFn(getAiCallsFlagStatus);
  const [state, setState] = useState<{
    enabled: boolean;
    updated_at: string | null;
    cron_will_skip: boolean;
    cron_branch: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = () => {
    setLoading(true);
    load()
      .then((s: any) => setState(s))
      .catch(() => setState(null))
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    refresh();
    // Live poll every 15s so admins see flag flips without reloading.
    const iv = setInterval(refresh, 15_000);
    const onVis = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading && !state) {
    return (
      <div className="rounded-2xl border border-pearl/10 bg-onyx/40 px-4 py-3 text-sm text-mist">
        <Loader2 className="mr-2 inline h-4 w-4 animate-spin" />
        Checking global <span className="font-mono">ai_calls</span> flag…
      </div>
    );
  }
  if (!state) return null;

  const on = state.enabled;
  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-2xl border p-4 ${
        on
          ? "border-emerald-500/40 bg-emerald-500/[0.06]"
          : "border-amber-500/40 bg-amber-500/[0.06]"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full ${
                on ? "bg-emerald-400" : "bg-amber-400"
              }`}
              aria-hidden
            />
            <span className="font-display text-sm font-bold text-pearl">
              ai_calls flag: {on ? "ON" : "OFF"}
            </span>
          </div>
          <p className="mt-1 text-[12px] text-mist">
            {on
              ? "Hosts can trigger AI calls; the T-30m cron will place calls for enabled sessions."
              : "Host panel is hidden and the T-30m cron branch is being skipped."}{" "}
            <span className="font-mono">{state.cron_branch}</span>
            {state.updated_at && <> · updated {new Date(state.updated_at).toLocaleString()}</>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/admin/features"
            className="rounded-full border border-pearl/20 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.15em] text-pearl hover:bg-pearl/5"
          >
            {on ? "Disable" : "Enable"} in flags
          </a>
          <button
            type="button"
            onClick={refresh}
            className="rounded-full border border-pearl/20 px-2 py-1 text-[11px] text-mist hover:bg-pearl/5"
            aria-label="Refresh flag status"
          >
            <RefreshCw className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─────────── Recent AI call history (tests + real attempts) ─────────── */

type HistoryRow = {
  id: string;
  kind: "test" | "session";
  created_at: string;
  status: string | null;
  answer: string | null;
  bland_call_id: string | null;
  subject: string;
  detail: string;
  raw: Record<string, any>;
};

const HISTORY_OUTCOMES = [
  { value: "any", label: "Any outcome" },
  { value: "answered", label: "Answered" },
  { value: "no_answer", label: "No answer" },
  { value: "voicemail", label: "Voicemail" },
  { value: "failed", label: "Failed" },
  { value: "calling", label: "Calling / in-flight" },
];

function AiCallHistoryPanel() {
  const load = useServerFn(listRecentAiCalls);
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [scriptTemplate, setScriptTemplate] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "test" | "session">("all");
  const [outcome, setOutcome] = useState<string>("any");
  const [q, setQ] = useState("");
  const [detail, setDetail] = useState<HistoryRow | null>(null);

  const refresh = () => {
    setLoading(true);
    setErr(null);
    load()
      .then((r: any) => {
        setRows((r?.rows ?? []) as HistoryRow[]);
        setScriptTemplate(r?.script_template ?? "");
      })
      .catch((e: any) => {
        const msg = e?.message ?? "Couldn't load history";
        setErr(msg);
        toast.error(msg);
      })
      .finally(() => setLoading(false));
  };
  useEffect(() => {
    refresh();
    // Poll every 20s so new rows appear without a manual refresh.
    const iv = setInterval(refresh, 20_000);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (filter !== "all" && r.kind !== filter) return false;
      if (outcome !== "any" && (r.status ?? "calling") !== outcome) return false;
      if (!needle) return true;
      const hay =
        `${r.subject} ${r.detail} ${r.bland_call_id ?? ""} ${r.status ?? ""} ${r.answer ?? ""}`.toLowerCase();
      return hay.includes(needle);
    });
  }, [rows, filter, outcome, q]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle>Recent AI call history</CardTitle>
            <CardDescription>
              Last 100 rows across placed, skipped, and self-test calls — auto-refreshes every 20s.
              Filter by kind / outcome / Bland ID, then click any row for the full payload + script
              + transcript.
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
              {loading ? (
                <Loader2 className="mr-1 h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="mr-1 h-3 w-3" />
              )}{" "}
              Refresh
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-2 md:grid-cols-[1fr_160px_160px]">
          <Input
            placeholder="Search subject, Bland call ID, status, answer…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Select value={filter} onValueChange={(v: any) => setFilter(v)}>
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All calls</SelectItem>
              <SelectItem value="session">Session only</SelectItem>
              <SelectItem value="test">Test only</SelectItem>
            </SelectContent>
          </Select>
          <Select value={outcome} onValueChange={setOutcome}>
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HISTORY_OUTCOMES.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {err && (
          <p role="alert" className="rounded-md bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {err}
          </p>
        )}
        {loading && rows.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-mist">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : filtered.length === 0 ? (
          <p className="text-sm text-mist">
            {rows.length === 0 ? "No calls yet." : "No calls match these filters."}
          </p>
        ) : (
          <div className="max-h-[420px] overflow-auto">
            <table className="w-full text-left text-[12px]">
              <thead className="sticky top-0 bg-onyx/70 text-[11px] uppercase tracking-[0.15em] text-mist">
                <tr>
                  <th className="px-2 py-2">When</th>
                  <th className="px-2 py-2">Kind</th>
                  <th className="px-2 py-2">Subject</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Answer</th>
                  <th className="px-2 py-2">Bland ID</th>
                  <th className="px-2 py-2">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-pearl/5">
                {filtered.map((r) => (
                  <tr
                    key={`${r.kind}-${r.id}`}
                    className="align-top cursor-pointer hover:bg-pearl/[0.03] focus:bg-pearl/[0.06] outline-none"
                    tabIndex={0}
                    onClick={() => setDetail(r)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setDetail(r);
                      }
                    }}
                    aria-label={`Open details for ${r.subject}`}
                  >
                    <td className="px-2 py-2 whitespace-nowrap text-mist">
                      {new Date(r.created_at).toLocaleString()}
                    </td>
                    <td className="px-2 py-2">
                      <Badge variant={r.kind === "test" ? "outline" : "secondary"}>{r.kind}</Badge>
                    </td>
                    <td className="px-2 py-2 text-pearl">{r.subject}</td>
                    <td className="px-2 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          r.status === "answered"
                            ? "bg-emerald-500/15 text-muted-foreground"
                            : r.status === "failed"
                              ? "bg-rose-500/15 text-rose-200"
                              : "bg-pearl/10 text-mist"
                        }`}
                      >
                        {r.status ?? "—"}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-mist">{r.answer ?? "—"}</td>
                    <td className="px-2 py-2 font-mono text-[11px] text-mist">
                      {r.bland_call_id ?? "—"}
                    </td>
                    <td className="px-2 py-2 text-mist">{r.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
      <HistoryDetailDialog
        row={detail}
        scriptTemplate={scriptTemplate}
        onClose={() => setDetail(null)}
      />
    </Card>
  );
}

function HistoryDetailDialog({
  row,
  scriptTemplate,
  onClose,
}: {
  row: HistoryRow | null;
  scriptTemplate: string;
  onClose: () => void;
}) {
  const json = row ? JSON.stringify(row.raw ?? {}, null, 2) : "";
  const transcript = (row?.raw?.transcript as string) ?? "";
  const summary = (row?.raw?.summary as string) ?? "";
  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied.`);
    } catch {
      toast.error(`Couldn't copy ${label.toLowerCase()}.`);
    }
  };
  return (
    <Dialog open={!!row} onOpenChange={(o) => (!o ? onClose() : null)}>
      <DialogContent className="max-h-[85vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {row ? (
              <Badge variant={row.kind === "test" ? "outline" : "secondary"}>{row.kind}</Badge>
            ) : null}
            <span>{row?.subject ?? "Call detail"}</span>
          </DialogTitle>
          <DialogDescription>
            {row ? new Date(row.created_at).toLocaleString() : ""}
            {row?.bland_call_id ? (
              <>
                {" "}
                · <span className="font-mono">{row.bland_call_id}</span>
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>
        {row && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge>Status: {row.status ?? "—"}</Badge>
              {row.answer ? <Badge>Answer: {row.answer}</Badge> : null}
              {row.raw?.duration_seconds != null ? (
                <Badge>Duration: {row.raw.duration_seconds}s</Badge>
              ) : null}
              {row.raw?.try_number ? <Badge>Try: {row.raw.try_number}/3</Badge> : null}
            </div>
            {summary && (
              <div>
                <div className="mb-1 text-[10px] uppercase tracking-wide text-mist">Summary</div>
                <p className="rounded bg-pearl/[0.04] p-2 text-[12px] text-pearl">{summary}</p>
              </div>
            )}
            {transcript && (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wide text-mist">Transcript</span>
                  <Button size="sm" variant="ghost" onClick={() => copy(transcript, "Transcript")}>
                    <Copy className="mr-1 h-3 w-3" /> Copy
                  </Button>
                </div>
                <pre className="max-h-64 overflow-auto rounded bg-onyx/60 p-2 text-[11px] text-mist whitespace-pre-wrap">
                  {transcript}
                </pre>
              </div>
            )}
            {scriptTemplate && (
              <div>
                <div className="mb-1 text-[10px] uppercase tracking-wide text-mist">
                  Script template (live config)
                </div>
                <pre className="max-h-40 overflow-auto rounded bg-onyx/60 p-2 text-[11px] text-mist whitespace-pre-wrap">
                  {scriptTemplate}
                </pre>
              </div>
            )}
            {row.raw?.error ? (
              <p className="rounded-md bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {String(row.raw.error)}
              </p>
            ) : null}
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wide text-mist">Full payload</span>
                <Button size="sm" variant="ghost" onClick={() => copy(json, "Payload")}>
                  <Copy className="mr-1 h-3 w-3" /> Copy JSON
                </Button>
              </div>
              <pre className="max-h-72 overflow-auto rounded bg-pearl/[0.04] p-3 text-[11px] font-mono text-pearl">
                {json}
              </pre>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ─────────── Config panel (voice + script + marketing line) ─────────── */

const VOICE_OPTIONS = [
  { value: "maya", label: "Maya — warm female (default)" },
  { value: "matt", label: "Matt — warm male" },
  { value: "june", label: "June — bright female" },
  { value: "ryan", label: "Ryan — calm male" },
  { value: "nat", label: "Nat — neutral" },
];

function AiCallConfigPanel() {
  const load = useServerFn(getAiCallConfig);
  const save = useServerFn(updateAiCallConfig);
  const [voice, setVoice] = useState("maya");
  const [script, setScript] = useState("");
  const [marketing, setMarketing] = useState("");
  const [marketingOn, setMarketingOn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    load()
      .then((cfg: any) => {
        setVoice(cfg.voice);
        setScript(cfg.script_template);
        setMarketing(cfg.marketing_line ?? "");
        setMarketingOn(!!cfg.marketing_enabled);
      })
      .catch((e: any) => toast.error(e?.message ?? "Couldn't load config"))
      .finally(() => setLoading(false));
  }, [load]);

  const onSave = async () => {
    if (script.length < 20) return toast.error("Script must be at least 20 characters.");
    if (marketing.length > 140) return toast.error("Marketing line must be ≤ 140 chars.");
    setSaving(true);
    try {
      await save({
        data: {
          voice,
          script_template: script,
          marketing_line: marketing,
          marketing_enabled: marketingOn,
        },
      });
      toast.success("AI Call config saved. Applies to test + production calls.");
    } catch (e: any) {
      toast.error(e?.message ?? "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wand2 className="h-4 w-4" /> AI Call settings
        </CardTitle>
        <CardDescription>
          Voice, confirmation script and optional marketing line. One source of truth for both
          self-test calls and production reminders. Placeholders:
          <span className="font-mono"> {"{playerName} {sport} {time} {venue}"}</span>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-mist">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading config…
          </div>
        ) : (
          <>
            <div className="grid gap-2 md:grid-cols-[220px_1fr]">
              <Label>Voice</Label>
              <Select value={voice} onValueChange={setVoice}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VOICE_OPTIONS.map((v) => (
                    <SelectItem key={v.value} value={v.value}>
                      {v.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Script template</Label>
              <Textarea
                rows={5}
                value={script}
                onChange={(e) => setScript(e.target.value)}
                className="font-mono text-xs"
              />
              <p className="text-[11px] text-mist">
                Keep the &lbrace;placeholders&rbrace; intact. Aim for a warm, ≤ 45s call.
              </p>
            </div>
            <div className="space-y-2 rounded-lg border border-pearl/10 bg-pearl/[0.02] p-3">
              <div className="flex items-center justify-between">
                <Label htmlFor="mk-on">Optional marketing line (spoken after confirm)</Label>
                <Switch id="mk-on" checked={marketingOn} onCheckedChange={setMarketingOn} />
              </div>
              <Input
                value={marketing}
                onChange={(e) => setMarketing(e.target.value.slice(0, 140))}
                placeholder='e.g. "By the way — ILWIR Pro unlocks golden week. Check the app."'
                maxLength={140}
                disabled={!marketingOn}
              />
              <p className="text-[11px] text-mist">
                {marketing.length}/140 chars · one short line only, appended to the end of the call.
              </p>
            </div>

            <ScriptPreviewBlock
              config={{
                voice,
                script_template: script,
                marketing_line: marketing,
                marketing_enabled: marketingOn,
              }}
            />

            <div className="flex justify-end">
              <Button onClick={onSave} disabled={saving}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save config
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/* ─────────── Script preview (exact text Bland will speak) ─────────── */

const PREVIEW_PLACEHOLDERS = {
  playerName: "Ahmad",
  sport: "football",
  time: "9:00 PM",
  venue: "Padang Merbok",
};

function ScriptPreviewBlock({ config }: { config: AiCallConfig }) {
  const [preview, setPreview] = useState<{ raw: string; rendered: string }>({
    raw: "",
    rendered: "",
  });
  useEffect(() => {
    try {
      const rendered = previewCallScript(config, PREVIEW_PLACEHOLDERS);
      setPreview({ raw: config.script_template, rendered });
    } catch {
      /* noop */
    }
  }, [config.script_template, config.voice, config.marketing_enabled, config.marketing_line]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(preview.rendered);
      toast.success("Rendered script copied.");
    } catch {
      toast.error("Copy failed.");
    }
  };

  return (
    <div className="space-y-2 rounded-lg border border-emerald-500/25 bg-emerald-500/[0.04] p-3">
      <div className="flex items-center justify-between">
        <Label className="text-muted-foreground">Live script preview</Label>
        <Button variant="outline" size="sm" onClick={copy}>
          <Copy className="mr-1 h-3 w-3" /> Copy
        </Button>
      </div>
      <p className="text-[11px] text-mist">
        Voice: <span className="font-mono">{config.voice}</span> · placeholders filled with{" "}
        <span className="font-mono">
          {PREVIEW_PLACEHOLDERS.playerName} / {PREVIEW_PLACEHOLDERS.sport} /{" "}
          {PREVIEW_PLACEHOLDERS.time} / {PREVIEW_PLACEHOLDERS.venue}
        </span>
      </p>
      <div className="grid gap-2 md:grid-cols-2">
        <div>
          <div className="mb-1 text-[10px] uppercase tracking-[0.15em] text-mist">Template</div>
          <pre className="max-h-40 overflow-auto rounded bg-onyx/60 p-2 text-[11px] text-mist whitespace-pre-wrap">
            {preview.raw}
          </pre>
        </div>
        <div>
          <div className="mb-1 text-[10px] uppercase tracking-[0.15em] text-muted-foreground">
            What Bland will speak
          </div>
          <pre className="max-h-40 overflow-auto rounded bg-onyx/60 p-2 text-[11px] text-pearl whitespace-pre-wrap">
            {preview.rendered}
          </pre>
        </div>
      </div>
    </div>
  );
}

function AiCallTestPanel() {
  const place = useServerFn(placeAdminTestCall);
  const load = useServerFn(getAdminTestCall);
  const cfgLoad = useServerFn(getAiCallConfig);
  const [phone, setPhone] = useState("");
  const [voice, setVoice] = useState("maya");
  const [playerName, setPlayerName] = useState("brother");
  const [sport, setSport] = useState("football");
  const [time, setTime] = useState("9:00 PM");
  const [venue, setVenue] = useState("your usual pitch");
  const [placing, setPlacing] = useState(false);
  const [testId, setTestId] = useState<string | null>(null);
  const [result, setResult] = useState<any>(null);
  const [polling, setPolling] = useState(false);

  useEffect(() => {
    cfgLoad()
      .then((cfg: any) => setVoice(cfg.voice))
      .catch(() => {});
    // Prefill phone via get_my_phone.
    (async () => {
      try {
        const mod = await import("@/integrations/supabase/client");
        const { data } = await mod.supabase.rpc("get_my_phone");
        if (data && typeof data === "string") setPhone(data);
      } catch {
        /* ignore */
      }
    })();
  }, [cfgLoad]);

  useEffect(() => {
    if (!testId) return;
    setPolling(true);
    const iv = setInterval(async () => {
      try {
        const r = await load({ data: { test_id: testId } });
        setResult(r);
        if (
          r &&
          (r.status === "answered" ||
            r.status === "voicemail" ||
            r.status === "no_answer" ||
            r.status === "failed")
        ) {
          clearInterval(iv);
          setPolling(false);
        }
      } catch {
        /* keep polling */
      }
    }, 4000);
    return () => {
      clearInterval(iv);
      setPolling(false);
    };
  }, [testId, load]);

  const onPlace = async () => {
    setPlacing(true);
    setResult(null);
    setTestId(null);
    try {
      const res = await place({
        data: { phone, voice, player_name: playerName, sport, time, venue },
      });
      setTestId(res.test_id);
      toast.success("Test call placed. You'll receive it shortly.");
    } catch (e: any) {
      toast.error(e?.message ?? "Test call failed");
    } finally {
      setPlacing(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PhoneIconWrap /> Test call (to yourself)
        </CardTitle>
        <CardDescription>
          Places a REAL Bland call using the production script + selected voice. Test mode isolates
          the outcome — no session RSVP is ever touched. Only your own verified profile number can be called. Capped at 5 tests / 24h per admin.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <Label>Your verified profile phone (E.164)</Label>
            <Input value={phone} readOnly placeholder="Verify your number in Profile first" aria-label="Your own verified phone number" />
          </div>
          <div>
            <Label>Voice override</Label>
            <Select value={voice} onValueChange={setVoice}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VOICE_OPTIONS.map((v) => (
                  <SelectItem key={v.value} value={v.value}>
                    {v.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Player name</Label>
            <Input value={playerName} onChange={(e) => setPlayerName(e.target.value)} />
          </div>
          <div>
            <Label>Sport</Label>
            <Input value={sport} onChange={(e) => setSport(e.target.value)} />
          </div>
          <div>
            <Label>Time</Label>
            <Input value={time} onChange={(e) => setTime(e.target.value)} />
          </div>
          <div>
            <Label>Venue</Label>
            <Input value={venue} onChange={(e) => setVenue(e.target.value)} />
          </div>
        </div>
        <div className="flex justify-end">
          <Button onClick={onPlace} disabled={placing || !phone.trim()}>
            {placing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Place test call
          </Button>
        </div>

        {(testId || result) && (
          <div className="mt-2 rounded-lg border border-pearl/10 bg-pearl/[0.03] p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge>Status: {result?.status ?? "calling"}</Badge>
              {result?.answer && <Badge>Answer: {result.answer}</Badge>}
              {result?.duration_seconds != null && (
                <Badge>Duration: {result.duration_seconds}s</Badge>
              )}
              {(result?.bland_call_id || testId) && (
                <span className="font-mono text-[11px] text-mist">
                  bland: {result?.bland_call_id ?? "—"} · test: {testId ?? "—"}
                </span>
              )}
              {polling && <span className="text-[11px] text-mist">Polling for outcome…</span>}
            </div>
            {result?.summary && <p className="mt-2 text-[12px] text-pearl">{result.summary}</p>}
            {result?.transcript && (
              <pre className="mt-2 max-h-64 overflow-auto rounded bg-onyx/60 p-2 text-[11px] text-mist">
                {result.transcript}
              </pre>
            )}
            {result?.error && (
              <p className="mt-2 text-[12px] text-rose-300">Error: {result.error}</p>
            )}
            {(result?.transcript || result?.summary) && (
              <TestExportButtons result={result} testId={testId} />
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function PhoneIconWrap() {
  return (
    <span aria-hidden>
      <Wand2 className="h-4 w-4" />
    </span>
  );
}

function TestExportButtons({ result, testId }: { result: any; testId: string | null }) {
  const [busy, setBusy] = useState<"json" | "txt" | "copy" | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const run = async (kind: "json" | "txt") => {
    setBusy(kind);
    setLastError(null);
    try {
      await downloadTestArtifact(result, testId, kind);
    } catch (e: any) {
      const msg = e?.message ?? `Couldn't download ${kind.toUpperCase()} — try again.`;
      setLastError(msg);
      toast.error(msg);
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    setBusy("copy");
    setLastError(null);
    try {
      const text = result?.transcript ?? result?.summary ?? "";
      if (!text) throw new Error("Nothing to copy yet.");
      await navigator.clipboard.writeText(text);
      toast.success("Transcript copied.");
    } catch (e: any) {
      const msg = e?.message ?? "Copy failed — check clipboard permissions.";
      setLastError(msg);
      toast.error(msg);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => run("json")} disabled={busy !== null}>
          {busy === "json" ? (
            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
          ) : (
            <Download className="mr-1 h-3 w-3" />
          )}
          Download JSON
        </Button>
        <Button variant="outline" size="sm" onClick={() => run("txt")} disabled={busy !== null}>
          {busy === "txt" ? (
            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
          ) : (
            <Download className="mr-1 h-3 w-3" />
          )}
          Download transcript (.txt)
        </Button>
        <Button variant="outline" size="sm" onClick={copy} disabled={busy !== null}>
          {busy === "copy" ? (
            <Loader2 className="mr-1 h-3 w-3 animate-spin" />
          ) : (
            <Copy className="mr-1 h-3 w-3" />
          )}
          Copy transcript
        </Button>
      </div>
      {lastError && (
        <p role="alert" className="text-[11px] text-rose-300">
          {lastError}
        </p>
      )}
    </div>
  );
}

function downloadTestArtifact(result: any, testId: string | null, kind: "json" | "txt") {
  if (!result) {
    throw new Error("Nothing to export yet — wait for Bland to return the transcript.");
  }
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const idPart = (result?.bland_call_id ?? testId ?? "unknown").slice(0, 12);
  const fname = `ilwir-ai-call-${idPart}-${ts}.${kind}`;
  let body = "";
  let mime = "";
  if (kind === "json") {
    body = JSON.stringify(
      {
        exported_at: new Date().toISOString(),
        test_id: testId,
        bland_call_id: result?.bland_call_id ?? null,
        status: result?.status ?? null,
        answer: result?.answer ?? null,
        duration_seconds: result?.duration_seconds ?? null,
        voice: result?.voice ?? null,
        summary: result?.summary ?? null,
        transcript: result?.transcript ?? null,
        error: result?.error ?? null,
      },
      null,
      2,
    );
    mime = "application/json";
  } else {
    body = [
      `ILWIR AI Confirm Call — test transcript`,
      `Exported: ${new Date().toISOString()}`,
      `Test ID: ${testId ?? "—"}`,
      `Bland call ID: ${result?.bland_call_id ?? "—"}`,
      `Status: ${result?.status ?? "—"} · Answer: ${result?.answer ?? "—"} · Duration: ${result?.duration_seconds ?? "—"}s`,
      "",
      `--- Summary ---`,
      result?.summary ?? "(no summary)",
      "",
      `--- Transcript ---`,
      result?.transcript ?? "(no transcript)",
    ].join("\n");
    mime = "text/plain";
  }
  const blob = new Blob([body], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fname;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast.success(`Downloaded ${fname}`);
}

/* ───────────────────────── Audit panel ───────────────────────── */

function AuditPanel() {
  const load = useServerFn(listAiCallAudits);
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [userId, setUserId] = useState("");
  const [actorId, setActorId] = useState("");
  const [blandCallId, setBlandCallId] = useState("");
  const [action, setAction] = useState<string>("any");
  const [whStatus, setWhStatus] = useState<string>("any");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const [fromLocal, setFromLocal] = useState(""); // datetime-local string
  const [toLocal, setToLocal] = useState("");
  const [page, setPage] = useState(0);
  const [detailRow, setDetailRow] = useState<AuditRow | null>(null);
  const [exporting, setExporting] = useState(false);
  const PAGE_SIZE = 50;

  const buildFilters = () => ({
    q: q.trim() || undefined,
    session_id: isUuid(sessionId) ? sessionId : undefined,
    user_id: isUuid(userId) ? userId : undefined,
    actor_id: isUuid(actorId) ? actorId : undefined,
    bland_call_id: blandCallId.trim() || undefined,
    action: action !== "any" ? (action as any) : undefined,
    webhook_status: whStatus !== "any" ? whStatus : undefined,
    from_iso: fromLocal ? new Date(fromLocal).toISOString() : undefined,
    to_iso: toLocal ? new Date(toLocal).toISOString() : undefined,
    sort,
  });

  const refresh = async (pageOverride?: number) => {
    setLoading(true);
    setError(null);
    const p = pageOverride ?? page;
    try {
      const res = await load({
        data: { ...buildFilters(), limit: PAGE_SIZE, offset: p * PAGE_SIZE },
      });
      setRows(res.rows as AuditRow[]);
      setTotal(res.total);
    } catch (e: any) {
      setError(e?.message ?? "Couldn't load audit log.");
    } finally {
      setLoading(false);
    }
  };

  const applyFilters = () => {
    setPage(0);
    void refresh(0);
  };

  const rowsToCsv = (data: AuditRow[]) => {
    const headers = [
      "created_at",
      "action",
      "actor_id",
      "actor_email",
      "actor_name",
      "session_id",
      "user_id",
      "bland_call_id",
      "status",
      "answer",
      "try_number",
      "error",
      "metadata_json",
    ];
    const esc = (v: any) => {
      if (v === null || v === undefined) return "";
      let s = String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      s = s.replace(/"/g, '""');
      return /[",\n]/.test(s) ? `"${s}"` : s;
    };
    const lines = [headers.join(",")];
    for (const r of data) {
      const m = r.metadata ?? {};
      lines.push(
        [
          r.created_at,
          r.action,
          r.actor_id ?? "",
          r.actor_email ?? "",
          r.actor?.display_name ?? "",
          (m.session_id as string) ?? r.resource_id ?? "",
          (m.user_id as string) ?? "",
          (m.bland_call_id as string) ?? "",
          (m.status as string) ?? "",
          (m.answer as string) ?? "",
          m.try_number ?? "",
          m.error ?? "",
          JSON.stringify(m),
        ]
          .map(esc)
          .join(","),
      );
    }
    return lines.join("\n");
  };

  const downloadCsv = (csv: string, count: number) => {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ai-call-audit-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${count} rows`);
  };

  const exportAllCsv = async () => {
    setExporting(true);
    try {
      const PAGE = 500;
      const all: AuditRow[] = [];
      let offset = 0;
      let totalCount = Infinity;
      while (offset < totalCount && all.length < 10000) {
        const res = await load({
          data: { ...buildFilters(), limit: PAGE, offset },
        });
        all.push(...(res.rows as AuditRow[]));
        totalCount = res.total ?? all.length;
        if (!res.rows || res.rows.length < PAGE) break;
        offset += PAGE;
      }
      downloadCsv(rowsToCsv(all), all.length);
    } catch (e: any) {
      toast.error(e?.message ?? "Export failed");
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    void refresh(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Search className="h-4 w-4" /> Audit log
        </CardTitle>
        <CardDescription>
          {total} event{total === 1 ? "" : "s"} match your filters. Sorted by{" "}
          {sort === "newest" ? "newest first" : "oldest first"}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-3">
          <Input
            placeholder="Search email / session / user / bland call id…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") applyFilters();
            }}
          />
          <Input
            placeholder="Session ID (UUID)"
            value={sessionId}
            onChange={(e) => setSessionId(e.target.value)}
            aria-invalid={!!sessionId && !isUuid(sessionId)}
          />
          <Input
            placeholder="Player user ID (UUID)"
            value={userId}
            onChange={(e) => setUserId(e.target.value)}
            aria-invalid={!!userId && !isUuid(userId)}
          />
          <Input
            placeholder="Actor ID (UUID)"
            value={actorId}
            onChange={(e) => setActorId(e.target.value)}
            aria-invalid={!!actorId && !isUuid(actorId)}
          />
          <Input
            placeholder="Bland call ID"
            value={blandCallId}
            onChange={(e) => setBlandCallId(e.target.value)}
          />
          <Select value={action} onValueChange={setAction}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ACTIONS.map((a) => (
                <SelectItem key={a.value} value={a.value}>
                  {a.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={whStatus} onValueChange={setWhStatus}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {WEBHOOK_STATUSES.map((s) => (
                <SelectItem key={s.value} value={s.value}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={(v) => setSort(v as any)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="oldest">Oldest first</SelectItem>
            </SelectContent>
          </Select>
          <label className="flex flex-col text-[10px] uppercase tracking-wide text-mist">
            From
            <Input
              type="datetime-local"
              value={fromLocal}
              onChange={(e) => setFromLocal(e.target.value)}
            />
          </label>
          <label className="flex flex-col text-[10px] uppercase tracking-wide text-mist">
            To
            <Input
              type="datetime-local"
              value={toLocal}
              onChange={(e) => setToLocal(e.target.value)}
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={applyFilters} disabled={loading}>
            {loading ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="mr-2 h-4 w-4" />
            )}
            Apply filters
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setQ("");
              setSessionId("");
              setUserId("");
              setActorId("");
              setBlandCallId("");
              setAction("any");
              setWhStatus("any");
              setSort("newest");
              setFromLocal("");
              setToLocal("");
              setPage(0);
              setTimeout(() => void refresh(0), 0);
            }}
          >
            Reset
          </Button>
          <Button variant="outline" onClick={exportAllCsv} disabled={exporting || total === 0}>
            {exporting ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-2 h-4 w-4" />
            )}
            Export all matching ({total})
          </Button>
          <div className="ml-auto flex items-center gap-2 text-xs text-mist">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                const next = Math.max(0, page - 1);
                setPage(next);
                void refresh(next);
              }}
              disabled={loading || page === 0}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span>
              Page {page + 1} / {totalPages}
            </span>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => {
                const next = page + 1;
                if (next >= totalPages) return;
                setPage(next);
                void refresh(next);
              }}
              disabled={loading || page + 1 >= totalPages}
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-md bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
            {error}
          </p>
        )}

        <div className="overflow-x-auto rounded-lg border border-pearl/10">
          <table className="min-w-full text-left text-xs">
            <thead className="bg-pearl/[0.04] text-[10px] uppercase tracking-wide text-mist">
              <tr>
                <th className="px-3 py-2">When</th>
                <th className="px-3 py-2">Action</th>
                <th className="px-3 py-2">Actor</th>
                <th className="px-3 py-2">Session</th>
                <th className="px-3 py-2">Player</th>
                <th className="px-3 py-2">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-pearl/5">
              {rows.length === 0 && !loading ? (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-mist">
                    No events match these filters.
                  </td>
                </tr>
              ) : null}
              {rows.map((r) => {
                const meta = r.metadata ?? {};
                const sid = (meta.session_id as string) ?? r.resource_id ?? "";
                const uid = (meta.user_id as string) ?? "";
                const blandId = (meta.bland_call_id as string) ?? null;
                const status = (meta.status as string) ?? null;
                const answer = (meta.answer as string) ?? null;
                return (
                  <tr
                    key={r.id}
                    className="align-top cursor-pointer hover:bg-pearl/[0.03] focus:bg-pearl/[0.06] outline-none"
                    tabIndex={0}
                    onClick={() => setDetailRow(r)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setDetailRow(r);
                      }
                    }}
                  >
                    <td className="px-3 py-2 text-mist">
                      {new Date(r.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2">
                      <ActionBadge action={r.action} status={status} />
                    </td>
                    <td className="px-3 py-2 text-pearl">
                      {r.actor?.display_name ?? r.actor_email ?? r.actor_id?.slice(0, 8) ?? "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-mist">
                      {sid ? sid.slice(0, 8) + "…" : "—"}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-mist">
                      {uid ? uid.slice(0, 8) + "…" : "—"}
                    </td>
                    <td className="px-3 py-2 text-mist">
                      {answer && <span className="mr-2 text-pearl">answer: {answer}</span>}
                      {meta.try_number ? (
                        <span className="mr-2">try {meta.try_number}/3</span>
                      ) : null}
                      {meta.error ? (
                        <span className="mr-2 text-rose-300">
                          err: {String(meta.error).slice(0, 80)}
                        </span>
                      ) : null}
                      {blandId ? (
                        <span className="font-mono text-[10px] text-mist">
                          bland:{blandId.slice(0, 10)}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
      <AuditDetailDialog row={detailRow} onClose={() => setDetailRow(null)} />
    </Card>
  );
}

function AuditDetailDialog({ row, onClose }: { row: AuditRow | null; onClose: () => void }) {
  const meta = row?.metadata ?? {};
  const json = row ? JSON.stringify(row.metadata ?? {}, null, 2) : "";
  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(json);
      toast.success("Metadata copied");
    } catch {
      toast.error("Copy failed");
    }
  };
  return (
    <Dialog open={!!row} onOpenChange={(o) => (!o ? onClose() : null)}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {row ? (
              <ActionBadge action={row.action} status={(meta.status as string) ?? null} />
            ) : null}
            <span>Audit event</span>
          </DialogTitle>
          <DialogDescription>
            {row ? new Date(row.created_at).toLocaleString() : ""}
          </DialogDescription>
        </DialogHeader>
        {row && (
          <div className="space-y-4 text-sm">
            <dl className="grid grid-cols-3 gap-2 text-xs">
              <DT label="Actor">
                {row.actor?.display_name ?? row.actor_email ?? row.actor_id ?? "—"}
              </DT>
              <DT label="Session">
                <code className="font-mono text-[11px]">
                  {(meta.session_id as string) ?? row.resource_id ?? "—"}
                </code>
              </DT>
              <DT label="Player">
                <code className="font-mono text-[11px]">{(meta.user_id as string) ?? "—"}</code>
              </DT>
              <DT label="Bland call ID">
                <code className="font-mono text-[11px]">
                  {(meta.bland_call_id as string) ?? "—"}
                </code>
              </DT>
              <DT label="Try">{meta.try_number ? `${meta.try_number} / 3` : "—"}</DT>
              <DT label="Retry scheduled">{meta.retry_scheduled ? "yes" : "no"}</DT>
              <DT label="Webhook status">{(meta.status as string) ?? "—"}</DT>
              <DT label="Answer">{(meta.answer as string) ?? "—"}</DT>
              <DT label="Skip reason">
                {(meta.skip_reason as string) ?? (meta.reason as string) ?? "—"}
              </DT>
            </dl>
            {meta.error ? (
              <p className="rounded-md bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {String(meta.error)}
              </p>
            ) : null}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10px] uppercase tracking-wide text-mist">Full metadata</span>
                <Button size="sm" variant="ghost" onClick={copyJson}>
                  <Copy className="mr-1 h-3 w-3" /> Copy JSON
                </Button>
              </div>
              <pre className="max-h-72 overflow-auto rounded-md bg-pearl/[0.04] p-3 text-[11px] font-mono text-pearl">
                {json}
              </pre>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DT({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wide text-mist">{label}</dt>
      <dd className="text-pearl">{children}</dd>
    </div>
  );
}

function ActionBadge({ action, status }: { action: string; status: string | null }) {
  const map: Record<string, string> = {
    "ai_call.trigger.manual": "bg-amber-500/15 text-amber-200",
    "ai_call.trigger.auto": "bg-sky-500/15 text-foreground",
    "ai_call.placed": "bg-emerald-500/15 text-muted-foreground",
    "ai_call.skipped": "bg-mist/15 text-mist",
    "ai_call.webhook": "bg-purple-500/15 text-purple-200",
    "ai_call.toggle": "bg-pearl/10 text-pearl",
  };
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${map[action] ?? "bg-pearl/10 text-pearl"}`}
    >
      {action.replace("ai_call.", "")}
      {status ? ` · ${status}` : ""}
    </span>
  );
}

function isUuid(s: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}

/* ───────────────────────── Simulate panel ───────────────────────── */

type SimPlayer = {
  display_name: string;
  phone: string;
  rsvp_status: "pending" | "in" | "late" | "out";
  reconfirmed: boolean;
  allow_ai_calls: boolean;
  prior_tries: number;
};

function blankPlayer(): SimPlayer {
  return {
    display_name: "Player",
    phone: "012-345 6789",
    rsvp_status: "pending",
    reconfirmed: false,
    allow_ai_calls: true,
    prior_tries: 0,
  };
}

function SimulatePanel() {
  const sim = useServerFn(simulateAiConfirm);
  const [players, setPlayers] = useState<SimPlayer[]>([
    { ...blankPlayer(), display_name: "Yusuf" },
    { ...blankPlayer(), display_name: "Hakim", phone: "" },
    { ...blankPlayer(), display_name: "Faiz", rsvp_status: "in", reconfirmed: true },
  ]);
  const [placedAlready, setPlacedAlready] = useState(0);
  const [hasPro, setHasPro] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<any | null>(null);

  const run = async () => {
    setBusy(true);
    try {
      const res = await sim({
        data: { players, already_placed_in_session: placedAlready, host_has_pro: hasPro },
      });
      setResult(res);
      toast.success(
        `Dry-run: ${res.summary.will_call} would call · ${res.summary.will_skip} would skip`,
      );
    } catch (e: any) {
      toast.error(e?.message ?? "Simulation failed");
    } finally {
      setBusy(false);
    }
  };

  const update = (i: number, patch: Partial<SimPlayer>) => {
    setPlayers((arr) => arr.map((p, idx) => (idx === i ? { ...p, ...patch } : p)));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wand2 className="h-4 w-4" /> Simulate pending players
        </CardTitle>
        <CardDescription>
          Dry-run only — projects what would happen if these players hit the AI confirm pipeline. No
          Bland calls placed, no RSVP changes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <label className="flex items-center gap-2 text-sm text-mist">
            Already placed this session
            <Input
              type="number"
              min={0}
              max={20}
              className="w-20"
              value={placedAlready}
              onChange={(e) => setPlacedAlready(Math.max(0, Number(e.target.value) || 0))}
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-mist">
            <input type="checkbox" checked={hasPro} onChange={(e) => setHasPro(e.target.checked)} />
            Host has Pro+ (or trial)
          </label>
        </div>

        <div className="space-y-2">
          {players.map((p, i) => (
            <div
              key={i}
              className="grid gap-2 rounded-lg border border-pearl/10 bg-pearl/[0.02] p-3 md:grid-cols-[1.2fr_1.4fr_0.9fr_0.6fr_0.8fr_0.6fr_auto]"
            >
              <Input
                placeholder="Name"
                value={p.display_name}
                onChange={(e) => update(i, { display_name: e.target.value })}
              />
              <Input
                placeholder="+60 12-345 6789"
                value={p.phone}
                onChange={(e) => update(i, { phone: e.target.value })}
              />
              <Select
                value={p.rsvp_status}
                onValueChange={(v) => update(i, { rsvp_status: v as any })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">pending</SelectItem>
                  <SelectItem value="in">in</SelectItem>
                  <SelectItem value="late">late</SelectItem>
                  <SelectItem value="out">out</SelectItem>
                </SelectContent>
              </Select>
              <label className="flex items-center gap-1 text-[11px] text-mist">
                <input
                  type="checkbox"
                  checked={p.reconfirmed}
                  onChange={(e) => update(i, { reconfirmed: e.target.checked })}
                />
                reconf.
              </label>
              <label className="flex items-center gap-1 text-[11px] text-mist">
                <input
                  type="checkbox"
                  checked={p.allow_ai_calls}
                  onChange={(e) => update(i, { allow_ai_calls: e.target.checked })}
                />
                opt-in
              </label>
              <Input
                type="number"
                min={0}
                max={3}
                value={p.prior_tries}
                onChange={(e) =>
                  update(i, { prior_tries: Math.max(0, Number(e.target.value) || 0) })
                }
                aria-label="prior tries"
              />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setPlayers((arr) => arr.filter((_, idx) => idx !== i))}
                aria-label="Remove player"
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={() => setPlayers((arr) => [...arr, blankPlayer()])}
            disabled={players.length >= 20}
          >
            <Plus className="mr-1 h-4 w-4" /> Add player
          </Button>
          <Button onClick={run} disabled={busy || players.length === 0}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Run dry-run
          </Button>
        </div>

        {result ? (
          <div className="rounded-lg border border-pearl/10 bg-onyx/40 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-mist">
                <strong className="text-pearl">{result.summary.will_call}</strong> would call ·{" "}
                <strong className="text-pearl">{result.summary.will_skip}</strong> would skip ·
                session usage after:{" "}
                <strong className="text-pearl">
                  {result.summary.session_used_after}/{result.summary.session_cap}
                </strong>
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  // Synthetic "session_id" + per-decision fake bland_call_id so the
                  // copied blob mirrors a real session_call_attempts shape — useful
                  // for pasting into bug reports or grepping against audit log.
                  const sessionId = `sim-${Date.now().toString(36)}`;
                  const diag = {
                    kind: "ai_confirm.dry_run",
                    generated_at: new Date().toISOString(),
                    synthetic_session_id: sessionId,
                    inputs: {
                      players,
                      already_placed_in_session: placedAlready,
                      host_has_pro: hasPro,
                    },
                    summary: result.summary,
                    decisions: result.decisions.map((d: any, i: number) => ({
                      ...d,
                      bland_call_id:
                        d.decision.action === "call" ? `sim_call_${sessionId}_${i}` : null,
                    })),
                  };
                  const text = JSON.stringify(diag, null, 2);
                  try {
                    await navigator.clipboard.writeText(text);
                    toast.success("Diagnostics copied to clipboard");
                  } catch {
                    // Fallback for browsers without clipboard permission.
                    const ta = document.createElement("textarea");
                    ta.value = text;
                    document.body.appendChild(ta);
                    ta.select();
                    document.execCommand("copy");
                    ta.remove();
                    toast.success("Diagnostics copied");
                  }
                }}
              >
                <Copy className="mr-1 h-3 w-3" /> Copy diagnostics
              </Button>
            </div>
            <ul className="space-y-1 text-xs">
              {result.decisions.map((d: any, i: number) => (
                <li
                  key={i}
                  className="flex flex-wrap items-center gap-2 rounded-md bg-pearl/[0.02] px-2 py-1.5"
                >
                  <span className="font-semibold text-pearl">{d.player}</span>
                  {d.decision.action === "call" ? (
                    <>
                      <Badge variant="default">CALL</Badge>
                      <span className="font-mono text-mist">{d.decision.phone_e164}</span>
                      <span className="text-mist">try {d.decision.try_number}/3</span>
                    </>
                  ) : (
                    <>
                      <Badge variant="secondary">SKIP</Badge>
                      <span className="text-rose-200">{d.decision.reason}</span>
                      {d.decision.detail ? (
                        <span className="text-mist">— {d.decision.detail}</span>
                      ) : null}
                    </>
                  )}
                  <span className="ml-auto text-[10px] text-mist">→ rsvp: {d.projected_rsvp}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
