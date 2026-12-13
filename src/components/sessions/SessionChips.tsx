/**
 * SessionChips — single source of truth for the metadata chip strip
 * shown on every session surface (cards, detail page, map popup, hosting
 * tab, share previews, etc.).
 *
 * Rules baked in:
 *  - Smart priority: sport → access/visibility → payment → status →
 *    match format → skill → gender → extras → free-form tags.
 *  - Dedup + conflict suppression (e.g. Free hides "Pay at venue";
 *    Private hides Public/Club).
 *  - Per-category premium tone (emerald for sport, gold for payment,
 *    rose for private, amber for media, violet for unlisted, etc.).
 *  - Mobile-friendly wrap, max-chip cap with a "+N" overflow pill.
 *  - Optional fade/stagger entrance via framer-motion (auto-disabled
 *    when prefers-reduced-motion).
 *
 * This file is intentionally presentational — it takes a plain
 * `SessionChipInput` object and renders. Callers map their session
 * shape to the input via `toSessionChipInput()`.
 */
import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Flame, Crown, Shield, Lock, Unlock, // Link2 removed — visibility chips no longer rendered in the strip.
  Camera, Video, Moon, Repeat, Trophy, Users, CreditCard, Wallet, Banknote, Check, Zap, Settings2, Home, CloudSun } from "lucide-react";
import { cn } from "@/lib/utils";
import { getSportSchema } from "@/lib/sport-settings";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useI18n } from "@/lib/i18n";
import { ALLOWED_SPORTS } from "@/lib/allowed-sports";

// ---------------------------------------------------------------------------
// Types

export type SessionChipInput = {
  sport?: string | null;
  visibility?: "public" | "private" | "club" | "unlisted" | string | null;
  access?: "open" | "private" | string | null;
  joins_locked?: boolean | null;
  venue_type?: "indoor" | "outdoor" | string | null;
  fee_cents?: number | null;
  currency?: string | null;
  payment_mode?: "online" | "venue" | "free" | string | null;
  status?: string | null;
  is_live?: boolean | null;
  is_full?: boolean | null;
  is_completed?: boolean | null;
  game_template?: "casual" | "king_stay" | "league" | "mini_playoff" | string | null;
  play_format?: string | null;
  min_skill?: "beginner" | "intermediate" | "advanced" | "pro" | string | null;
  gender?: "any" | "male" | "female" | string | null;
  include_host?: boolean | null;
  photographer?: boolean | null;
  videographer?: boolean | null;
  prayer_break?: boolean | null;
  recurrence_rule?: string | null;
  verified_only?: boolean | null;
  mvp_enabled?: boolean | null;
  xp_enabled?: boolean | null;
  barakah_mode?: boolean | null;
  ai_moderated?: boolean | null;
  tags?: string[] | null;
  sport_name?: string | null;
  sport_settings?: Record<string, string | string[] | boolean> | null;
};

type Tone = "emerald" | "gold" | "rose" | "violet" | "amber" | "sky" | "cyan" | "neutral" | "muted";

type Group =
  | "sport"
  | "access"
  | "payment"
  | "status"
  | "format"
  | "skill"
  | "gender"
  | "extras"
  | "setting"
  | "tag";

type Chip = {
  key: string;
  label?: string;
  labelKey?: string;
  /** Optional translation key tried before the raw English `label`. */
  i18nKey?: string;
  group: Group;
  tone: Tone;
  icon?: React.ComponentType<{ className?: string }>;
  pulse?: boolean;
};

// ---------------------------------------------------------------------------
// Mapper — turns any of the session shapes the app uses into a normalized
// input. Accepts the loose union so callers don't have to coerce.

