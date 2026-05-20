import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { Loader2, Save, Smartphone, BarChart3, TrendingDown, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { computeFunnel } from "@/lib/pwa-analytics";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/pwa")({
  head: () => ({ meta: [{ title: "PWA Install · ILWIR Admin" }] }),
  component: AdminPwaPage,
});

// ─── Validation ─────────────────────────────────────────────────────────────
const ConfigSchema = z.object({
  enabled: z.boolean(),
  cooldown_days: z
    .number()
    .int("Whole days only")
    .min(0, "Must be 0 or more")
    .max(365, "Max 365 days"),
  min_sessions: z
    .number()
    .int("Whole number only")
    .min(0, "Must be 0 or more")
    .max(50, "Max 50 sessions"),
  max_reminders: z
    .number()
    .int("Whole number only")
    .min(1, "At least 1 reminder")
    .max(20, "Max 20 reminders"),
  reminder_interval_hours: z
    .number()
    .int("Whole hours only")
    .min(1, "At least 1 hour")
    .max(24 * 30, "Max 720 hours (30 days)"),
  title: z.string().trim().min(1, "Required").max(80, "Max 80 chars"),
  subtitle: z.string().trim().min(1, "Required").max(160, "Max 160 chars"),
});

type Config = z.infer<typeof ConfigSchema>;

const SAFE_DEFAULTS: Config = {
  enabled: true,
  cooldown_days: 7,
  min_sessions: 2,
  max_reminders: 3,
  reminder_interval_hours: 24,
  title: "Install ILWIR SPORTS",
  subtitle: "Faster, full-screen, real app experience.",
};

type EventRow = {
  event: string;
  platform: string | null;
  browser: string | null;
  created_at: string;
};

