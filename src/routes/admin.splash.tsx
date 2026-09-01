import type { ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Save, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/admin/splash")({
  head: () => ({ meta: [{ title: "Splash Screen · ILWIR Admin" }] }),
  component: SplashPage,
});

type SplashCfg = {
  enabled: boolean;
  tagline: string;
  welcome_message: string;
  background_color: string;
  show_once_per_session: boolean;
};

function SplashPage() {
  const [cfg, setCfg] = useState<SplashCfg | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase
        .from("splash_config")
        .select("enabled,tagline,welcome_message,background_color,show_once_per_session")
        .maybeSingle();
      if (error) toast.error("Failed to load splash config");
      setCfg((data as unknown as SplashCfg) ?? null);
      setLoading(false);
    })();
  }, []);

  const save = async () => {
    if (!cfg) return;
    setSaving(true);
    const { error } = await supabase
      .from("splash_config")
      .update({ ...cfg, updated_at: new Date().toISOString() })
      .eq("id", true);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Splash settings saved");
  };

  if (loading || !cfg) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Loading…
      </div>
    );
  }

  const set = <K extends keyof SplashCfg>(k: K, v: SplashCfg[K]) =>
    setCfg((c) => (c ? { ...c, [k]: v } : c));

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6 pb-24">
      <header className="flex items-center gap-3">
        <div className="grid h-12 w-12 place-items-center rounded-2xl bg-violet-500/15 text-violet-200 ring-1 ring-violet-400/30">
          <DiamondIcon className="h-5 w-5" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-black text-foreground">Splash Screen</h1>
          <p className="text-sm text-foreground/60">
            Static, premium first impression. Motion is one-shot only.
          </p>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="space-y-5 rounded-2xl border border-emerald-500/15 bg-card p-6">
          <Row label="Enabled" hint="Show splash on cold app start.">
            <Switch checked={cfg.enabled} onCheckedChange={(v) => set("enabled", v)} />
          </Row>
          <Row label="Show once per session" hint="Skip splash on subsequent navigations.">
            <Switch
              checked={cfg.show_once_per_session}
              onCheckedChange={(v) => set("show_once_per_session", v)}
            />
          </Row>
          <Row label="Welcome message">
            <Input
              value={cfg.welcome_message}
              onChange={(e) => set("welcome_message", e.target.value)}
              maxLength={64}
            />
          </Row>
          <Row label="Tagline">
            <Input
              value={cfg.tagline}
              onChange={(e) => set("tagline", e.target.value)}
              maxLength={96}
            />
          </Row>
          <Row label="Background color" hint="Hex value, e.g. #0a0f0d.">
            <Input
              value={cfg.background_color}
              onChange={(e) => set("background_color", e.target.value)}
              maxLength={9}
            />
          </Row>

          <div className="pt-2">
            <button
              onClick={save}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-emerald-950 transition-colors hover:bg-emerald-400 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save changes
            </button>
          </div>
        </section>

        <aside>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Live preview
          </p>
          <div
            className="aspect-[9/16] overflow-hidden rounded-2xl border border-emerald-500/15"
            style={{ backgroundColor: cfg.background_color }}
          >
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <div className="grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-emerald-400/30 to-emerald-700/20 ring-1 ring-emerald-400/30">
                <span className="font-display text-lg font-black text-muted-foreground">IL</span>
              </div>
              <h2 className="mt-6 font-display text-xl font-black tracking-wide text-foreground">
                {cfg.welcome_message}
              </h2>
              <p className="mt-2 text-[11px] uppercase tracking-[0.22em] text-muted-foreground">
                {cfg.tagline}
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[200px_1fr] sm:items-center sm:gap-6">
      <div>
        <p className="text-sm font-medium text-foreground">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div>{children}</div>
    </div>
  );
}