export function toSessionChipInput(s: any): SessionChipInput {
  if (!s) return {};
  const sport = s?.sports?.name ?? s?.sport ?? s?.sport_name ?? null;
  return {
    sport,
    visibility: s.visibility ?? null,
    access: s.access ?? null,
    joins_locked: s.joins_locked ?? null,
    venue_type: s.venue_type ?? null,
    fee_cents: typeof s.fee_cents === "number" ? s.fee_cents : null,
    currency: s.currency ?? null,
    payment_mode: s.payment_mode ?? null,
    status: s.status ?? null,
    is_live: s.is_live ?? null,
    is_full: s.is_full ?? null,
    is_completed: s.is_completed ?? null,
    game_template: s.game_template ?? null,
    play_format: s.play_format ?? null,
    min_skill: s.min_skill ?? s.skill_level ?? null,
    gender: s.gender ?? null,
    include_host: s.include_host ?? null,
    photographer: s.photographer ?? null,
    videographer: s.videographer ?? null,
    prayer_break: s.prayer_break ?? null,
    recurrence_rule: s.recurrence_rule ?? null,
    verified_only: s.verified_only ?? null,
    mvp_enabled: s.mvp_enabled ?? null,
    xp_enabled: s.xp_enabled ?? null,
    barakah_mode: s.barakah_mode ?? null,
    ai_moderated: s.ai_moderated ?? null,
    tags: Array.isArray(s.tags) ? s.tags : null,
    sport_name: sport ?? null,
    sport_settings:
      s.sport_settings && typeof s.sport_settings === "object"
        ? (s.sport_settings as Record<string, string | string[] | boolean>)
        : null,
  };
}

// ---------------------------------------------------------------------------
// Builder — the smart priority + dedup logic.

const TEMPLATE_LABEL_KEY: Record<string, string> = {
  casual: "sessions.chip.casual",
  king_stay: "sessions.chip.kingStay",
  league: "sessions.chip.league",
  mini_playoff: "sessions.chip.miniPlayoff",
};

const RECURRENCE_LABEL_KEY: Record<string, string> = {
  "FREQ=DAILY": "sessions.chip.daily",
  "FREQ=WEEKLY": "sessions.chip.weekly",
  "FREQ=WEEKLY;INTERVAL=2": "sessions.chip.biweekly",
  "FREQ=MONTHLY": "sessions.chip.monthly",
};

const cap = (v: string) => v.charAt(0).toUpperCase() + v.slice(1);

