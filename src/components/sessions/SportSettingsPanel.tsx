/**
 * Dynamic per-sport settings panel rendered inside the session-creation
 * wizard's Settings step. Reads its shape from `SPORT_SETTINGS` and stores
 * selections in a plain Record persisted to `sessions.sport_settings` jsonb.
 *
 * - Deterministic quote per sport (no random → no SSR/CSR hydration flicker).
 * - Glow + enter animations gated by `useMotionPreference()` so the manual
 *   "reduce motion" toggle (and OS prefers-reduced-motion) fully disables
 *   accent pulsing.
 * - Surfaces per-group cross-field validation errors from
 *   `validateSportSettings()` so invalid combinations are visible at the
 *   exact group that broke a rule.
 */
import { useMemo } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getSportSchema,
  PILLAR_QUOTES,
  validateSportSettings,
  type SportSettingGroup,
  type SportSettingsValue,
} from "@/lib/sport-settings";
import { getSportMeta } from "@/lib/allowed-sports";
import { useMotionPreference } from "@/hooks/use-motion-preference";

const TONE_GLOW: Record<string, string> = {
  emerald: "from-emerald-core/25 via-transparent to-transparent",
  gold: "from-gold/25 via-transparent to-transparent",
  sky: "from-sky-400/25 via-transparent to-transparent",
  rose: "from-rose-400/25 via-transparent to-transparent",
  violet: "from-violet-400/25 via-transparent to-transparent",
  amber: "from-amber-400/25 via-transparent to-transparent",
  cyan: "from-cyan-400/25 via-transparent to-transparent",
  lime: "from-lime-400/25 via-transparent to-transparent",
};

const TONE_ACCENT: Record<string, string> = {
  emerald: "text-emerald-glow",
  gold: "text-gold",
  sky: "text-sky-300",
  rose: "text-rose-300",
  violet: "text-violet-300",
  amber: "text-amber-300",
  cyan: "text-cyan-300",
  lime: "text-lime-300",
};

/** Stable hash so the rotating quote is deterministic per sport. */
function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "h-9 rounded-full px-3 text-[12px] font-semibold transition-all border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/60",
        active
          ? "border-emerald-core/60 bg-emerald-core/15 text-emerald-glow shadow-[0_0_18px_-6px_rgba(16,185,129,0.55)]"
          : "border-border/70 bg-card/50 text-pearl hover:border-emerald-core/40",
      )}
    >
      {children}
    </button>
  );
}

function Group({
  group,
  value,
  onChange,
  error,
}: {
  group: SportSettingGroup;
  value: SportSettingsValue;
  onChange: (next: SportSettingsValue) => void;
  error?: string;
}) {
  const raw = value[group.id];

  let body: React.ReactNode;
  if (group.kind === "toggle") {
    const on = !!raw;
    body = (
      <div className="grid grid-cols-2 gap-1.5">
        <Pill active={on} onClick={() => onChange({ ...value, [group.id]: true })}>
          Yes
        </Pill>
        <Pill active={!on} onClick={() => onChange({ ...value, [group.id]: false })}>
          No
        </Pill>
      </div>
    );
  } else if (group.kind === "single") {
    const current = typeof raw === "string" ? raw : null;
    body = (
      <div className="flex flex-wrap gap-1.5">
        {group.options?.map((o) => (
          <Pill
            key={o.v}
            active={current === o.v}
            onClick={() => {
              const next = { ...value };
              if (current === o.v) delete next[group.id];
              else next[group.id] = o.v;
              onChange(next);
            }}
          >
            {o.l}
          </Pill>
        ))}
      </div>
    );
  } else {
    const arr = Array.isArray(raw) ? (raw as string[]) : [];
    body = (
      <div className="flex flex-wrap gap-1.5">
        {group.options?.map((o) => {
          const active = arr.includes(o.v);
          return (
            <Pill
              key={o.v}
              active={active}
              onClick={() => {
                const next = { ...value };
                const nextArr = active ? arr.filter((v) => v !== o.v) : [...arr, o.v];
                if (nextArr.length) next[group.id] = nextArr;
                else delete next[group.id];
                onChange(next);
              }}
            >
              {o.l}
            </Pill>
          );
        })}
      </div>
    );
  }

  return (
    <div>
      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-mist">
        {group.label}
      </div>
      {body}
      {error && (
        <p
          role="alert"
          className="mt-1.5 flex items-start gap-1.5 text-[11px] font-medium text-amber-300"
        >
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

export function SportSettingsPanel({
  sportName,
  value,
  onChange,
}: {
  sportName: string | null | undefined;
  value: SportSettingsValue;
  onChange: (next: SportSettingsValue) => void;
}) {
  const schema = getSportSchema(sportName);
  const meta = getSportMeta(sportName ?? null);
  const { reduced } = useMotionPreference();

  const quote = useMemo(() => {
    const pool = schema?.encouragement?.length ? schema.encouragement : PILLAR_QUOTES;
    const idx = hash(sportName ?? "ilwir") % pool.length;
    return pool[idx];
  }, [sportName, schema]);

  const errors = useMemo(
    () => validateSportSettings(sportName, value),
    [sportName, value],
  );

  if (!schema || !sportName) return null;
  const tone = meta?.tone ?? "emerald";

  return (
    <motion.section
      // Disable enter animation entirely under reduced motion to avoid any
      // flash; otherwise a single, quick spring.
      initial={reduced ? false : { opacity: 0, y: 6 }}
      animate={reduced ? undefined : { opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="relative overflow-hidden rounded-3xl border border-border bg-card/60 p-4 backdrop-blur-xl"
      aria-label={`${sportName} settings`}
    >
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute -inset-px bg-gradient-to-br blur-2xl transition-opacity duration-500",
          TONE_GLOW[tone],
          // Steady opacity (no pulse) under reduced motion, soft glow otherwise.
          reduced ? "opacity-40" : "opacity-70",
        )}
      />
      <header className="relative flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-lg leading-none">{meta?.emoji ?? "🏟️"}</span>
            <h3 className="font-display text-[15px] font-bold text-pearl">
              {sportName} settings
            </h3>
          </div>
          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-mist">
            <Sparkles className={cn("h-3 w-3", TONE_ACCENT[tone])} />
            {schema.aiHint}
          </p>
        </div>
      </header>

      <div className="relative mt-4 space-y-4">
        {schema.groups.map((g) => (
          <Group
            key={g.id}
            group={g}
            value={value}
            onChange={onChange}
            error={errors[g.id]}
          />
        ))}
      </div>

      <p
        className={cn(
          "relative mt-4 rounded-2xl border border-border/60 bg-onyx/40 px-3 py-2 text-[11px] italic text-mist",
          TONE_ACCENT[tone],
        )}
      >
        “{quote}”
      </p>
    </motion.section>
  );
}
