import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, BellOff, Loader2, Moon, Save } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/hooks/use-user-id";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { NOTIFICATION_EVENTS } from "@/lib/notification-events";

export const Route = createFileRoute("/settings/notification-preferences")({
  head: () => ({
    meta: [
      { title: "Notification preferences · ILWIR" },
      { name: "description", content: "Choose which notifications you receive and when." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: NotificationPreferencesPage,
});

type Prefs = {
  notif_sessions: boolean;
  notif_clubs: boolean;
  notif_messages: boolean;
  notif_mentions: boolean;
  notif_nearby: boolean;
  notif_silent_prayer: boolean;
  notif_drops: boolean;
  notif_achievements: boolean;
  notif_minimal_mode: boolean;
  notif_digest_mode: boolean;
  notif_quiet_start: string | null;
  notif_quiet_end: string | null;
};

const DEFAULTS: Prefs = {
  notif_sessions: true,
  notif_clubs: true,
  notif_messages: true,
  notif_mentions: true,
  notif_nearby: true,
  notif_silent_prayer: true,
  notif_drops: false,
  notif_achievements: true,
  notif_minimal_mode: false,
  notif_digest_mode: false,
  notif_quiet_start: null,
  notif_quiet_end: null,
};

const CATEGORIES: { key: keyof Prefs; label: string; description: string; critical?: boolean }[] = [
  { key: "notif_sessions", label: "Sessions", description: "Kickoff reminders, new sessions in your area, RSVP updates.", critical: true },
  { key: "notif_messages", label: "Direct messages", description: "1:1 and session chat messages.", critical: true },
  { key: "notif_mentions", label: "Mentions", description: "When someone @-mentions you.", critical: true },
  { key: "notif_clubs", label: "Clubs", description: "Announcements from clubs you've joined." },
  { key: "notif_nearby", label: "Nearby", description: "Pickup games and tournaments near you." },
  { key: "notif_silent_prayer", label: "Silent prayer reminders", description: "Gentle nudges for prayer windows." },
  { key: "notif_achievements", label: "Achievements", description: "Badges, MVP awards, milestones." },
  { key: "notif_drops", label: "Store drops", description: "Limited-edition releases and restocks." },
];

function NotificationPreferencesPage() {
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const uidMaybe = useUserId();
  const userId = uidMaybe ?? null;

  useEffect(() => {
    if (uidMaybe === undefined) return; // still resolving
    if (!userId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("profiles_private")
        .select(
          "notif_sessions,notif_clubs,notif_messages,notif_mentions,notif_nearby,notif_silent_prayer,notif_drops,notif_achievements,notif_minimal_mode,notif_digest_mode,notif_quiet_start,notif_quiet_end",
        )
        .eq("id", userId)
        .maybeSingle();
      if (cancelled) return;
      if (data) setPrefs({ ...DEFAULTS, ...(data as Partial<Prefs>) });
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [uidMaybe, userId]);


  const set = <K extends keyof Prefs>(key: K, value: Prefs[K]) =>
    setPrefs((p) => ({ ...p, [key]: value }));

  const save = async () => {
    if (!userId) {
      toast.error("Please sign in");
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from("profiles_private")
      .upsert({ id: userId, ...prefs } as never, { onConflict: "id" });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Preferences saved");
  };

  if (loading) {
    return (
      <div className="grid min-h-dvh place-items-center bg-[#02080a] text-emerald-100/60">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#02080a] text-emerald-50">
      <div className="mx-auto max-w-2xl px-5 pb-24 pt-6 sm:pt-10">
        <Link
          to={"/settings/notifications" as never}
          className="mb-6 inline-flex items-center gap-2 text-sm text-emerald-200/70 hover:text-emerald-100"
        >
          <ArrowLeft className="h-4 w-4" /> Back to notifications
        </Link>

        <header className="mb-8">
          <h1 className="font-display text-3xl font-black tracking-tight">Notification preferences</h1>
          <p className="mt-2 text-sm text-emerald-100/60">
            Choose what reaches you. Sessions, messages and mentions can still come through in minimal mode because they're time-sensitive.
          </p>
        </header>

        <section className="space-y-3 rounded-2xl border border-emerald-500/15 bg-[#04100c] p-5">
          <h2 className="font-display text-base font-bold text-emerald-50">Modes</h2>

          <div className="flex items-start justify-between gap-4 py-2">
            <div>
              <div className="flex items-center gap-2 font-medium">
                <BellOff className="h-4 w-4 text-emerald-300/70" /> Minimal mode
              </div>
              <p className="text-xs text-emerald-100/55">Only critical alerts (sessions, messages, mentions).</p>
            </div>
            <Switch checked={prefs.notif_minimal_mode} onCheckedChange={(v) => set("notif_minimal_mode", v)} />
          </div>

          <div className="flex items-start justify-between gap-4 py-2 border-t border-emerald-500/10">
            <div>
              <div className="font-medium">Daily digest</div>
              <p className="text-xs text-emerald-100/55">Batch non-urgent updates into one daily summary.</p>
            </div>
            <Switch checked={prefs.notif_digest_mode} onCheckedChange={(v) => set("notif_digest_mode", v)} />
          </div>

          <div className="border-t border-emerald-500/10 pt-3">
            <div className="mb-2 flex items-center gap-2 text-sm font-medium">
              <Moon className="h-4 w-4 text-emerald-300/70" /> Quiet hours
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="mb-1 text-[11px] uppercase tracking-wider text-emerald-200/50">From</p>
                <Input
                  type="time"
                  value={prefs.notif_quiet_start ?? ""}
                  onChange={(e) => set("notif_quiet_start", e.target.value || null)}
                />
              </div>
              <div>
                <p className="mb-1 text-[11px] uppercase tracking-wider text-emerald-200/50">To</p>
                <Input
                  type="time"
                  value={prefs.notif_quiet_end ?? ""}
                  onChange={(e) => set("notif_quiet_end", e.target.value || null)}
                />
              </div>
            </div>
            <p className="mt-2 text-xs text-emerald-100/45">Leave blank to disable quiet hours.</p>
          </div>
        </section>

        <section className="mt-6 space-y-1 rounded-2xl border border-emerald-500/15 bg-[#04100c] p-5">
          <h2 className="font-display text-base font-bold text-emerald-50">Categories</h2>
          <p className="mb-3 text-xs text-emerald-100/55">Switch off anything you don't want to hear about.</p>
          <div className="divide-y divide-emerald-500/10">
            {CATEGORIES.map((c) => {
              const dimmed = prefs.notif_minimal_mode && !c.critical;
              return (
                <div key={c.key} className={`flex items-start justify-between gap-4 py-3 ${dimmed ? "opacity-50" : ""}`}>
                  <div>
                    <div className="font-medium text-emerald-50">
                      {c.label}
                      {c.critical ? <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] uppercase tracking-wider text-emerald-200">always on</span> : null}
                    </div>
                    <p className="text-xs text-emerald-100/55">{c.description}</p>
                  </div>
                  <Switch
                    checked={prefs[c.key] as boolean}
                    onCheckedChange={(v) => set(c.key, v as never)}
                    disabled={dimmed && !!c.critical}
                  />
                </div>
              );
            })}
          </div>
        </section>

        <DeliveryPreview prefs={prefs} />

        <div className="mt-6 flex justify-end">
          <button
            onClick={save}
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-emerald-950 transition-colors hover:bg-emerald-400 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save preferences
          </button>
        </div>
      </div>
    </div>
  );
}

// Mirrors the server-side CRITICAL_CATEGORIES set in notify.server.ts.
const CRITICAL = new Set(["messages", "mentions", "sessions"]);

function previewVerdict(prefs: Prefs, category: string): {
  state: "deliver" | "suppressed_category" | "suppressed_minimal";
  reason: string;
} {
  const key = `notif_${category}` as keyof Prefs;
  if (key in prefs && (prefs as any)[key] === false) {
    return { state: "suppressed_category", reason: `${category} toggle is off` };
  }
  if (prefs.notif_minimal_mode && !CRITICAL.has(category)) {
    return { state: "suppressed_minimal", reason: "Minimal mode suppresses non-critical events" };
  }
  return { state: "deliver", reason: "Will be delivered" };
}

function DeliveryPreview({ prefs }: { prefs: Prefs }) {
  const grouped = useMemo(() => {
    const byCat = new Map<string, typeof NOTIFICATION_EVENTS>();
    for (const ev of NOTIFICATION_EVENTS) {
      const arr = (byCat.get(ev.category) ?? []) as any;
      arr.push(ev);
      byCat.set(ev.category, arr);
    }
    return Array.from(byCat.entries()).sort();
  }, []);

  return (
    <section className="mt-6 rounded-2xl border border-emerald-500/15 bg-[#04100c] p-5">
      <h2 className="font-display text-base font-bold text-emerald-50">Delivery preview</h2>
      <p className="mb-3 text-xs text-emerald-100/55">
        How your current settings affect each notification we send. Sessions, messages, and mentions
        always cut through Minimal mode.
      </p>
      <div className="space-y-3">
        {grouped.map(([cat, events]) => (
          <div key={cat} className="rounded-lg border border-emerald-500/10 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-emerald-200/70">
                {cat}
                {CRITICAL.has(cat) && (
                  <span className="ml-2 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] tracking-normal text-emerald-200">
                    always on
                  </span>
                )}
              </span>
            </div>
            <ul className="space-y-1.5 text-xs">
              {events.map((ev) => {
                const v = previewVerdict(prefs, ev.category);
                const color =
                  v.state === "deliver"
                    ? "bg-emerald-500/15 text-emerald-200"
                    : v.state === "suppressed_category"
                      ? "bg-rose-500/15 text-rose-200"
                      : "bg-amber-500/15 text-amber-200";
                const labelMap = {
                  deliver: "Delivered",
                  suppressed_category: "Blocked (category)",
                  suppressed_minimal: "Blocked (minimal mode)",
                };
                return (
                  <li key={ev.event} className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-emerald-50">{ev.label}</div>
                      <code className="text-[10px] text-emerald-200/40">{ev.event}</code>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${color}`}>
                      {labelMap[v.state]}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-emerald-100/40">
        Email fallback applies only to recipients with no registered devices — for you that's the same
        push verdict above.
      </p>
    </section>
  );
}