export function buildSessionChips(input: SessionChipInput): Chip[] {
  const chips: Chip[] = [];
  const seen = new Set<string>();
  const push = (c: Chip) => {
    const key = c.key.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    chips.push(c);
  };

  // 1. SPORT
  if (input.sport) {
    push({
      key: `sport:${input.sport}`,
      labelKey: (ALLOWED_SPORTS as readonly string[]).includes(input.sport)
        ? `sport.${input.sport}`
        : undefined,
      label: input.sport,
      group: "sport",
      tone: "emerald",
    });
  }

  // 2. ACCESS — single chip derived from `access` + `joins_locked`.
  // A host-locked session takes precedence over Open/Private so both list
  // and card surfaces reflect the true join-eligibility at a glance.
  if (input.joins_locked) {
    push({
      key: "access:locked",
      labelKey: "sessions.chip.squadLocked",
      group: "access",
      tone: "rose",
      icon: Lock,
    });
  } else if (input.access === "private") {
    push({ key: "access:private", labelKey: "sessions.chip.private", group: "access", tone: "gold", icon: Lock });
  } else {
    push({ key: "access:open", labelKey: "sessions.chip.open", group: "access", tone: "emerald", icon: Unlock });
  }

  // 2b. VENUE ENVIRONMENT — indoor/outdoor chip.
  if (input.venue_type === "indoor") {
    push({ key: "venue:indoor", labelKey: "sessions.chip.indoor", group: "access", tone: "emerald", icon: Home });
  } else if (input.venue_type === "outdoor") {
    push({ key: "venue:outdoor", labelKey: "sessions.chip.outdoor", group: "access", tone: "sky", icon: CloudSun });
  }

  // 3. PAYMENT
  const cents = input.fee_cents ?? 0;
  if (cents <= 0) {
    push({ key: "pay:free", labelKey: "sessions.chip.free", group: "payment", tone: "neutral", icon: Check });
  } else {
    const ccy = (input.currency ?? "MYR").toUpperCase();
    push({
      key: `pay:${ccy}:${cents}`,
      label: `${ccy} ${(cents / 100).toFixed(2)}`,
      group: "payment",
      tone: "gold",
      icon: Banknote,
    });
    // Payment mode chip — only when fee > 0 (Free already implies no payment)
    if (input.payment_mode === "online") {
      push({
        key: "pay:online",
        labelKey: "sessions.chip.onlinePayment",
        group: "payment",
        tone: "gold",
        icon: CreditCard,
      });
    } else if (input.payment_mode === "venue") {
      push({
        key: "pay:venue",
        labelKey: "sessions.chip.payAtVenue",
        group: "payment",
        tone: "gold",
        icon: Wallet,
      });
    }
  }

  // 4. STATUS — high-signal only
  const status = (input.status ?? "").toLowerCase();
  if (input.is_completed || status === "completed") {
    push({
      key: "stat:completed",
      labelKey: "sessions.chip.completed",
      group: "status",
      tone: "muted",
      icon: Check,
    });
  } else if (status === "cancelled") {
    push({ key: "stat:cancelled", labelKey: "sessions.chip.cancelled", group: "status", tone: "rose" });
  } else if (input.is_live) {
    push({ key: "stat:live", labelKey: "sessions.chip.live", group: "status", tone: "emerald", pulse: true });
  } else if (input.is_full) {
    push({ key: "stat:full", labelKey: "sessions.chip.full", group: "status", tone: "rose" });
  }

  // 5. MATCH FORMAT
  if (input.play_format) {
    push({
      key: `fmt:${input.play_format}`,
      label: input.play_format,
      group: "format",
      tone: "sky",
    });
  }
  if (input.game_template && TEMPLATE_LABEL_KEY[input.game_template]) {
    push({
      key: `tmpl:${input.game_template}`,
      labelKey: TEMPLATE_LABEL_KEY[input.game_template],
      group: "format",
      tone: "sky",
      icon: Trophy,
    });
  }

  // 6. SKILL
  push({
    key: `skill:${input.min_skill ?? "all"}`,
    labelKey: input.min_skill ? `sessions.skill.${input.min_skill}` : "sessions.chip.allLevels",
    label: input.min_skill ? cap(input.min_skill) : undefined,
    group: "skill",
    tone: "gold",
    icon: Flame,
  });

  // 7. GENDER
  if (input.gender === "male") {
    push({ key: "gen:m", labelKey: "sessions.chip.menOnly", group: "gender", tone: "cyan", icon: Users });
  } else if (input.gender === "female") {
    push({ key: "gen:f", labelKey: "sessions.chip.womenOnly", group: "gender", tone: "rose", icon: Users });
  } else {
    push({ key: "gen:any", labelKey: "sessions.chip.mixed", group: "gender", tone: "neutral", icon: Users });
  }

  // 8. EXTRAS
  if (input.include_host)
    push({ key: "x:host", labelKey: "sessions.chip.hostPlaying", group: "extras", tone: "emerald", icon: Crown });
  if (input.verified_only)
    push({
      key: "x:verified",
      labelKey: "sessions.chip.verifiedPlayers",
      group: "extras",
      tone: "emerald",
      icon: Shield,
    });
  if (input.photographer)
    push({ key: "x:photo", labelKey: "sessions.chip.photographer", group: "extras", tone: "amber", icon: Camera });
  if (input.videographer)
    push({ key: "x:video", labelKey: "sessions.chip.videographer", group: "extras", tone: "amber", icon: Video });
  if (input.mvp_enabled)
    push({ key: "x:mvp", labelKey: "sessions.chip.mvpVote", group: "extras", tone: "gold", icon: Trophy });
  if (input.xp_enabled)
    push({ key: "x:xp", labelKey: "sessions.chip.xp", group: "extras", tone: "emerald", icon: Zap });
  if (input.barakah_mode)
    push({
      key: "x:barakah",
      labelKey: "sessions.chip.barakahMode",
      group: "extras",
      tone: "gold",
      icon: DiamondIcon,
    });
  if (input.ai_moderated)
    push({ key: "x:ai", labelKey: "sessions.chip.aiModerated", group: "extras", tone: "violet", icon: DiamondIcon });
  if (input.prayer_break)
    push({ key: "x:prayer", labelKey: "sessions.chip.prayerBreak", group: "extras", tone: "gold", icon: Moon });
  if (input.recurrence_rule) {
    push({
      key: "x:recurrence",
      labelKey: RECURRENCE_LABEL_KEY[input.recurrence_rule] ?? "sessions.chip.repeats",
      group: "extras",
      tone: "muted",
      icon: Repeat,
    });
  }

  // 8b. SPORT-SPECIFIC SETTINGS — resolve labels from the per-sport schema
  // so every chip the host picked while creating shows up here too.
  const settings = input.sport_settings;
  if (settings && typeof settings === "object") {
    const schema = getSportSchema(input.sport_name ?? null);
    const groups = schema?.groups ?? [];
    const seenIds = new Set<string>();
    for (const g of groups) {
      seenIds.add(g.id);
      const raw = (settings as Record<string, unknown>)[g.id];
      if (raw == null || raw === "" || raw === false) continue;
      const optLabel = (v: string) =>
        g.options?.find((o) => o.v === v)?.l ?? cap(v.replace(/_/g, " "));
      const optKey = (v: string) => `hk.opt.${optLabel(v).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "")}`;
      if (g.kind === "toggle" && raw === true) {
        push({
          key: `ss:${g.id}`,
          label: g.label,
          group: "setting",
          tone: "violet",
          icon: Settings2,
        });
      } else if (g.kind === "multi" && Array.isArray(raw)) {
        for (const v of raw as string[]) {
          if (!v) continue;
          push({
            key: `ss:${g.id}:${v}`,
            label: optLabel(v),
            i18nKey: optKey(v),
            group: "setting",
            tone: "violet",
            icon: Settings2,
          });
        }
      } else if (g.kind === "single" && typeof raw === "string") {
        push({
          key: `ss:${g.id}:${raw}`,
          label: optLabel(raw),
          i18nKey: optKey(raw),
          group: "setting",
          tone: "violet",
          icon: Settings2,
        });
      }
    }
    // Catch-all: any extra keys not in the schema — still surface them.
    for (const [k, v] of Object.entries(settings)) {
      if (seenIds.has(k) || v == null || v === "" || v === false) continue;
      const values = Array.isArray(v) ? v : [v];
      for (const val of values) {
        const label =
          typeof val === "boolean"
            ? cap(k.replace(/_/g, " "))
            : cap(String(val).replace(/_/g, " "));
        push({
          key: `ss:${k}:${String(val)}`,
          label,
          group: "setting",
          tone: "violet",
          icon: Settings2,
        });
      }
    }
  }

  // 9. Free-form host tags (last priority)
  for (const t of input.tags ?? []) {
    if (!t) continue;
    push({ key: `tag:${t}`, label: t, group: "tag", tone: "muted" });
  }

  return chips;
}

