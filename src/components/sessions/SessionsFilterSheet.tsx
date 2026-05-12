/**
 * SessionsFilterSheet — premium bottom-sheet for advanced filters.
 *
 * Surfaces every "secondary" filter (skill, gender, visibility, distance,
 * sort, distance unit/precision, barakah, has-slots) inside one elegant
 * drawer so the main Sessions page stays breathable. Designed to feel like
 * a luxury product configurator: grouped, large tap targets, soft emerald
 * accents, and a sticky apply footer.
 */
import * as React from "react";
import { motion } from "framer-motion";
import { Moon, X, RefreshCcw, Sparkles } from "lucide-react";
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
} from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { tap, transitions } from "@/lib/motion";
import type { DistancePrecision, DistanceUnit } from "@/lib/distance";

export type SkillFilter = "any" | "beginner" | "intermediate" | "advanced" | "pro";
export type GenderFilter = "any" | "male" | "female";
export type VisibilityFilter = "any" | "public" | "club";
export type SortMode = "soonest" | "nearest";

const SKILLS: { v: SkillFilter; label: string }[] = [
  { v: "any", label: "All skills" },
  { v: "beginner", label: "Beginner" },
  { v: "intermediate", label: "Intermediate" },
  { v: "advanced", label: "Advanced" },
  { v: "pro", label: "Pro" },
];
const GENDERS: { v: GenderFilter; label: string }[] = [
  { v: "any", label: "Mixed" },
  { v: "male", label: "Men" },
  { v: "female", label: "Women" },
];
const VISIBILITIES: { v: VisibilityFilter; label: string }[] = [
  { v: "any", label: "All access" },
  { v: "public", label: "Public" },
  { v: "club", label: "Club" },
];
const RADII = [5, 10, 25, 50, 100] as const;

export interface SessionsFilterValues {
  skill: SkillFilter;
  gender: GenderFilter;
  visibility: VisibilityFilter;
  radiusKm: number;
  sortMode: SortMode;
  distanceUnit: DistanceUnit;
  distancePrecision: DistancePrecision;
  barakah: boolean;
  liveOnly: boolean;
}

export const DEFAULT_FILTERS: SessionsFilterValues = {
  skill: "any",
  gender: "any",
  visibility: "any",
  radiusKm: 50,
  sortMode: "soonest",
  distanceUnit: "auto",
  distancePrecision: 0.5,
  barakah: false,
  liveOnly: false,
};

export function activeFilterCount(v: SessionsFilterValues): number {
  let n = 0;
  if (v.skill !== "any") n++;
  if (v.gender !== "any") n++;
  if (v.visibility !== "any") n++;
  if (v.radiusKm !== 50) n++;
  if (v.sortMode !== "soonest") n++;
  if (v.barakah) n++;
  if (v.liveOnly) n++;
  return n;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  values: SessionsFilterValues;
  onChange: (next: SessionsFilterValues) => void;
}