function AdminPwaPage() {
  const [cfg, setCfg] = useState<Config | null>(null);
  const [saving, setSaving] = useState(false);
  const [events, setEvents] = useState<EventRow[]>([]);
  const [installedUsers, setInstalledUsers] = useState<number>(0);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("pwa_install_config")
        .select(
          "enabled,cooldown_days,min_sessions,max_reminders,reminder_interval_hours,title,subtitle",
        )
        .maybeSingle();
      setCfg({ ...SAFE_DEFAULTS, ...(data ?? {}) });

      const { data: ev } = await supabase
        .from("pwa_install_events")
        .select("event,platform,browser,created_at")
        .order("created_at", { ascending: false })
        .limit(500);
      setEvents(ev ?? []);

      const { count } = await supabase
        .from("pwa_user_install")
        .select("user_id", { count: "exact", head: true })
        .eq("installed", true);
      setInstalledUsers(count ?? 0);
    })();
  }, []);

  const funnel = useMemo(() => computeFunnel(events), [events]);

  const update = <K extends keyof Config>(key: K, value: Config[K]) => {
    setCfg((c) => (c ? { ...c, [key]: value } : c));
    setErrors((e) => {
      const { [key as string]: _drop, ...rest } = e;
      return rest;
    });
  };

  const save = async () => {
    if (!cfg) return;
    const parsed = ConfigSchema.safeParse(cfg);
    if (!parsed.success) {
      const map: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const k = issue.path[0]?.toString();
        if (k && !map[k]) map[k] = issue.message;
      }
      setErrors(map);
      toast.error("Please fix the highlighted fields");
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from("pwa_install_config")
      .upsert({ id: true, ...parsed.data, updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) {
      toast.error("Failed to save");
      return;
    }
    toast.success("PWA install settings saved");
  };

  if (!cfg) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const fieldErr = (k: keyof Config) => errors[k as string];

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4">
      <header className="flex items-center gap-3">
        <Smartphone className="h-6 w-6 text-emerald-400" />
        <div>
          <h1 className="text-xl font-bold">PWA Install Campaign</h1>
          <p className="text-sm text-muted-foreground">
            Control when the install bottom sheet shows up to mobile browser users.
          </p>
        </div>
      </header>

      {/* Settings */}
      <section className="space-y-4 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-semibold">Campaign enabled</p>
            <p className="text-xs text-muted-foreground">
              Global ON/OFF switch — instantly hides the prompt everywhere.
            </p>
          </div>
          <Switch checked={cfg.enabled} onCheckedChange={(v) => update("enabled", v)} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <NumberField
            label="Cooldown (days)"
            hint="After a dismissal, wait this long."
            value={cfg.cooldown_days}
            onChange={(v) => update("cooldown_days", v)}
            error={fieldErr("cooldown_days")}
            min={0}
            max={365}
          />
          <NumberField
            label="Min sessions"
            hint="App opens before prompting."
            value={cfg.min_sessions}
            onChange={(v) => update("min_sessions", v)}
            error={fieldErr("min_sessions")}
            min={0}
            max={50}
          />
          <NumberField
            label="Max reminders"
            hint="Lifetime cap per user."
            value={cfg.max_reminders}
            onChange={(v) => update("max_reminders", v)}
            error={fieldErr("max_reminders")}
            min={1}
            max={20}
          />
          <NumberField
            label="Reminder interval (hrs)"
            hint="Between two reminders."
            value={cfg.reminder_interval_hours}
            onChange={(v) => update("reminder_interval_hours", v)}
            error={fieldErr("reminder_interval_hours")}
            min={1}
            max={720}
          />
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Title</span>
          <Input
            value={cfg.title}
            onChange={(e) => update("title", e.target.value)}
            maxLength={80}
            className={cn(fieldErr("title") && "border-red-500")}
          />
          {fieldErr("title") && (
            <span className="text-[11px] text-red-400">{fieldErr("title")}</span>
          )}
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Subtitle</span>
          <Textarea
            rows={2}
            value={cfg.subtitle}
            onChange={(e) => update("subtitle", e.target.value)}
            maxLength={160}
            className={cn(fieldErr("subtitle") && "border-red-500")}
          />
          {fieldErr("subtitle") && (
            <span className="text-[11px] text-red-400">{fieldErr("subtitle")}</span>
          )}
        </label>

        {Object.keys(errors).length > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Fix the highlighted fields before saving. Safe defaults will not be overwritten.</span>
          </div>
        )}

        <button
          onClick={save}
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 font-semibold text-primary-foreground disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save
        </button>
      </section>

      {/* Cross-device install KPI */}
      <section className="space-y-3 rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-emerald-500/10 to-transparent p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
          Cross-device installs (server-synced)
        </p>
        <p className="text-4xl font-bold tabular-nums">{installedUsers}</p>
        <p className="text-xs text-muted-foreground">
          Unique users with the app installed on at least one device.
        </p>
      </section>

      {/* Funnel */}
      <section className="space-y-4 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <TrendingDown className="h-5 w-5 text-amber-400" />
          <h2 className="font-semibold">Install funnel (last 500 events)</h2>
        </div>
        <ul className="space-y-2">
          {funnel.steps.map((s, i) => {
            const prev = i > 0 ? funnel.steps[i - 1].value : s.value;
            const stepRate = prev > 0 ? Math.round((s.value / prev) * 100) : 0;
            return (
              <li key={s.key} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">{s.label}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {s.value} <span className="text-xs">· {s.rate}% of shown</span>
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-background/60">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      s.key === "completed"
                        ? "bg-gradient-to-r from-emerald-400 to-emerald-500"
                        : s.key === "dismissed"
                          ? "bg-gradient-to-r from-amber-400 to-amber-500"
                          : "bg-gradient-to-r from-sky-400 to-indigo-500",
                    )}
                    style={{ width: `${s.rate}%` }}
                  />
                </div>
                {i > 0 && (
                  <p className="text-[10px] text-muted-foreground">
                    Step conversion from previous: {stepRate}%
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Raw events */}
      <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-sky-400" />
          <h2 className="font-semibold">Recent events</h2>
        </div>
        <ul className="max-h-80 space-y-1 overflow-y-auto text-xs">
          {events.slice(0, 50).map((e, i) => (
            <li
              key={i}
              className="flex items-center justify-between gap-2 rounded-lg border border-border/40 bg-background/40 px-2 py-1"
            >
              <span className="font-medium">{e.event}</span>
              <span className="text-muted-foreground">
                {e.platform ?? "?"} · {e.browser ?? "?"}
              </span>
              <span className="text-muted-foreground">
                {new Date(e.created_at).toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function NumberField({
  label,
  hint,
  value,
  onChange,
  error,
  min,
  max,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  error?: string;
  min: number;
  max: number;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <Input
        type="number"
        min={min}
        max={max}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => {
          const n = Number(e.target.value);
          onChange(Number.isFinite(n) ? n : 0);
        }}
        className={cn(error && "border-red-500")}
      />
      {error ? (
        <span className="text-[11px] text-red-400">{error}</span>
      ) : hint ? (
        <span className="text-[11px] text-muted-foreground">{hint}</span>
      ) : null}
    </label>
  );
}
