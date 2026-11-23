import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { AdminSurfaceGuide } from "@/components/admin/AdminSurfaceGuide";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Home as HomeIcon, Calendar, MessageCircle, Shield, ShoppingBag, Trophy, Wrench, Loader2, Save, PowerOff, Power, History, CheckCircle2, XCircle, Pencil, Plus, PhoneCall } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { safeSubscribe, safeRemoveChannel } from "@/integrations/supabase/safe-channel";
import { setFeatureFlags } from "@/lib/feature-flags.functions";
import {
  FEATURE_KEYS,
  MODULE_FEATURE_KEYS,
  flagDefaultEnabled,
  type FeatureFlag,
  type FeatureKey,
} from "@/lib/feature-flags";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type HistoryRow = {
  id: string;
  feature_key: string;
  action: string;
  changed_by_email: string | null;
  changed_at: string;
  previous: any;
  next: any;
};

export const Route = createFileRoute("/admin/features")({
  head: () => ({ meta: [{ title: "Feature Control · ILWIR Admin" }] }),
  component: AdminFeaturesPage,
});

const META: Record<FeatureKey, { label: string; desc: string; Icon: typeof HomeIcon }> = {
  home: { label: "Home", desc: "Landing feed and discovery surface", Icon: HomeIcon },
  sessions: { label: "Sessions", desc: "Session browsing and joining", Icon: Calendar },
  chats: { label: "Chats", desc: "Direct, session and club messaging", Icon: MessageCircle },
  clubs: { label: "Clubs", desc: "Club directory, membership and rooms", Icon: Shield },
  store: { label: "Store", desc: "Merchandise catalog and checkout", Icon: ShoppingBag },
  tournaments: { label: "Tournaments", desc: "Tournament discovery and joining", Icon: Trophy },
  memberships: { label: "Memberships", desc: "ILWIR+/Pro/Elite paid tiers", Icon: Trophy },
  home_store_drops: {
    label: "Home Store Drops",
    desc: "Jersey drops section on the home page",
    Icon: ShoppingBag,
  },
  ai_calls: {
    label: "AI Confirm Calls",
    desc: "Bland-powered voice call to unconfirmed players near kickoff",
    Icon: PhoneCall,
  },
  store_early_access_promo: {
    label: "Store · Member early-access marketing",
    desc: "OFF hides unverified drop promises from Store and membership pages. Does not override individual product release restrictions.",
    Icon: ShoppingBag,
  },
  split_halves_hosting: {
    label: "Split-Halves hosting",
    desc: "Staff decides whether Football and Futsal hosts can offer 1H / 2H / FULL prices in Step 2. OFF hides the option for new sessions; existing players, prices and bookings are never erased.",
    Icon: Calendar,
  },
  clubs_may_create_leagues: {
    label: "Clubs may create leagues",
    desc: "Off: only ILWIR creates leagues. On: a club league waits in the review queue until ILWIR approves it.",
    Icon: Trophy,
  },
};

type Draft = Record<FeatureKey, FeatureFlag>;