// ---------------------------------------------------------------------------
// Tone palette — premium emerald/gold/rose/violet/amber/sky system.

const TONE_CLS: Record<Tone, string> = {
  emerald:
    "border-emerald-core/40 bg-emerald-core/10 text-emerald-glow shadow-[inset_0_0_0_1px_color-mix(in_oklab,oklch(0.82_0.17_156)_22%,transparent)]",
  gold: "border-[color:var(--gold)]/40 bg-[color:var(--gold)]/12 text-[color:var(--gold)] shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--gold)_25%,transparent)]",
  rose: "border-rose-400/40 bg-rose-400/10 text-rose-300 shadow-[inset_0_0_0_1px_color-mix(in_oklab,oklch(0.7_0.18_18)_24%,transparent)]",
  violet:
    "border-violet-400/40 bg-violet-400/10 text-violet-300 shadow-[inset_0_0_0_1px_color-mix(in_oklab,oklch(0.65_0.2_295)_24%,transparent)]",
  amber:
    "border-amber-300/40 bg-amber-300/10 text-amber-200 shadow-[inset_0_0_0_1px_color-mix(in_oklab,oklch(0.78_0.16_70)_24%,transparent)]",
  sky: "border-sky-400/40 bg-sky-400/10 text-sky-300 shadow-[inset_0_0_0_1px_color-mix(in_oklab,oklch(0.72_0.13_230)_24%,transparent)]",
  cyan: "border-cyan-400/40 bg-cyan-400/10 text-cyan-300 shadow-[inset_0_0_0_1px_color-mix(in_oklab,oklch(0.72_0.13_200)_24%,transparent)]",
  neutral: "border-border bg-[var(--surface-glass)] text-pearl/85",
  muted: "border-border bg-[var(--surface-glass)] text-mist",
};

