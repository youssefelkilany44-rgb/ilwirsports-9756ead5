import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion } from "framer-motion";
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
import {
  getMySportPrefs,
  upsertMySportPrefs,
  resetMySportPrefs,
  TIME_BANDS,
  SKILL_LEVELS,
  type TimeBand,
} from "@/lib/sport-prefs.functions";
import { Loader2, Check, Sparkles, Moon, Sunrise, Sun, Sunset, AlertCircle, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const BAND_META: Record<TimeBand, { label: string; hint: string; icon: typeof Sun }> = {
  morning: { label: "Morning", hint: "5–11 AM", icon: Sunrise },
  afternoon: { label: "Afternoon", hint: "12–4 PM", icon: Sun },
  evening: { label: "Evening", hint: "5–9 PM", icon: Sunset },
  late_night: { label: "Late Night", hint: "10 PM+", icon: Moon },
};

export function DiscoveryPrefsSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const fetchPrefs = useServerFn(getMySportPrefs);
  const savePrefs = useServerFn(upsertMySportPrefs);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["my-sport-prefs"],
    queryFn: () => fetchPrefs({ data: {} as any }),
    enabled: open,
    staleTime: 60_000,
  });

  const [favorites, setFavorites] = useState<string[]>([]);
  const [skill, setSkill] = useState<string>("any");
  const [distance, setDistance] = useState<number>(10);
  const [bands, setBands] = useState<string[]>(["evening"]);
  const [barakah, setBarakah] = useState<boolean>(false);

  // Hydrate local state when sheet opens with fresh data.
  useEffect(() => {
    if (!data) return;
    const p = data.prefs;
    if (p) {
      setFavorites(p.favorite_sport_ids ?? []);
      setSkill(p.skill_level ?? "any");
      setDistance(p.preferred_distance_km ?? 10);
      setBands(p.preferred_time_bands?.length ? p.preferred_time_bands : ["evening"]);
      setBarakah(!!p.barakah_mode);
    }
  }, [data]);

  const sports = data?.sports ?? [];
  const favSet = useMemo(() => new Set(favorites), [favorites]);

  const toggleFav = (id: string) => {
    setFavorites((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };
  const toggleBand = (b: string) => {
    setBands((prev) => (prev.includes(b) ? prev.filter((x) => x !== b) : [...prev, b]));
  };

  const resetPrefs = useServerFn(resetMySportPrefs);
  const canSave = favorites.length > 0;

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["my-sport-prefs"] });
    qc.invalidateQueries({ queryKey: ["discovery-feed"] });
    qc.invalidateQueries({ queryKey: ["discovery-ai"] });
  };

  const mutation = useMutation({
    mutationKey: ["my-sport-prefs", "save"],
    mutationFn: () => {
      const id = toast.loading("Updating your feed…");
      return savePrefs({
        data: {
          favorite_sport_ids: favorites,
          skill_level: skill,
          preferred_distance_km: distance,
          preferred_time_bands: bands.length ? bands : ["evening"],
          barakah_mode: barakah,
        } as any,
      }).finally(() => toast.dismiss(id));
    },
    onSuccess: () => {
      toast.success("Feed tuned to your style");
      invalidateAll();
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Couldn't save your prefs"),
  });

  const resetMutation = useMutation({
    mutationKey: ["my-sport-prefs", "reset"],
    mutationFn: () => {
      const id = toast.loading("Re-personalizing your feed…");
      return resetPrefs({ data: {} as any }).finally(() => toast.dismiss(id));
    },
    onSuccess: () => {
      setFavorites([]);
      setSkill("any");
      setDistance(10);
      setBands(["evening"]);
      setBarakah(false);
      toast.success("Preferences cleared — feed is fresh");
      invalidateAll();
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Couldn't reset your prefs"),
  });
  const busy = mutation.isPending || resetMutation.isPending;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-[92vh] overflow-y-auto rounded-t-3xl border-emerald-core/20 bg-card"
      >
        <SheetHeader className="text-left">
          <SheetTitle className="flex items-center gap-2 font-display text-pearl">
            <Sparkles className="h-4 w-4 text-gold" />
            Tune your feed
          </SheetTitle>
          <SheetDescription className="text-mist">
            We use this to surface sessions that actually fit you — sport, skill, distance, time of day.
          </SheetDescription>
        </SheetHeader>

        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-glow" />
          </div>
        ) : (
          <div className="mt-4 space-y-6 pb-6">
            {/* Favorite sports */}
            <section>
              <Label className="text-[10px] font-semibold uppercase tracking-[0.25em] text-mist">
                Favorite sports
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
                  <p className="text-[12px] text-mist">No sports loaded yet.</p>
                )}
              </div>
            </section>

            {/* Skill level */}
            <section>
              <Label className="text-[10px] font-semibold uppercase tracking-[0.25em] text-mist">
                Skill level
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
                      {lvl}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Distance */}
            <section>
              <div className="flex items-baseline justify-between">
                <Label className="text-[10px] font-semibold uppercase tracking-[0.25em] text-mist">
                  Preferred distance
                </Label>
                <span className="font-display text-base font-bold text-pearl">{distance} km</span>
              </div>
              <Slider
                className="mt-3"
                value={[distance]}
                min={1}
                max={50}
                step={1}
                onValueChange={(v) => setDistance(v[0] ?? 10)}
              />
              <p className="mt-1 text-[11px] text-mist">
                We'll prioritise sessions within {distance} km of you.
              </p>
            </section>

            {/* Time bands */}
            <section>
              <Label className="text-[10px] font-semibold uppercase tracking-[0.25em] text-mist">
                When you usually play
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
                        <p className="text-[12px] font-semibold text-pearl">{meta.label}</p>
                        <p className="text-[10px] text-mist">{meta.hint}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Barakah mode */}
            <section className="flex items-center justify-between rounded-2xl border border-gold/30 bg-gold/5 p-4">
              <div className="min-w-0 pr-3">
                <p className="font-display text-sm font-bold text-pearl">Barakah mode</p>
                <p className="mt-0.5 text-[11px] text-mist">
                  Surface Fajr club + early-morning sessions and dua reminders.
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
                <span>Pick at least one favorite sport so we know what to surface.</span>
              </div>
            )}

            <div className="sticky bottom-0 -mx-6 flex flex-col gap-2 border-t border-border bg-card/95 px-6 py-3 backdrop-blur">
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  className="flex-1"
                  onClick={() => onOpenChange(false)}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button
                  className="flex-1 bg-gradient-emerald text-primary-foreground"
                  onClick={() => mutation.mutate()}
                  disabled={busy || !canSave}
                >
                  {mutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "Save preferences"
                  )}
                </Button>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => resetMutation.mutate()}
                disabled={busy}
                className="self-center text-[11px] text-mist hover:text-pearl"
              >
                {resetMutation.isPending ? (
                  <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                ) : (
                  <RotateCcw className="mr-1 h-3 w-3" />
                )}
                Reset to defaults
              </Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
