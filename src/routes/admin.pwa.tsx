import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Save, Smartphone, BarChart3 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/admin/pwa")({
  head: () => ({ meta: [{ title: "PWA Install · ILWIR Admin" }] }),
  component: AdminPwaPage,
});

type Config = {
  enabled: boolean;
  cooldown_days: number;
  min_sessions: number;
  title: string;
  subtitle: string;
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

  useEffect(() => {
    (async () => {
      const { data } = await supabase
        .from("pwa_install_config")
        .select("enabled,cooldown_days,min_sessions,title,subtitle")
        .maybeSingle();
      setCfg(
        data ?? {
          enabled: true,
          cooldown_days: 7,
          min_sessions: 2,
          title: "Install ILWIR SPORTS",
          subtitle: "Faster, full-screen, real app experience.",
        },
      );
      const { data: ev } = await supabase
        .from("pwa_install_events")
        .select("event,platform,browser,created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      setEvents(ev ?? []);
      const { count } = await supabase
        .from("pwa_user_install")
        .select("user_id", { count: "exact", head: true })
        .eq("installed", true);
      setInstalledUsers(count ?? 0);
    })();
  }, []);


  const save = async () => {
    if (!cfg) return;
    setSaving(true);
    const { error } = await supabase
      .from("pwa_install_config")
      .upsert({ id: true, ...cfg, updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) {
      toast.error("Failed to save");
      return;
    }
    toast.success("PWA install settings saved");
  };

  const counts = events.reduce<Record<string, number>>((acc, e) => {
    acc[e.event] = (acc[e.event] ?? 0) + 1;
    return acc;
  }, {});

  if (!cfg) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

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

      <section className="space-y-4 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="font-semibold">Campaign enabled</p>
            <p className="text-xs text-muted-foreground">
              Global ON/OFF switch — instantly hides the prompt everywhere.
            </p>
          </div>
          <Switch
            checked={cfg.enabled}
            onCheckedChange={(v) => setCfg({ ...cfg, enabled: v })}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Cooldown (days)</span>
            <Input
              type="number"
              min={0}
              value={cfg.cooldown_days}
              onChange={(e) =>
                setCfg({ ...cfg, cooldown_days: Math.max(0, Number(e.target.value || 0)) })
              }
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Min sessions</span>
            <Input
              type="number"
              min={0}
              value={cfg.min_sessions}
              onChange={(e) =>
                setCfg({ ...cfg, min_sessions: Math.max(0, Number(e.target.value || 0)) })
              }
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Title</span>
          <Input value={cfg.title} onChange={(e) => setCfg({ ...cfg, title: e.target.value })} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Subtitle</span>
          <Textarea
            rows={2}
            value={cfg.subtitle}
            onChange={(e) => setCfg({ ...cfg, subtitle: e.target.value })}
          />
        </label>

        <button
          onClick={save}
          disabled={saving}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 font-semibold text-primary-foreground disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Save
        </button>
      </section>

      <section className="space-y-3 rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-emerald-500/10 to-transparent p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
          Cross-device installs (server-synced)
        </p>
        <p className="text-4xl font-bold tabular-nums text-white">{installedUsers}</p>
        <p className="text-xs text-muted-foreground">
          Unique users with the app installed on at least one device.
        </p>
      </section>

      <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-amber-400" />
          <h2 className="font-semibold">Conversion (last 100 events)</h2>
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          {["shown", "accepted", "installed", "dismissed", "maybe_later", "never"].map((k) => (
            <div key={k} className="rounded-xl border border-border bg-background/40 p-2">
              <p className="text-2xl font-bold tabular-nums">{counts[k] ?? 0}</p>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{k}</p>
            </div>
          ))}
        </div>
        <ul className="max-h-64 space-y-1 overflow-y-auto text-xs">
          {events.slice(0, 30).map((e, i) => (
            <li
              key={i}
              className="flex items-center justify-between rounded-lg border border-border/40 bg-background/40 px-2 py-1"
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
