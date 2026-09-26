import { useEffect, useMemo, useRef, useState } from "react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, AnimatePresence } from "framer-motion";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { ErrorState } from "@/components/ui/empty-state";
import {
  getMySportPrefs,
  getSportsCatalog,
  upsertMySportPrefs,
  resetMySportPrefs,
  TIME_BANDS,
  SKILL_LEVELS,
  type TimeBand,
} from "@/lib/sport-prefs.functions";
import {
  Loader2,
  Check,
  Moon,
  Sunrise,
  Sun,
  Sunset,
  AlertCircle,
  RotateCcw,
  ShieldAlert,
  Undo2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import { useUserId } from "@/hooks/use-user-id";
import { useMySportPrefs } from "@/hooks/use-my-sport-prefs";
import { assertSportPrefsActor, sportPrefsKey } from "@/lib/sport-prefs-scope";
import { getClientUserId } from "@/lib/require-auth-client";
import { readForSessionActor } from "@/lib/session-query-actor";

const BAND_META: Record<TimeBand, { labelKey: string; hintKey: string; icon: typeof Sun }> = {
  morning: { labelKey: "home.prefs.band.morning", hintKey: "home.prefs.band.morningHint", icon: Sunrise },
  afternoon: { labelKey: "home.prefs.band.afternoon", hintKey: "home.prefs.band.afternoonHint", icon: Sun },
  evening: { labelKey: "home.prefs.band.evening", hintKey: "home.prefs.band.eveningHint", icon: Sunset },
  late_night: { labelKey: "home.prefs.band.lateNight", hintKey: "home.prefs.band.lateNightHint", icon: Moon },
};

type PrefsCache = Awaited<ReturnType<typeof getMySportPrefs>>;

// Module-scope snapshot so the Undo flow survives the sheet being closed and
// reopened within the undo window (the Sheet content may unmount on close).
let pendingResetSnapshot: { snap: PrefsCache; expiresAt: number } | null = null;
const RESET_UNDO_WINDOW_MS = 8000;

export type PrefsField = "sports" | "skill" | "distance" | "bands" | "barakah";

export function DiscoveryPrefsSheet(props: DiscoveryPrefsSheetProps) {
  const actor = useUserId() ?? null;
  return <ActorDiscoveryPrefsSheet key={actor ?? "guest"} {...props} actor={actor} />;
}

type DiscoveryPrefsSheetProps = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  focusField?: PrefsField | null;
  initialReset?: boolean;
};