// ---------------------------------------------------------------------------
// Renderer

export type SessionChipsProps = {
  /** Either the raw session-like object or a pre-built input. */
  session?: any;
  input?: SessionChipInput;
  /** Max chips to display before collapsing into "+N more". 0 = no cap. */
  max?: number;
  /** Compact density used on tight surfaces like map popups. */
  density?: "default" | "compact";
  /** Disables entrance animation (useful inside virtualized lists). */
  animate?: boolean;
  /** Optional override — drop chips by group, e.g. ["sport"] on detail page header. */
  hideGroups?: Group[];
  className?: string;
  /** Test id forwarded to the wrapper. */
  "data-testid"?: string;
};

function ChipList({
  chips,
  density,
  animate,
  className,
  testId,
  overflowChips,
}: {
  chips: Chip[];
  density: "default" | "compact";
  animate: boolean;
  className?: string;
  testId?: string;
  overflowChips?: Chip[];
}) {
  const reduce = useReducedMotion();
  const { t } = useI18n();
  const pad = density === "compact" ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]";
  const gap = density === "compact" ? "gap-1" : "gap-1.5";
  const iconSize = density === "compact" ? "h-2 w-2" : "h-2.5 w-2.5";

  return (
    <div
      className={cn("flex flex-wrap items-center", gap, className)}
      data-testid={testId ?? "session-chips"}
      role="list"
      aria-label={t("sessions.chip.details")}
    >
      {chips.map((c, i) => {
        const keyed = c.i18nKey ? t(c.i18nKey) : null;
        const chipLabel = c.labelKey
          ? t(c.labelKey)
          : keyed && keyed !== c.i18nKey && !keyed.startsWith("⟦")
            ? keyed
            : (c.label ?? "");
        const Icon = c.icon;
        const Tag: any = animate && !reduce ? motion.span : "span";
        const animProps =
          animate && !reduce
            ? {
                initial: { opacity: 0, y: 4, scale: 0.96 },
                animate: { opacity: 1, y: 0, scale: 1 },
                transition: { duration: 0.22, delay: Math.min(i, 8) * 0.025 },
              }
            : {};
        const isFmtChip = c.group === "format" && /^\d+v\d+$/i.test(chipLabel);
        const testIdForChip =
          c.group === "format" && /^\d+v\d+$/i.test(chipLabel)
            ? "card-play-format"
            : c.group === "gender"
              ? "detail-gender-chip"
              : undefined;
        return (
          <Tag
            key={c.key}
            role="listitem"
            data-chip-group={c.group}
            data-chip-key={c.key}
            data-testid={testIdForChip}
            className={cn(
              // min-h keeps every pill the same height whether or not it carries an icon, so a
              // wrapped row reads as a deliberate grid rather than a ragged stack of sizes.
              "inline-flex min-h-[22px] max-w-[180px] items-center gap-1 rounded-full border font-semibold uppercase tracking-[0.18em]",
              pad,
              TONE_CLS[c.tone],
              c.pulse && "relative",
            )}
            {...animProps}
          >
            {c.pulse && (
              <span className="relative mr-0.5 inline-flex h-1.5 w-1.5">
                <span className="absolute inset-0 rounded-full bg-emerald-glow" />
                <span className="absolute inset-0 animate-ping rounded-full bg-emerald-glow" />
              </span>
            )}
            {Icon ? <Icon className={cn(iconSize, "shrink-0")} /> : null}
            <span className="truncate">{chipLabel}</span>
          </Tag>
        );
      })}
      {overflowChips && overflowChips.length > 0 && (
        <span
          className={cn(
            "inline-flex items-center rounded-full border font-semibold uppercase tracking-[0.18em]",
            pad,
            TONE_CLS.muted,
          )}
          aria-label={t("sessions.chip.moreDetails", { count: overflowChips.length })}
          title={overflowChips.map((c) => c.label).join(" · ")}
        >
          {t("sessions.chip.more", { count: overflowChips.length })}
        </span>
      )}
    </div>
  );
}