export function SessionsFilterSheet({ open, onOpenChange, values, onChange }: Props) {
  const [draft, setDraft] = React.useState(values);
  React.useEffect(() => {
    if (open) setDraft(values);
  }, [open, values]);

  const apply = () => {
    onChange(draft);
    onOpenChange(false);
  };
  const reset = () => setDraft(DEFAULT_FILTERS);

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[88vh] border-t border-[var(--hairline-strong,_var(--border))] bg-[var(--obsidian)] px-0">
        <div className="relative flex items-center justify-between px-5 pt-2 pb-3">
          <DrawerTitle className="font-display text-lg font-bold text-pearl">
            Filters
          </DrawerTitle>
          <button
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist active:scale-95 transition"
          >
            <X className="h-4 w-4" />
          </button>
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 -top-2 h-12"
            style={{
              background:
                "radial-gradient(60% 100% at 50% 0%, color-mix(in oklab, var(--emerald-glow) 14%, transparent) 0%, transparent 70%)",
            }}
          />
        </div>

        <div className="overflow-y-auto px-5 pb-2">
          <Group label="Sort by">
            <SegmentRow>
              {(["soonest", "nearest"] as SortMode[]).map((m) => (
                <Seg
                  key={m}
                  active={draft.sortMode === m}
                  onClick={() => setDraft({ ...draft, sortMode: m })}
                >
                  {m === "soonest" ? "Soonest" : "Nearest"}
                </Seg>
              ))}
            </SegmentRow>
          </Group>

          <Group label="Distance" hint={`Within ${draft.radiusKm} km`}>
            <SegmentRow wrap>
              {RADII.map((r) => (
                <Seg
                  key={r}
                  active={draft.radiusKm === r}
                  onClick={() => setDraft({ ...draft, radiusKm: r })}
                >
                  {r} km
                </Seg>
              ))}
            </SegmentRow>
          </Group>

          <Group label="Skill level">
            <SegmentRow wrap>
              {SKILLS.map((o) => (
                <Seg
                  key={o.v}
                  active={draft.skill === o.v}
                  onClick={() => setDraft({ ...draft, skill: o.v })}
                >
                  {o.label}
                </Seg>
              ))}
            </SegmentRow>
          </Group>

          <Group label="Gender">
            <SegmentRow>
              {GENDERS.map((o) => (
                <Seg
                  key={o.v}
                  active={draft.gender === o.v}
                  onClick={() => setDraft({ ...draft, gender: o.v })}
                >
                  {o.label}
                </Seg>
              ))}
            </SegmentRow>
          </Group>

          <Group label="Access">
            <SegmentRow>
              {VISIBILITIES.map((o) => (
                <Seg
                  key={o.v}
                  active={draft.visibility === o.v}
                  onClick={() => setDraft({ ...draft, visibility: o.v })}
                >
                  {o.label}
                </Seg>
              ))}
            </SegmentRow>
          </Group>

          <Group label="Vibe">
            <div className="flex flex-wrap gap-2">
              <Toggle
                active={draft.liveOnly}
                onClick={() => setDraft({ ...draft, liveOnly: !draft.liveOnly })}
                icon={<Sparkles className="h-3.5 w-3.5" />}
              >
                Has open slots
              </Toggle>
              <Toggle
                active={draft.barakah}
                tone="gold"
                onClick={() => setDraft({ ...draft, barakah: !draft.barakah })}
                icon={<Moon className="h-3.5 w-3.5" />}
              >
                Barakah · prayer break
              </Toggle>
            </div>
          </Group>

          <Group label="Distance display">
            <div className="space-y-2">
              <SegmentRow>
                {(["auto", "km", "mi"] as DistanceUnit[]).map((u) => (
                  <Seg
                    key={u}
                    active={draft.distanceUnit === u}
                    onClick={() => setDraft({ ...draft, distanceUnit: u })}
                  >
                    {u === "auto" ? "Auto" : u.toUpperCase()}
                  </Seg>
                ))}
              </SegmentRow>
              <SegmentRow>
                {([0.1, 0.5, 1] as DistancePrecision[]).map((p) => (
                  <Seg
                    key={p}
                    active={draft.distancePrecision === p}
                    onClick={() => setDraft({ ...draft, distancePrecision: p })}
                  >
                    ±{p} km
                  </Seg>
                ))}
              </SegmentRow>
            </div>
          </Group>
          <p className="sr-only" aria-live="polite">
            {activeFilterCount(draft) === 0
              ? "No filters selected"
              : `${activeFilterCount(draft)} ${activeFilterCount(draft) === 1 ? "filter" : "filters"} selected`}
          </p>
        </div>

        <div
          className="sticky bottom-0 mt-2 flex items-center gap-3 border-t border-border bg-[var(--obsidian)]/95 px-5 py-4 backdrop-blur-xl"
          style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}
        >
          <button
            type="button"
            onClick={reset}
            aria-label="Reset all filters to defaults"
            className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-[12px] font-semibold uppercase tracking-[0.2em] text-mist hover:text-pearl transition active:scale-95 focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:outline-none"
          >
            <RefreshCcw className="h-3.5 w-3.5" aria-hidden="true" /> Reset
          </button>
          <motion.button
            type="button"
            whileTap={tap}
            transition={transitions.spring}
            onClick={apply}
            aria-label={`Apply filters and show results${activeFilterCount(draft) > 0 ? `, ${activeFilterCount(draft)} active` : ""}`}
            className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-gradient-emerald text-[12px] font-bold uppercase tracking-[0.22em] text-primary-foreground glow-emerald-md premium-shine focus-visible:ring-2 focus-visible:ring-pearl focus-visible:outline-none"
          >
            Show results
          </motion.button>
        </div>
      </DrawerContent>
    </Drawer>
  );
}

function Group({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const labelId = React.useId();
  return (
    <section
      role="group"
      aria-labelledby={labelId}
      className="mt-4 first:mt-1"
    >
      <div className="mb-2 flex items-baseline justify-between">
        <p
          id={labelId}
          className="text-[10px] font-bold uppercase tracking-[0.28em] text-mist"
        >
          {label}
        </p>
        {hint && <span className="text-[10px] text-mist/70" aria-live="polite">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

function SegmentRow({
  children,
  wrap = false,
}: {
  children: React.ReactNode;
  wrap?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex gap-2",
        wrap
          ? "flex-wrap"
          : "overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
      )}
    >
      {children}
    </div>
  );
}

function Seg({
  children,
  active,
  onClick,
}: {
  children: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!active}
      className={cn(
        "shrink-0 rounded-full border px-4 py-2 text-[12px] font-semibold tracking-tight transition active:scale-[0.96] focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:outline-none",
        active
          ? "border-[var(--border-active-emerald,_color-mix(in_oklab,var(--emerald-glow)_60%,transparent))] bg-emerald-core/15 text-emerald-glow shadow-[0_0_22px_-8px_color-mix(in_oklab,var(--emerald-glow)_55%,transparent)]"
          : "border-border bg-card text-mist hover:text-pearl",
      )}
    >
      {children}
    </button>
  );
}

function Toggle({
  children,
  active,
  onClick,
  icon,
  tone = "emerald",
}: {
  children: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
  icon?: React.ReactNode;
  tone?: "emerald" | "gold";
}) {
  const isGold = tone === "gold";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!active}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[12px] font-semibold transition active:scale-[0.96] focus-visible:ring-2 focus-visible:outline-none",
        isGold ? "focus-visible:ring-gold" : "focus-visible:ring-emerald-glow",
        active
          ? isGold
            ? "border-[color:color-mix(in_oklab,var(--gold)_55%,transparent)] bg-gold/12 text-gold shadow-[0_0_22px_-8px_color-mix(in_oklab,var(--gold)_55%,transparent)]"
            : "border-[var(--border-active-emerald,_color-mix(in_oklab,var(--emerald-glow)_60%,transparent))] bg-emerald-core/15 text-emerald-glow shadow-[0_0_22px_-8px_color-mix(in_oklab,var(--emerald-glow)_55%,transparent)]"
          : "border-border bg-card text-mist hover:text-pearl",
      )}
    >
      {icon}
      {children}
    </button>
  );
}
