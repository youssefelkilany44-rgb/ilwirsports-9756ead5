import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Smartphone,
  Save,
  Loader2,
  Zap,
  RefreshCw,
  Clock,
  Eye,
  Repeat,
  ShieldAlert,
} from "lucide-react";
import { getAdminPwaConfig, saveAdminPwaConfig } from "@/lib/admin-telemetry.functions";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/admin/pwa")({
  head: () => ({ meta: [{ title: "PWA Install · ILWIR Admin" }] }),
  component: AdminPwaPage,
});

type Config = {
  enabled: boolean;
  delay_seconds: number;
  min_sessions: number;
  min_page_views: number;
  cooldown_days: number;
  max_reminders: number;
  reminder_interval_hours: number;
  every_visit: boolean;
  platform_filter: "all" | "mobile" | "ios" | "android";
  aggressive_mode: boolean;
  title: string;
  subtitle: string;
  update_prompt_enabled: boolean;
  update_check_interval_seconds: number;
  update_title: string;
  update_subtitle: string;
};

const FIELDS =
  "enabled,delay_seconds,min_sessions,min_page_views,cooldown_days,max_reminders,reminder_interval_hours,every_visit,platform_filter,aggressive_mode,title,subtitle,update_prompt_enabled,update_check_interval_seconds,update_title,update_subtitle";