function AdminFeaturesPage() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [savingKey, setSavingKey] = useState<FeatureKey | null>(null);
  const [savedAt, setSavedAt] = useState<Partial<Record<FeatureKey, number>>>({});
  const [loading, setLoading] = useState(true);

  function markSaved(k: FeatureKey) {
    setSavedAt((s) => ({ ...s, [k]: Date.now() }));
    window.setTimeout(() => {
      setSavedAt((s) => {
        const next = { ...s };
        delete next[k];
        return next;
      });
    }, 2500);
  }

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data, error } = await supabase.from("feature_flags").select("*");
      if (!alive) return;
      if (error) {
        toast.error("Failed to load feature flags");
        setLoading(false);
        return;
      }
      const map: Draft = {} as Draft;
      for (const k of FEATURE_KEYS) {
        const row = data?.find((r: any) => r.key === k);
        map[k] = {
          key: k,
          enabled: row?.enabled ?? flagDefaultEnabled(k),
          status: row?.status === "maintenance" ? "maintenance" : "coming_soon",
          title: row?.title ?? null,
          message: row?.message ?? null,
        };
      }
      setDraft(map);
      setLoading(false);
    })();

    const ch = supabase
      .channel("admin_feature_flags")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "feature_flags" },
        (payload: any) => {
          const row = payload.new ?? payload.old;
          if (!row?.key) return;
          setDraft((d) =>
            d
              ? {
                  ...d,
                  [row.key as FeatureKey]: {
                    key: row.key,
                    enabled: !!row.enabled,
                    status: row.status === "maintenance" ? "maintenance" : "coming_soon",
                    title: row.title ?? null,
                    message: row.message ?? null,
                  },
                }
              : d,
          );
        },
      );
    safeSubscribe(ch);
    return () => {
      alive = false;
      safeRemoveChannel(ch);
    };
  }, []);

  const setFlags = useServerFn(setFeatureFlags);

  /**
   * 022 ADM T072: the ONE writer for a feature flag. The browser cannot change
   * what every member sees — the server function re-checks the admin role,
   * writes with the service role and audits the change.
   */
  async function writeFlags(flags: Array<Partial<FeatureFlag> & { key: FeatureKey }>): Promise<string | null> {
    try {
      await setFlags({ data: { flags } });
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  function update(k: FeatureKey, patch: Partial<FeatureFlag>) {
    setDraft((d) => (d ? { ...d, [k]: { ...d[k], ...patch } } : d));
  }

  async function save(k: FeatureKey) {
    if (!draft) return;
    const f = draft[k];
    setSavingKey(k);
    const failure = await writeFlags([
      { key: k, enabled: f.enabled, status: f.status, title: f.title, message: f.message },
    ]);
    setSavingKey(null);
    if (failure) {
      toast.error(`Failed to save ${META[k].label}: ${failure}`);
    } else {
      toast.success(`${META[k].label} updated · live now`);
      markSaved(k);
    }
  }

  async function quickToggle(k: FeatureKey, enabled: boolean) {
    // 022 W5: the switch moves at once, but the server is the authority. If it
    // refuses, the switch goes back to the value the server still holds.
    const previous = draft?.[k].enabled ?? !enabled;
    update(k, { enabled });
    setSavingKey(k);
    const failure = await writeFlags([
      {
        key: k,
        enabled,
        status: draft?.[k].status ?? "coming_soon",
        title: draft?.[k].title ?? null,
        message: draft?.[k].message ?? null,
      },
    ]);
    setSavingKey(null);
    if (failure) {
      update(k, { enabled: previous });
      toast.error(failure);
    } else {
      toast.success(`${META[k].label} ${enabled ? "enabled" : "disabled"} · live now`);
      markSaved(k);
    }
  }

  async function bulkSet(enabled: boolean) {
    if (!draft) return;
    const rows = MODULE_FEATURE_KEYS.map((k) => ({
      key: k,
      enabled,
      status: draft[k].status,
      title: draft[k].title,
      message: draft[k].message,
    }));
    const failure = await writeFlags(rows);
    if (failure) {
      toast.error(failure);
      return;
    }
    // The switches show the saved state without waiting for the realtime echo.
    for (const k of MODULE_FEATURE_KEYS) {
      update(k, { enabled });
      markSaved(k);
    }
    toast.success(enabled ? "All modules enabled" : "All modules disabled");
  }

  // 022 W5: a bulk switch changes what every member sees, so it asks first.
  // `null` = no dialog; true/false = the pending enable/disable.
  const [bulkConfirm, setBulkConfirm] = useState<boolean | null>(null);

  const PAGE_SIZE = 20;
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [historyHasMore, setHistoryHasMore] = useState(true);
  const [historyLoading, setHistoryLoading] = useState(false);

  async function loadMoreHistory(reset = false) {
    setHistoryLoading(true);
    const offset = reset ? 0 : history.length;
    const { data, error } = await supabase
      .from("feature_flag_history")
      .select("*")
      .order("changed_at", { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);
    setHistoryLoading(false);
    if (error) {
      toast.error("Failed to load history");
      return;
    }
    const rows = (data ?? []) as HistoryRow[];
    setHistory((h) => (reset ? rows : [...h, ...rows]));
    setHistoryHasMore(rows.length === PAGE_SIZE);
  }

  useEffect(() => {
    loadMoreHistory(true);
    const ch = supabase
      .channel("ffh_rt")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "feature_flag_history" },
        (payload: any) => setHistory((h) => [payload.new as HistoryRow, ...h]),
      );
    safeSubscribe(ch);
    return () => {
      safeRemoveChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading || !draft) {
    return (
      <div className="grid min-h-[60vh] place-items-center text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  const enabledCount = MODULE_FEATURE_KEYS.filter((k) => draft[k].enabled).length;

  return (
    <div className="mx-auto max-w-5xl p-6 md:p-8">
      <AdminSurfaceGuide routePattern="/admin/features" />
      <header className="mb-8">
        <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-emerald-300/60">
          Operations
        </p>
        <h1 className="mt-2 font-display text-3xl font-bold text-foreground">Feature Control</h1>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          Globally enable or disable major modules. Disabled modules vanish from the bottom nav and
          their pages render a premium maintenance screen — backend data is preserved.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1 text-[11px] text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {enabledCount} of {MODULE_FEATURE_KEYS.length} modules live
          </div>
          <button
            onClick={() => setBulkConfirm(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground hover:bg-emerald-500/20"
          >
            <Power className="h-3 w-3" /> Enable all
          </button>
          <button
            onClick={() => setBulkConfirm(false)}
            className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-rose-200 hover:bg-rose-500/20"
          >
            <PowerOff className="h-3 w-3" /> Disable all
          </button>
        </div>
      </header>

      <AlertDialog open={bulkConfirm !== null} onOpenChange={(open) => !open && setBulkConfirm(null)}>
        <AlertDialogContent className="border-border bg-card text-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle className="font-display">
              {bulkConfirm ? "Enable all modules?" : "Disable all modules?"}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              {bulkConfirm
                ? "Every module goes live for members straight away."
                : "Every module is hidden from members straight away. Backend data is kept."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const next = bulkConfirm;
                setBulkConfirm(null);
                if (next !== null) void bulkSet(next);
              }}
            >
              {bulkConfirm ? "Enable all" : "Disable all"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="grid gap-4 sm:grid-cols-2">
        {FEATURE_KEYS.map((k) => {
          const f = draft[k];
          const m = META[k];
          const Icon = m.Icon;
          const isSaving = savingKey === k;
          const justSaved = !!savedAt[k];
          return (
            <article
              key={k}
              className={cn(
                "group relative overflow-hidden rounded-2xl border bg-card p-5 backdrop-blur-xl transition-all",
                f.enabled
                  ? "border-emerald-500/20 shadow-[0_8px_30px_-12px_rgba(16,185,129,0.25)]"
                  : "border-rose-500/20 shadow-[0_8px_30px_-12px_rgba(244,63,94,0.2)]",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={cn(
                      "grid h-10 w-10 place-items-center rounded-xl ring-1",
                      f.enabled
                        ? "bg-emerald-500/10 text-muted-foreground ring-emerald-400/30"
                        : "bg-rose-500/10 text-rose-200 ring-rose-400/30",
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-display text-base font-bold text-foreground">{m.label}</h3>
                    <p className="text-xs text-muted-foreground">{m.desc}</p>
                  </div>
                </div>
                <Switch
                  checked={f.enabled}
                  onCheckedChange={(v) => quickToggle(k, v)}
                  disabled={isSaving}
                />
              </div>

              <div className="mt-4 grid gap-3">
                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Status when disabled
                  </label>
                  <div className="mt-1.5 grid grid-cols-2 gap-2">
                    {(["coming_soon", "maintenance"] as const).map((s) => {
                      const active = f.status === s;
                      const SI = s === "coming_soon" ? DiamondIcon : Wrench;
                      return (
                        <button
                          key={s}
                          onClick={() => update(k, { status: s })}
                          className={cn(
                            "flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors",
                            active
                              ? "border-emerald-400/50 bg-emerald-500/15 text-foreground"
                              : "border-border bg-card text-muted-foreground hover:bg-emerald-500/5",
                          )}
                        >
                          <SI className="h-3.5 w-3.5" />
                          {s === "coming_soon" ? "Coming Soon" : "Maintenance"}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Headline
                  </label>
                  <Input
                    value={f.title ?? ""}
                    onChange={(e) => update(k, { title: e.target.value })}
                    placeholder="e.g. Something special is on the way"
                    className="mt-1.5 border-border bg-card text-foreground placeholder:text-muted-foreground"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Message
                  </label>
                  <Textarea
                    value={f.message ?? ""}
                    onChange={(e) => update(k, { message: e.target.value })}
                    placeholder="Shown to users on the disabled page."
                    rows={3}
                    className="mt-1.5 border-border bg-card text-foreground placeholder:text-muted-foreground"
                  />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em]",
                        f.enabled ? "text-emerald-300" : "text-rose-300",
                      )}
                    >
                      {f.enabled ? <Power className="h-3 w-3" /> : <PowerOff className="h-3 w-3" />}
                      {f.enabled ? "Live" : "Hidden"}
                    </span>
                    {justSaved && (
                      <span className="inline-flex animate-in fade-in items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                        <CheckCircle2 className="h-3 w-3" /> Saved · live
                      </span>
                    )}
                    {isSaving && !justSaved && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                        <Loader2 className="h-3 w-3 animate-spin" /> Saving…
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => save(k)}
                    disabled={isSaving}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/90 px-3 py-1.5 text-xs font-semibold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {isSaving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Save copy
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <section className="mt-10">
        <header className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-emerald-300/70" />
            <h2 className="font-display text-lg font-bold text-foreground">Change history</h2>
          </div>
          <span className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
            {history.length} {history.length === 1 ? "entry" : "entries"}
          </span>
        </header>

        {history.length === 0 ? (
          <p className="rounded-2xl border border-border bg-card p-6 text-center text-xs text-muted-foreground">
            No changes yet. Toggles and edits will appear here.
          </p>
        ) : (
          <ul className="overflow-hidden rounded-2xl border border-border bg-card backdrop-blur-xl">
            {history.map((row, i) => {
              const meta = META[row.feature_key as FeatureKey];
              const Icon = meta?.Icon ?? Pencil;
              const ActIcon =
                row.action === "enable"
                  ? CheckCircle2
                  : row.action === "disable"
                    ? XCircle
                    : row.action === "create"
                      ? Plus
                      : Pencil;
              const tone =
                row.action === "enable"
                  ? "text-emerald-300"
                  : row.action === "disable"
                    ? "text-rose-300"
                    : "text-amber-200";
              const when = new Date(row.changed_at);
              return (
                <li
                  key={row.id}
                  className={cn(
                    "flex items-center gap-3 px-4 py-3 text-sm",
                    i > 0 && "border-t border-border",
                  )}
                >
                  <div className="grid h-8 w-8 place-items-center rounded-lg bg-emerald-500/5 text-muted-foreground/80 ring-1 ring-emerald-900/40">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-foreground">
                      <span className="font-semibold">{meta?.label ?? row.feature_key}</span>
                      <span className="mx-1.5 text-muted-foreground">·</span>
                      <span
                        className={cn(
                          "font-semibold uppercase tracking-[0.12em] text-[11px]",
                          tone,
                        )}
                      >
                        {row.action}
                      </span>
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {row.changed_by_email ?? "system"} · {when.toLocaleString()}
                    </p>
                  </div>
                  <ActIcon className={cn("h-4 w-4 shrink-0", tone)} />
                </li>
              );
            })}
          </ul>
        )}

        {historyHasMore && history.length > 0 && (
          <div className="mt-4 flex justify-center">
            <button
              onClick={() => loadMoreHistory(false)}
              disabled={historyLoading}
              className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground hover:bg-emerald-500/20 disabled:opacity-50"
            >
              {historyLoading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <History className="h-3.5 w-3.5" />
              )}
              Load more
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