function ActorDiscoveryPrefsSheet({
  open,
  onOpenChange,
  focusField,
  initialReset,
  actor,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Scroll/focus this section when the sheet opens. */
  focusField?: PrefsField | null;
  /** When true, auto-show the reset confirmation panel on open. */
  initialReset?: boolean;
  actor: string | null;
}) {
  const { t } = useI18n();
  const fetchSportsCatalog = useServerFn(getSportsCatalog);
  const savePrefs = useServerFn(upsertMySportPrefs);
  const resetPrefs = useServerFn(resetMySportPrefs);
  const qc = useQueryClient();

  const prefsKey = sportPrefsKey(actor);
  const { data, isLoading, isError, refetch } = useMySportPrefs(open);

  // Public catalog: always loads even when the auth header hasn't hydrated.
  const { data: catalog } = useQuery({
    queryKey: ["sports-catalog"],
    queryFn: () => fetchSportsCatalog({ data: {} as any }),
    enabled: open,
    staleTime: 10 * 60_000,
    gcTime: 60 * 60_000,
  });

  const [favorites, setFavorites] = useState<string[]>([]);
  const [skill, setSkill] = useState<NonNullable<PrefsCache["prefs"]>["skill_level"]>("any");
  const [distance, setDistance] = useState<number>(15);
  const [bands, setBands] = useState<string[]>(["evening"]);
  const [barakah, setBarakah] = useState<boolean>(false);
  const [confirmingReset, setConfirmingReset] = useState(false);

  // Hydrate local state when sheet opens with fresh data.
  useEffect(() => {
    if (!data) return;
    const p = data.prefs;
    if (p) {
      setFavorites(p.favorite_sport_ids ?? []);
      setSkill(p.skill_level ?? "any");
      setDistance(p.preferred_distance_km ?? 15);
      setBands(p.preferred_time_bands?.length ? p.preferred_time_bands : ["evening"]);
      setBarakah(!!p.barakah_mode);
    }
  }, [data]);

  // Reset the confirmation step whenever the sheet is reopened.
  useEffect(() => {
    if (!open) setConfirmingReset(false);
    else if (initialReset) setConfirmingReset(true);
  }, [open, initialReset]);

  // Scroll the requested field into view once the sheet's content has rendered.
  useEffect(() => {
    if (!open || !focusField) return;
    const id = window.requestAnimationFrame(() => {
      const el = document.getElementById(`prefs-field-${focusField}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("ring-2", "ring-emerald-core/60", "rounded-2xl");
        window.setTimeout(() => {
          el.classList.remove("ring-2", "ring-emerald-core/60", "rounded-2xl");
        }, 1600);
      }
    });
    return () => window.cancelAnimationFrame(id);
  }, [open, focusField, isLoading]);

  const sports = catalog?.sports?.length ? catalog.sports : (data?.sports ?? []);
  const favSet = useMemo(() => new Set(favorites), [favorites]);

  const toggleFav = (id: string) => {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };
  const toggleBand = (b: string) => {
    setBands((prev) => (prev.includes(b) ? prev.filter((x) => x !== b) : [...prev, b]));
  };

  const canSave = !!actor && data !== undefined && favorites.length > 0;

  const invalidateRails = () => {
    qc.invalidateQueries({ queryKey: ["discovery-feed"] });
    qc.invalidateQueries({ queryKey: ["discovery-ai"] });
  };

  // ── Save with optimistic prefs cache update ──
  const mutation = useMutation({
    mutationKey: ["my-sport-prefs", "save", actor],
    mutationFn: () =>
      readForSessionActor(actor, () => savePrefs({
        data: {
          expected_user_id: actor,
          favorite_sport_ids: favorites,
          skill_level: skill,
          preferred_distance_km: distance,
          preferred_time_bands: bands.length ? bands : ["evening"],
          barakah_mode: barakah,
        } as any,
      })),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: prefsKey, exact: true });
      assertSportPrefsActor(actor);
      const previous = qc.getQueryData<PrefsCache>(prefsKey);
      const optimisticPrefs = {
        favorite_sport_ids: favorites,
        skill_level: skill,
        preferred_distance_km: distance,
        preferred_time_bands: bands.length ? bands : ["evening"],
        barakah_mode: barakah,
      };
      qc.setQueryData<PrefsCache>(prefsKey, (old) => ({
        actorId: actor,
        sports: old?.sports ?? sports,
        prefs: optimisticPrefs,
      }));
      return { previous, key: prefsKey };
    },
    onSuccess: () => {
      if (getClientUserId() !== actor) return;
      toast.success(t("home.prefs.saved"), {
        description: t("home.prefs.savedDescription"),
        action: {
          label: t("home.prefs.viewFilters"),
          onClick: () => {
            const el = document.getElementById("tuned-filters-chips");
            if (el) {
              el.scrollIntoView({ behavior: "smooth", block: "center" });
              el.classList.add("ring-2", "ring-emerald-core/60", "rounded-2xl");
              window.setTimeout(() => {
                el.classList.remove("ring-2", "ring-emerald-core/60", "rounded-2xl");
              }, 1600);
            }
          },
        },
      });
      invalidateRails();
      onOpenChange(false);
    },
    onError: (_e, _v, ctx) => {
      // Roll back the optimistic prefs write so chips/rails revert.
      if (ctx?.previous !== undefined) {
        qc.setQueryData(ctx.key, ctx.previous);
      } else if (ctx) {
        void qc.resetQueries({ queryKey: ctx.key, exact: true });
      }
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: prefsKey, exact: true });
    },
  });

  // ── Reset with optimistic clear + undo toast (cross-mount safe) ──
  const restorePrefsFromSnapshot = async (snapshot: PrefsCache) => {
    if (!actor || snapshot.actorId !== actor || getClientUserId() !== actor) return;
    if (!snapshot?.prefs) {
      qc.setQueryData(prefsKey, snapshot);
      invalidateRails();
      pendingResetSnapshot = null;
      setUndoTick((t) => t + 1);
      return;
    }
    const previous = qc.getQueryData<PrefsCache>(prefsKey);
    qc.setQueryData<PrefsCache>(prefsKey, snapshot);
    try {
      await readForSessionActor(actor, () => savePrefs({ data: { ...snapshot.prefs, expected_user_id: actor } as any }));
      const p = snapshot.prefs;
      setFavorites(p.favorite_sport_ids ?? []);
      setSkill(p.skill_level ?? "any");
      setDistance(p.preferred_distance_km ?? 15);
      setBands(p.preferred_time_bands?.length ? p.preferred_time_bands : ["evening"]);
      setBarakah(!!p.barakah_mode);
      invalidateRails();
      toast.success(t("home.prefs.restored"));
    } catch (e: any) {
      if (previous !== undefined) qc.setQueryData(prefsKey, previous);
      else void qc.resetQueries({ queryKey: prefsKey, exact: true });
      if (getClientUserId() === actor) toast.error(e?.message ?? t("home.prefs.restoreFailed"));
    } finally {
      if (pendingResetSnapshot?.snap === snapshot) pendingResetSnapshot = null;
      void qc.invalidateQueries({ queryKey: prefsKey, exact: true });
      setUndoTick((t) => t + 1);
    }
  };

  // Tick used to re-render when module-scope snapshot expires/changes,
  // so we can show/hide the inline undo banner inside the sheet.
  const [undoTick, setUndoTick] = useState(0);
  useEffect(() => {
    if (!open) return;
    if (!pendingResetSnapshot) return;
    const ms = Math.max(0, pendingResetSnapshot.expiresAt - Date.now());
    const t = setTimeout(() => {
      pendingResetSnapshot = null;
      setUndoTick((x) => x + 1);
    }, ms);
    return () => clearTimeout(t);
  }, [open, undoTick]);

  const resetMutation = useMutation({
    mutationKey: ["my-sport-prefs", "reset", actor],
    mutationFn: () => readForSessionActor(actor, () => resetPrefs({ data: { expected_user_id: actor } })),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: prefsKey, exact: true });
      assertSportPrefsActor(actor);
      const previous = qc.getQueryData<PrefsCache>(prefsKey);
      qc.setQueryData<PrefsCache>(prefsKey, (old) => ({
        actorId: actor,
        sports: old?.sports ?? sports,
        prefs: null,
      }));
      return { previous, key: prefsKey };
    },
    onSuccess: (_d, _v, ctx) => {
      if (getClientUserId() !== actor) return;
      setFavorites([]);
      setSkill("any");
      setDistance(10);
      setBands(["evening"]);
      setBarakah(false);
      invalidateRails();
      onOpenChange(false);
      const snap = ctx?.previous;
      if (snap?.prefs) {
        pendingResetSnapshot = { snap, expiresAt: Date.now() + RESET_UNDO_WINDOW_MS };
        setUndoTick((t) => t + 1);
      }
      toast.success(t("home.prefs.cleared"), {
        duration: RESET_UNDO_WINDOW_MS,
        action: snap?.prefs
          ? { label: t("home.prefs.undo"), onClick: () => void restorePrefsFromSnapshot(snap) }
          : undefined,
      });
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.previous !== undefined) {
        qc.setQueryData(ctx.key, ctx.previous);
      } else if (ctx) {
        void qc.resetQueries({ queryKey: ctx.key, exact: true });
      }
      setConfirmingReset(false);
    },
    onSettled: () => {
      qc.invalidateQueries({ queryKey: prefsKey, exact: true });
    },
  });

  const busy = !actor || data === undefined || mutation.isPending || resetMutation.isPending;
  const saveError = mutation.error as Error | null;
  const resetError = resetMutation.error as Error | null;

  // ── Auto-focus the inline save-error panel on failure ──
  const saveErrorRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!saveError) return;
    const el = saveErrorRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus({ preventScroll: true });
    });
  }, [saveError]);

  // Build a snapshot of the current form to detect "user edited after error".
  const formSig = JSON.stringify({ favorites, skill, distance, bands, barakah });
  const errorFormSigRef = useRef<string | null>(null);
  useEffect(() => {
    if (mutation.isError) {
      errorFormSigRef.current = formSig;
    }
    // When user changes any field after a failed save, clear the error so the
    // Save button becomes usable again.
    if (
      mutation.isError &&
      errorFormSigRef.current !== null &&
      errorFormSigRef.current !== formSig
    ) {
      mutation.reset();
      errorFormSigRef.current = null;
    }
  }, [formSig, mutation]);

  const saveBlockedByError = mutation.isError;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="flex max-h-[92vh] flex-col p-0 rounded-t-3xl border-emerald-core/20 bg-card overflow-hidden"
      >
        <div className="shrink-0 px-6 pt-6 pb-3 border-b border-border/40">
          <SheetHeader className="text-left">
            <SheetTitle className="flex items-center gap-2 font-display text-pearl">
              <DiamondIcon className="h-4 w-4 text-gold" />
              {t("home.prefs.title")}
            </SheetTitle>
            <SheetDescription className="text-mist">
              {t("home.prefs.description")}
            </SheetDescription>
          </SheetHeader>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-10 flex-1 items-center">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-glow" />
          </div>
        ) : !data ? (
          <ErrorState
            title={t("home.error.title")}
            description={t("home.retryDescription")}
            action={<Button onClick={() => void refetch()} disabled={!actor}>{t("home.retry")}</Button>}
          />
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-6" data-testid="prefs-scroll-container">
            {isError && (
              <ErrorState
                title={t("home.error.title")}
                description={t("home.retryDescription")}
                action={<Button onClick={() => void refetch()}>{t("home.retry")}</Button>}
              />
            )}
            {/* Favorite sports */}
            <section id="prefs-field-sports">
              <Label className="text-[10px] font-semibold uppercase tracking-[0.25em] text-mist">
                {t("home.prefs.favoriteSports")}
              </Label>
              <div className="mt-2 flex flex-wrap gap-2">
                {sports.map((s) => {
                  const active = favSet.has(s.id);
                  return (
                    <motion.button
                      key={s.id}
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={() => toggleFav(s.id)}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors",
                        active
                          ? "border-emerald-core bg-emerald-core/15 text-emerald-glow shadow-emerald-soft"
                          : "border-border bg-graphite/40 text-mist hover:border-emerald-core/40",
                      )}
                    >
                      {active && <Check className="mr-1 inline h-3 w-3" />}
                      {s.name}
                    </motion.button>
                  );
                })}
                {sports.length === 0 && (
                  <p className="text-[12px] text-mist">{t("home.prefs.noSports")}</p>
                )}
              </div>
            </section>

            {/* Skill level */}
            <section id="prefs-field-skill">
              <Label className="text-[10px] font-semibold uppercase tracking-[0.25em] text-mist">
                {t("home.prefs.skillLevel")}
              </Label>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {SKILL_LEVELS.map((lvl) => {
                  const active = skill === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSkill(lvl)}
                      className={cn(
                        "rounded-xl border px-2 py-2 text-[11px] font-semibold capitalize transition-colors",
                        active
                          ? "border-gold bg-gold/15 text-gold"
                          : "border-border bg-graphite/40 text-mist",
                      )}
                    >
                      {t(`home.prefs.skill.${lvl}`)}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Distance */}
            <section id="prefs-field-distance">
              <div className="flex items-baseline justify-between">
                <Label className="text-[10px] font-semibold uppercase tracking-[0.25em] text-mist">
                  {t("home.prefs.discoveryRadius")}
                </Label>
                <span className="font-display text-base font-bold text-pearl">
                  {t("home.prefs.distance", { distance })}
                </span>
              </div>
              <Slider
                className="mt-3"
                value={[distance]}
                min={1}
                max={50}
                step={1}
                onValueChange={(v) => setDistance(v[0] ?? 15)}
              />
              <p className="mt-1 text-[11px] text-mist">
                {t("home.prefs.radiusDescription")}
              </p>
            </section>

            {/* Time bands */}
            <section id="prefs-field-bands">
              <Label className="text-[10px] font-semibold uppercase tracking-[0.25em] text-mist">
                {t("home.prefs.playTime")}
              </Label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {TIME_BANDS.map((b) => {
                  const meta = BAND_META[b];
                  const Icon = meta.icon;
                  const active = bands.includes(b);
                  return (
                    <button
                      key={b}
                      type="button"
                      onClick={() => toggleBand(b)}
                      className={cn(
                        "flex items-center gap-2 rounded-2xl border p-3 text-left transition-colors",
                        active
                          ? "border-emerald-core bg-emerald-core/10"
                          : "border-border bg-graphite/40",
                      )}
                    >
                      <div
                        className={cn(
                          "grid h-9 w-9 place-items-center rounded-xl",
                          active ? "bg-emerald-core/20 text-emerald-glow" : "bg-muted text-mist",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[12px] font-semibold text-pearl">{t(meta.labelKey)}</p>
                        <p className="text-[10px] text-mist">{t(meta.hintKey)}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Barakah mode */}
            <section
              id="prefs-field-barakah"
              className="flex items-center justify-between rounded-2xl border border-gold/30 bg-gold/5 p-4"
            >
              <div className="min-w-0 pr-3">
                <p className="font-display text-sm font-bold text-pearl">{t("home.prefs.barakahMode")}</p>
                <p className="mt-0.5 text-[11px] text-mist">
                  {t("home.prefs.barakahDescription")}
                </p>
              </div>
              <Switch checked={barakah} onCheckedChange={setBarakah} />
            </section>

            {!canSave && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-[11px] text-amber-200"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{t("home.prefs.pickSport")}</span>
              </div>
            )}

            {/* Inline Undo banner — visible if user reopens sheet during the
                undo window after a reset. */}
            <AnimatePresence>
              {pendingResetSnapshot && pendingResetSnapshot.snap.actorId === actor && !!actor && open && (
                <motion.div
                  key="undo-banner"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="flex items-start gap-2 rounded-2xl border border-emerald-core/40 bg-emerald-core/10 p-3 text-[11px] text-emerald-glow"
                >
                  <Undo2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-pearl">{t("home.prefs.resetNotice")}</p>
                    <p className="mt-0.5 text-mist">
                      {t("home.prefs.restoreNotice")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const s = pendingResetSnapshot?.snap;
                      if (s) void restorePrefsFromSnapshot(s);
                    }}
                    className="rounded-full border border-emerald-core/50 bg-emerald-core/20 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-glow"
                  >
                    {t("home.prefs.undo")}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Inline save error */}
            <AnimatePresence>
              {saveError && (
                <motion.div
                  key="save-error"
                  ref={saveErrorRef as any}
                  tabIndex={-1}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  role="alert"
                  aria-live="assertive"
                  className="rounded-2xl border border-red-500/40 bg-red-500/10 p-3 text-[11px] text-red-200 outline-none ring-2 ring-red-500/30"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{t("home.prefs.saveFailed")}</p>
                      <p className="mt-0.5 break-words font-mono text-[10.5px] text-red-100/90">
                        {saveError.message || t("home.error.unknown")}
                      </p>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            mutation.reset();
                            mutation.mutate();
                          }}
                          className="rounded-full border border-red-300/40 bg-red-500/20 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-red-50"
                        >
                          {t("home.retry")}
                        </button>
                        <button
                          type="button"
                          onClick={() => mutation.reset()}
                          className="rounded-full border border-red-300/30 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-red-100/80"
                        >
                          {t("home.prefs.dismiss")}
                        </button>
                      </div>
                      <p className="mt-2 text-[10px] text-red-100/70">
                        {t("home.prefs.saveLocked")}
                      </p>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Inline reset error */}
            <AnimatePresence>
              {resetError && !resetMutation.isPending && (
                <motion.div
                  key="reset-error"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  role="alert"
                  className="rounded-2xl border border-red-500/40 bg-red-500/10 p-3 text-[11px] text-red-200"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{t("home.prefs.resetFailed")}</p>
                      <p className="mt-0.5 break-words font-mono text-[10.5px] text-red-100/90">
                        {resetError.message || t("home.error.unknown")}
                      </p>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Reset confirmation panel */}
            <AnimatePresence>
              {confirmingReset && (
                <motion.div
                  key="reset-confirm"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-[12px] text-amber-100"
                >
                  <div className="flex items-start gap-2">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-amber-50">{t("home.prefs.confirmReset")}</p>
                      <p className="mt-0.5 text-[11px] text-amber-100/80">
                        {t("home.prefs.confirmResetDescription")}
                      </p>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmingReset(false);
                            resetMutation.mutate();
                          }}
                          disabled={busy}
                          className="inline-flex items-center gap-1 rounded-full border border-amber-300/50 bg-amber-500/25 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-50"
                        >
                          <RotateCcw className="h-3 w-3" /> {t("home.prefs.confirmResetButton")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmingReset(false)}
                          className="rounded-full border border-amber-300/30 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-100/80"
                        >
                          {t("home.prefs.cancel")}
                        </button>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            </div>

            <div
              data-testid="prefs-action-footer"
              className="shrink-0 border-t border-border bg-card/95 px-6 py-3 backdrop-blur flex flex-col gap-2"
            >
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  className="flex-1"
                  onClick={() => onOpenChange(false)}
                  disabled={busy}
                >
                  {t("home.prefs.cancel")}
                </Button>
                <Button
                  className="flex-1 bg-gradient-emerald text-primary-foreground"
                  onClick={() => mutation.mutate()}
                  disabled={busy || !canSave || saveBlockedByError}
                  title={
                    saveBlockedByError
                      ? t("home.prefs.resolveErrorTitle")
                      : undefined
                  }
                >
                  {mutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : saveBlockedByError ? (
                    <span className="inline-flex items-center gap-1.5">
                      <AlertCircle className="h-4 w-4" /> {t("home.prefs.resolveError")}
                    </span>
                  ) : (
                    t("home.prefs.save")
                  )}
                </Button>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirmingReset((v) => !v)}
                disabled={busy}
                className="self-center text-[11px] text-mist hover:text-pearl"
              >
                {resetMutation.isPending ? (
                  <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                ) : confirmingReset ? (
                  <Undo2 className="mr-1 h-3 w-3" />
                ) : (
                  <RotateCcw className="mr-1 h-3 w-3" />
                )}
                {confirmingReset ? t("home.prefs.hideReset") : t("home.prefs.resetDefaults")}
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