function AdminPwaPage() {
  const loadCfg = useServerFn(getAdminPwaConfig);
  const saveCfg = useServerFn(saveAdminPwaConfig);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const data = await loadCfg();
        if (!alive) return;
        setCfg((data as unknown as Config) ?? null);
      } catch {
        if (alive) toast.error("Failed to load PWA config");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [loadCfg]);

  const save = async () => {
    if (!cfg) return;
    setSaving(true);
    try {
      await saveCfg({ data: { patch: cfg as unknown as Record<string, string | number | boolean | null> } });
      toast.success("PWA install settings saved");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save PWA config");
    } finally {
      setSaving(false);
    }
  };

  if (loading || !cfg) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-mist">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…
      </div>
    );
  }

  const set = <K extends keyof Config>(k: K, v: Config[K]) =>
    setCfg((c) => (c ? { ...c, [k]: v } : c));

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6 pb-24">
      <header className="flex items-center gap-3">
        <div className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30">
          <Smartphone className="h-5 w-5" />
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-300">
            PWA install
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">Install & update prompts</h1>
          <p className="text-xs text-mist">
            Controls when and how the install card and update prompt appear.
          </p>
        </div>
      </header>

      {/* Master toggle */}
      <Section title="Master" icon={Zap}>
        <Row
          label="Enable install prompt"
          desc="Master switch for the install card. Off = never show."
        >
          <Switch checked={cfg.enabled} onCheckedChange={(v) => set("enabled", v)} />
        </Row>
        <Row
          label="Aggressive mode"
          desc="Bypasses session/page-view gates and cooldowns. Still respects 'Don't show again' and never shows when already installed."
        >
          <Switch
            checked={cfg.aggressive_mode}
            onCheckedChange={(v) => set("aggressive_mode", v)}
          />
        </Row>
        <Row
          label="Show every visit"
          desc="Reappears on every visit (until installed or silenced). Overrides max reminders."
        >
          <Switch checked={cfg.every_visit} onCheckedChange={(v) => set("every_visit", v)} />
        </Row>
      </Section>

      {/* Targeting */}
      <Section title="Targeting" icon={Eye}>
        <Row label="Platforms" desc="Where the prompt is allowed to appear.">
          <select
            value={cfg.platform_filter}
            onChange={(e) => set("platform_filter", e.target.value as Config["platform_filter"])}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-sm text-pearl"
          >
            <option value="all">All devices</option>
            <option value="mobile">Mobile only</option>
            <option value="ios">iOS only</option>
            <option value="android">Android only</option>
          </select>
        </Row>
      </Section>

      {/* Timing */}
      <Section title="Timing" icon={Clock}>
        <NumberRow
          label="Delay before showing (seconds)"
          desc="0 = show immediately. > 0 also requires user engagement (tap or scroll)."
          value={cfg.delay_seconds}
          min={0}
          max={300}
          onChange={(v) => set("delay_seconds", v)}
        />
        <NumberRow
          label="Minimum sessions"
          desc="Visits required before the prompt can show."
          value={cfg.min_sessions}
          min={0}
          max={50}
          onChange={(v) => set("min_sessions", v)}
        />
        <NumberRow
          label="Minimum page views"
          desc="Pages viewed across all sessions before the prompt can show."
          value={cfg.min_page_views}
          min={0}
          max={200}
          onChange={(v) => set("min_page_views", v)}
        />
      </Section>

      {/* Cooldowns */}
      <Section title="Cooldowns" icon={Repeat}>
        <NumberRow
          label="Base cooldown (days, legacy)"
          desc="Used by the unsupported-browser explainer. The install card uses progressive cooldowns (24h → 3d → 7d → 30d) based on dismissal count."
          value={cfg.cooldown_days}
          min={1}
          max={90}
          onChange={(v) => set("cooldown_days", v)}
        />
        <NumberRow
          label="Max reminders"
          desc="Cap on how many times the install card is shown (ignored when 'Show every visit' or 'Aggressive' is on)."
          value={cfg.max_reminders}
          min={0}
          max={20}
          onChange={(v) => set("max_reminders", v)}
        />
        <NumberRow
          label="Reminder interval (hours)"
          desc="Minimum time between reminder appearances."
          value={cfg.reminder_interval_hours}
          min={1}
          max={720}
          onChange={(v) => set("reminder_interval_hours", v)}
        />
      </Section>

      {/* Copy */}
      <Section title="Install card copy" icon={Smartphone}>
        <Row label="Title" desc="">
          <Input
            value={cfg.title}
            onChange={(e) => set("title", e.target.value)}
            className="w-72"
          />
        </Row>
        <Row label="Subtitle" desc="">
          <Input
            value={cfg.subtitle}
            onChange={(e) => set("subtitle", e.target.value)}
            className="w-72"
          />
        </Row>
      </Section>

      {/* Update prompt */}
      <Section title="Update prompt" icon={RefreshCw}>
        <Row
          label="Enable update prompt"
          desc="When new assets are detected, surface a 'New version available' sheet."
        >
          <Switch
            checked={cfg.update_prompt_enabled}
            onCheckedChange={(v) => set("update_prompt_enabled", v)}
          />
        </Row>
        <NumberRow
          label="Check interval (seconds)"
          desc="How often the client polls for a new build. Minimum 60s."
          value={cfg.update_check_interval_seconds}
          min={60}
          max={86400}
          onChange={(v) => set("update_check_interval_seconds", v)}
        />
        <Row label="Update title" desc="">
          <Input
            value={cfg.update_title}
            onChange={(e) => set("update_title", e.target.value)}
            className="w-72"
          />
        </Row>
        <Row label="Update subtitle" desc="">
          <Input
            value={cfg.update_subtitle}
            onChange={(e) => set("update_subtitle", e.target.value)}
            className="w-72"
          />
        </Row>
      </Section>

      <div className="sticky bottom-4 z-10 flex items-center justify-between rounded-2xl border border-emerald-400/30 bg-background/90 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center gap-2 text-xs text-mist">
          <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
          Changes apply on the next page load for users.
        </div>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="flex items-center gap-2 rounded-full bg-gradient-to-r from-emerald-400 to-emerald-500 px-5 py-2 font-bold text-emerald-950 disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save changes
        </button>
      </div>
    </div>
  );
}

function Section({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: typeof Smartphone;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-md">
      <header className="mb-3 flex items-center gap-2">
        <Icon className="h-4 w-4 text-emerald-300" />
        <h2 className="font-display text-sm font-bold uppercase tracking-[0.2em] text-pearl">
          {title}
        </h2>
      </header>
      <div className="divide-y divide-border/60">{children}</div>
    </section>
  );
}

function Row({
  label,
  desc,
  children,
}: {
  label: string;
  desc: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-pearl">{label}</p>
        {desc ? <p className="mt-0.5 text-xs text-mist">{desc}</p> : null}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function NumberRow({
  label,
  desc,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  desc: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <Row label={label} desc={desc}>
      <Input
        type="number"
        value={value}
        min={min}
        max={max}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n)));
        }}
        className="w-28 text-right"
      />
    </Row>
  );
}