export function SessionChips({
  session,
  input,
  max = 0,
  density = "default",
  animate = true,
  hideGroups,
  className,
  ...rest
}: SessionChipsProps) {
  const built = React.useMemo(() => {
    const src = input ?? toSessionChipInput(session);
    let chips = buildSessionChips(src);
    if (hideGroups?.length) {
      const hide = new Set(hideGroups);
      chips = chips.filter((c) => !hide.has(c.group));
    }
    return chips;
  }, [session, input, hideGroups]);

  const visible = max > 0 && built.length > max ? built.slice(0, max) : built;
  const overflow = max > 0 ? built.slice(visible.length) : [];

  return (
    <ChipList
      chips={visible}
      overflowChips={overflow}
      density={density}
      animate={animate}
      className={className}
      testId={rest["data-testid"]}
    />
  );
}

// ---------------------------------------------------------------------------
// Grouped variant — used on the detail page where we want chips organized
// into labeled sections (Access / Payment / Format / Extras / Tags).

const GROUP_LABEL_KEY: Record<Group, string> = {
  sport: "sessions.chip.groupSport",
  access: "sessions.chip.groupVisibility",
  payment: "sessions.chip.groupPayment",
  status: "sessions.chip.groupStatus",
  format: "sessions.chip.groupFormat",
  skill: "sessions.chip.groupLevel",
  gender: "sessions.chip.groupPlayers",
  extras: "sessions.chip.groupExtras",
  setting: "sessions.chip.groupSetup",
  tag: "sessions.chip.groupTags",
};

export function SessionChipsGrouped({
  session,
  input,
  className,
  hideGroups,
}: {
  session?: any;
  input?: SessionChipInput;
  hideGroups?: Group[];
  className?: string;
}) {
  const { t } = useI18n();
  const chips = React.useMemo(() => {
    const src = input ?? toSessionChipInput(session);
    let all = buildSessionChips(src);
    if (hideGroups?.length) {
      const hide = new Set(hideGroups);
      all = all.filter((c) => !hide.has(c.group));
    }
    return all;
  }, [session, input, hideGroups]);

  const byGroup = React.useMemo(() => {
    const m = new Map<Group, Chip[]>();
    for (const c of chips) {
      const arr = m.get(c.group) ?? [];
      arr.push(c);
      m.set(c.group, arr);
    }
    return m;
  }, [chips]);

  const order: Group[] = [
    "access",
    "payment",
    "format",
    "skill",
    "gender",
    "extras",
    "setting",
    "tag",
  ];

  return (
    <div className={cn("space-y-3", className)} data-testid="session-chips-grouped">
      {order.map((g) => {
        const list = byGroup.get(g);
        if (!list?.length) return null;
        return (
          <div key={g} className="space-y-1.5">
            <p className="text-[9px] font-bold uppercase tracking-[0.28em] text-mist">
              {t(GROUP_LABEL_KEY[g])}
            </p>
            <ChipList chips={list} density="default" animate />
          </div>
        );
      })}
    </div>
  );
}
