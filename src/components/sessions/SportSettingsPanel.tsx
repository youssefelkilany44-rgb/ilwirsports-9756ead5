/**
 * Dynamic per-sport settings panel rendered inside the session-creation
 * wizard's Settings step. Reads its shape from `SPORT_SETTINGS` and stores
 * selections in a plain Record persisted to `sessions.sport_settings` jsonb.
 *
 * Visual is intentionally consistent with the rest of the wizard — same
 * `Pill` button feel, soft sport-tone glow header, no heavy motion (respects
 * the user's motion preference).
 */
import { useMemo } from "react";
import { motion } from "framer-motion";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { getSportSchema, PILLAR_QUOTES, type SportSettingGroup } from "@/lib/sport-settings";
import { getSportMeta } from "@/lib/allowed-sports";
import { useMotionPreference } from "@/hooks/use-motion-preference";

type Value = Record<string, string | string[] | boolean>;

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
}: {
  group: SportSettingGroup;
  value: Value;
  onChange: (next: Value) => void;
}) {
  const raw = value[group.id];

  if (group.kind === "toggle") {
    const on = !!raw;
    return (
      <div>
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-mist">
          {group.label}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Pill active={on} onClick={() => onChange({ ...value, [group.id]: true })}>
            Yes
          </Pill>
          <Pill active={!on} onClick={() => onChange({ ...value, [group.id]: false })}>
            No
          </Pill>
        </div>
      </div>
    );
  }

  if (group.kind === "single") {
    const current = typeof raw === "string" ? raw : null;
    return (
      <div>
        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-mist">
          {group.label}
        </div>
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
      </div>
    );
  }

  // multi
  const arr = Array.isArray(raw) ? (raw as string[]) : [];
  return (
    <div>
      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-mist">
        {group.label}
      </div>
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
    </div>
  );
}

export function SportSettingsPanel({
  sportName,
  value,
  onChange,
}: {
  sportName: string | null | undefined;
  value: Value;
  onChange: (next: Value) => void;
}) {
  const schema = getSportSchema(sportName);
  const meta = getSportMeta(sportName ?? null);
  const { reduced } = useMotionPreference();

  // Rotate one ILWIR pillar line per render-set; stable per sport.
  const quote = useMemo(() => {
    const pool = (schema?.encouragement?.length ? schema.encouragement : PILLAR_QUOTES);
    return pool[Math.floor(Math.random() * pool.length)];
  }, [sportName, schema]);

  if (!schema || !sportName) return null;
  const tone = meta?.tone ?? "emerald";

  return (
    <motion.section
      initial={reduced ? false : { opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="relative overflow-hidden rounded-3xl border border-border bg-card/60 p-4 backdrop-blur-xl"
      aria-label={`${sportName} settings`}
    >
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute -inset-px bg-gradient-to-br opacity-70 blur-2xl",
          TONE_GLOW[tone],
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
          <Group key={g.id} group={g} value={value} onChange={onChange} />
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
