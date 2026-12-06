import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  ArrowRight,
  Check,
  Loader2,
  Camera,
  X,
  Trophy,
  Goal,
  CircleDot,
  Target,
  Dribbble,
  Hand,
  Volleyball,
  Phone as PhoneIcon,
  ShieldCheck,
  Users2,
  type LucideIcon,
} from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { normalizeToE164, describeNormalizeError } from "@/lib/phone-e164";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { getClientUserId } from "@/lib/require-auth-client";
import { sportPrefsKey } from "@/lib/sport-prefs-scope";
import { authBoot } from "@/lib/auth-boot";
import { toast } from "sonner";
import { flushAnalytics, track, trackOnce } from "@/lib/analytics";
import { haptic } from "@/lib/haptics";
import { notifyProfileUpdated } from "@/lib/profile-cache.functions";
import { requestPushPermission, isPushSupported, getCurrentPermission } from "@/lib/fcm";
import { AvatarCropModal } from "@/components/onboarding/AvatarCropModal";
import { isSafeInternalPath } from "@/lib/redirect-allowlist";
import { resolveNextStep } from "@/lib/next-step";
import { AuthBootGate } from "@/components/auth/AuthBootGate";
import { useI18n } from "@/lib/i18n";
import { LocationBenefitCard } from "@/components/location/LocationBenefitCard";
import {
  ONBOARDING_STEPS,
  ONBOARDING_TOTAL_STEPS,
  ONBOARDING_VERSION,
} from "@/lib/onboarding-manifest";

/* ============================================================
 * Resume persistence: serialize {step, picked, avatarPreview}
 * to localStorage so leaving + returning restores the same step
 * with restored state. Cleared on successful completion.
 * ============================================================ */
const RESUME_KEY = "ilwir.onboarding.state.v2";
type ResumeState = {
  step: number;
  picked: {
    sports: string[];
    skill: string;
    position: string;
    positionSport: string;
    size: string;
    gender: string;
    phone: string;
  };
  avatarPreview: string | null;
};
function loadResumeState(): ResumeState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(RESUME_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ResumeState>;
    if (typeof parsed.step !== "number") return null;
    const p = parsed.picked ?? ({} as ResumeState["picked"]);
    return {
      step: Math.max(0, Math.min(5, parsed.step)),
      picked: {
        sports: Array.isArray(p.sports) ? p.sports.filter((x) => typeof x === "string") : [],
        skill: typeof p.skill === "string" ? p.skill : "",
        position: typeof p.position === "string" ? p.position : "",
        positionSport: typeof p.positionSport === "string" ? p.positionSport : "",
        size: typeof p.size === "string" ? p.size : "",
        gender: typeof p.gender === "string" ? p.gender : "",
        phone: typeof p.phone === "string" ? p.phone : "",
      },
      avatarPreview: typeof parsed.avatarPreview === "string" ? parsed.avatarPreview : null,
    };
  } catch {
    return null;
  }
}
function clearResumeState() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(RESUME_KEY);
  } catch {
    /* ignore */
  }
}

/* Diagnostics persistence — keeps last successful step + last Supabase error
 * across refresh/retries so the support panel never resets on reload. */
const DIAG_KEY = "ilwir.onboarding.diag.v1";
type DiagState = {
  lastStep: string;
  lastStepAt?: number;
  lastErrorCode?: string;
  lastErrorMessage?: string;
  lastErrorAt?: number;
  lastErrorContext?: string;
  avatarAttempts?: number;
  avatarSkipped?: boolean;
  avatarLastErrorCode?: string;
  avatarLastErrorMessage?: string;
  avatarLastErrorAt?: number;
  avatarLastErrorKind?: "timeout" | "permission" | "network" | "unknown";
  avatarAttemptHistory?: number[]; // unix-ms timestamps, capped to last 10
  lastPermissionCode?: string;
  lastPermissionMessage?: string;
  lastPermissionAt?: number;
  lastPermissionContext?: string;
};
function loadDiagState(): DiagState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DIAG_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<DiagState>;
    if (typeof p.lastStep !== "string") return null;
    return {
      lastStep: p.lastStep,
      lastStepAt: typeof p.lastStepAt === "number" ? p.lastStepAt : undefined,
      lastErrorCode: typeof p.lastErrorCode === "string" ? p.lastErrorCode : undefined,
      lastErrorMessage: typeof p.lastErrorMessage === "string" ? p.lastErrorMessage : undefined,
      lastErrorAt: typeof p.lastErrorAt === "number" ? p.lastErrorAt : undefined,
      lastErrorContext: typeof p.lastErrorContext === "string" ? p.lastErrorContext : undefined,
      avatarAttempts: typeof p.avatarAttempts === "number" ? p.avatarAttempts : undefined,
      avatarSkipped: typeof p.avatarSkipped === "boolean" ? p.avatarSkipped : undefined,
      avatarLastErrorCode:
        typeof p.avatarLastErrorCode === "string" ? p.avatarLastErrorCode : undefined,
      avatarLastErrorMessage:
        typeof p.avatarLastErrorMessage === "string" ? p.avatarLastErrorMessage : undefined,
      avatarLastErrorAt: typeof p.avatarLastErrorAt === "number" ? p.avatarLastErrorAt : undefined,
      avatarLastErrorKind:
        p.avatarLastErrorKind === "timeout" ||
        p.avatarLastErrorKind === "permission" ||
        p.avatarLastErrorKind === "network" ||
        p.avatarLastErrorKind === "unknown"
          ? p.avatarLastErrorKind
          : undefined,
      avatarAttemptHistory: Array.isArray(p.avatarAttemptHistory)
        ? p.avatarAttemptHistory.filter((n): n is number => typeof n === "number").slice(-10)
        : undefined,
      lastPermissionCode:
        typeof p.lastPermissionCode === "string" ? p.lastPermissionCode : undefined,
      lastPermissionMessage:
        typeof p.lastPermissionMessage === "string" ? p.lastPermissionMessage : undefined,
      lastPermissionAt: typeof p.lastPermissionAt === "number" ? p.lastPermissionAt : undefined,
      lastPermissionContext:
        typeof p.lastPermissionContext === "string" ? p.lastPermissionContext : undefined,
    };
  } catch {
    return null;
  }
}
function clearDiagState() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DIAG_KEY);
  } catch {
    /* ignore */
  }
}
/** Classify an avatar upload failure into a stable kind so toast + diagnostics
 * agree on the cause (timeout vs permission vs network vs unknown). */
function classifyAvatarError(err: {
  code?: string;
  message?: string;
}): "timeout" | "permission" | "network" | "unknown" {
  const msg = err.message || "";
  if (err.code === "TIMEOUT" || /timed out|timeout/i.test(msg)) return "timeout";
  if (err.code === "42501" || /permission denied|unauthorized|forbidden|not allowed|rls/i.test(msg))
    return "permission";
  if (/network|fetch|failed to fetch|offline|connection/i.test(msg)) return "network";
  return "unknown";
}

async function dataUrlToFile(dataUrl: string, name = "avatar.jpg"): Promise<File | null> {
  try {
    const res = await fetch(dataUrl);
    const blob = await res.blob();
    return new File([blob], name, { type: blob.type || "image/jpeg" });
  } catch {
    return null;
  }
}

/* ============================================================
 * Skill-aware insight selector — extends the static per-sport
 * pool with variants by chosen skill tier. Hot-path: zero cost,
 * runs locally; the AI Gateway is reserved for the player-card
 * archetype copy at the end of onboarding.
 * ============================================================ */
function getSportInsight(sport: string, skill: string): string | undefined {
  // Values are i18n keys (onboarding-data domain), translated at render.
  const tieredInsights: Record<string, Partial<Record<string, string>>> = {
    Football: {
      beginner: "onb.insight.football.beginner",
      intermediate: "onb.insight.football.intermediate",
      advanced: "onb.insight.football.advanced",
      pro: "onb.insight.football.pro",
    },
    Futsal: {
      beginner: "onb.insight.futsal.beginner",
      intermediate: "onb.insight.futsal.intermediate",
      advanced: "onb.insight.futsal.advanced",
      pro: "onb.insight.futsal.pro",
    },
    Basketball: {
      beginner: "onb.insight.basketball.beginner",
      intermediate: "onb.insight.basketball.intermediate",
      advanced: "onb.insight.basketball.advanced",
      pro: "onb.insight.basketball.pro",
    },
    Padel: {
      beginner: "onb.insight.padel.beginner",
      intermediate: "onb.insight.padel.intermediate",
      advanced: "onb.insight.padel.advanced",
      pro: "onb.insight.padel.pro",
    },
  };
  const tier = tieredInsights[sport]?.[skill];
  if (tier) return tier;
  return sportInsights[sport];
}

export const Route = createFileRoute("/onboarding")({
  beforeLoad: () => requireAuthClient(),
  // Normalize the deferred `?redirect=` so post-onboarding navigation
  // always lands on a safe internal path (or "/" fallback).
  validateSearch: (search): { redirect?: string; section?: "sports" | "gender" | "phone" } => {
    const raw = search as Record<string, unknown>;
    const r = raw.redirect;
    const s = raw.section;
    const out: { redirect?: string; section?: "sports" | "gender" | "phone" } = {};
    if (isSafeInternalPath(r)) out.redirect = r;
    if (s === "sports" || s === "gender" || s === "phone") out.section = s;
    return out;
  },
  head: () => ({ meta: [{ title: "Welcome — ILWIR" }] }),
  component: OnboardingPageGated,
});

function OnboardingPageGated() {
  return (
    <AuthBootGate label="Preparing your journey">
      <OnboardingPage />
    </AuthBootGate>
  );
}

type SportMeta = {
  name: string;
  icon: LucideIcon;
  desc: string;
  /** from / to colors for the active gradient + glow */
  from: string;
  to: string;
  /** emoji used as a vibrant 3D-style accent next to the lucide icon */
  emoji: string;
};
const sportsList: SportMeta[] = [
  {
    name: "Badminton",
    icon: CircleDot,
    desc: "onb.sport.badminton.desc",
    from: "#a78bfa",
    to: "#7c3aed",
    emoji: "🏸",
  },
  {
    name: "Basketball",
    icon: Dribbble,
    desc: "onb.sport.basketball.desc",
    from: "#fb923c",
    to: "#dc2626",
    emoji: "🏀",
  },
  {
    name: "Football",
    icon: Trophy,
    desc: "onb.sport.football.desc",
    from: "#10b981",
    to: "#059669",
    emoji: "⚽",
  },
  {
    name: "Futsal",
    icon: Goal,
    desc: "onb.sport.futsal.desc",
    from: "#f59e0b",
    to: "#ea580c",
    emoji: "🥅",
  },
  {
    name: "Netball",
    icon: Hand,
    desc: "onb.sport.netball.desc",
    from: "#f472b6",
    to: "#db2777",
    emoji: "🏐",
  },
  {
    name: "Padel",
    icon: CircleDot,
    desc: "onb.sport.padel.desc",
    from: "#5eead4",
    to: "#0d9488",
    emoji: "🎾",
  },
  {
    name: "Pickleball",
    icon: Target,
    desc: "onb.sport.pickleball.desc",
    from: "#84cc16",
    to: "#16a34a",
    emoji: "🥒",
  },
  {
    name: "Tennis",
    icon: CircleDot,
    desc: "onb.sport.tennis.desc",
    from: "#bef264",
    to: "#65a30d",
    emoji: "🎾",
  },
  {
    name: "Volleyball",
    icon: Volleyball,
    desc: "onb.sport.volleyball.desc",
    from: "#fde047",
    to: "#f59e0b",
    emoji: "🏐",
  },
];
const skills = ["beginner", "intermediate", "advanced", "pro"] as const;
type SkillMeta = {
  name: (typeof skills)[number];
  label: string;
  desc: string;
  from: string;
  to: string;
  emoji: string;
  level: number; // 1..4 bars
};
const skillMeta: SkillMeta[] = [
  {
    name: "beginner",
    label: "onb.skill.beginner.label",
    desc: "onb.skill.beginner.desc",
    from: "#34d399",
    to: "#059669",
    emoji: "🌱",
    level: 1,
  },
  {
    name: "intermediate",
    label: "onb.skill.intermediate.label",
    desc: "onb.skill.intermediate.desc",
    from: "#38bdf8",
    to: "#0369a1",
    emoji: "⚡",
    level: 2,
  },
  {
    name: "advanced",
    label: "onb.skill.advanced.label",
    desc: "onb.skill.advanced.desc",
    from: "#a78bfa",
    to: "#6d28d9",
    emoji: "🔥",
    level: 3,
  },
  {
    name: "pro",
    label: "onb.skill.pro.label",
    desc: "onb.skill.pro.desc",
    from: "#fbbf24",
    to: "#b45309",
    emoji: "👑",
    level: 4,
  },
];
const positions = ["GK", "DF", "MF", "FW", "Any"];
type PositionMeta = {
  code: string;
  label: string;
  desc: string;
  from: string;
  to: string;
  emoji: string;
};
const positionMeta: PositionMeta[] = [
  {
    code: "GK",
    label: "Goalkeeper",
    desc: "Last line. Calm hands.",
    from: "#fbbf24",
    to: "#b45309",
    emoji: "🧤",
  },
  {
    code: "DF",
    label: "Defender",
    desc: "Wall it. Win it back.",
    from: "#38bdf8",
    to: "#0369a1",
    emoji: "🛡️",
  },
  {
    code: "MF",
    label: "Midfielder",
    desc: "Engine. Tempo. Vision.",
    from: "#34d399",
    to: "#047857",
    emoji: "🎯",
  },
  {
    code: "FW",
    label: "Forward",
    desc: "Find the net. End it.",
    from: "#fb7185",
    to: "#9f1239",
    emoji: "⚡",
  },
  {
    code: "Any",
    label: "Anywhere",
    desc: "Wherever the team needs.",
    from: "#a78bfa",
    to: "#6d28d9",
    emoji: "✨",
  },
];
const sizes = ["XS", "S", "M", "L", "XL", "XXL"];

// l/d are i18n keys (onboarding-data domain), translated at render.
const code: { l: string; d: string; glyph: string }[] = [
  { l: "onb.value.iman.l", d: "onb.value.iman.d", glyph: "☾" },
  { l: "onb.value.leadership.l", d: "onb.value.leadership.d", glyph: "★" },
  { l: "onb.value.workrate.l", d: "onb.value.workrate.d", glyph: "⚡" },
  { l: "onb.value.ikhlas.l", d: "onb.value.ikhlas.d", glyph: "◆" },
  { l: "onb.value.respect.l", d: "onb.value.respect.d", glyph: "✦" },
];

/* ============================================================
 * Hybrid AI copy — static curated pools (hot path, instant).
 * The Gateway is reserved for high-leverage moments only.
 * ============================================================ */

/** Rotating premium tagline shown on Step 0 (sport-agnostic, pre-selection). */
// i18n keys (onboarding-data domain), translated at render.
const welcomeTaglines = [
  "onb.tagline.0",
  "onb.tagline.1",
  "onb.tagline.2",
  "onb.tagline.3",
  "onb.tagline.4",
];

/** Per-sport micro-insight shown under a selected SportTile. */
// i18n keys (onboarding-data domain), translated at render.
const sportInsights: Record<string, string> = {
  Football: "onb.insight.football",
  Futsal: "onb.insight.futsal",
  Basketball: "onb.insight.basketball",
  Badminton: "onb.insight.badminton",
  Padel: "onb.insight.padel",
  Tennis: "onb.insight.tennis",
  Volleyball: "onb.insight.volleyball",
  Netball: "onb.insight.netball",
  Pickleball: "onb.insight.pickleball",
};

/** Sport-specific position presets — only shown for selected sports.
 *  label/desc are i18n keys (onboarding-data domain), translated at render. */
const sportPositions: Record<string, PositionMeta[]> = {
  Football: [
    {
      code: "GK",
      label: "onb.pos.football.gk.label",
      desc: "onb.pos.football.gk.desc",
      from: "#fbbf24",
      to: "#b45309",
      emoji: "🧤",
    },
    {
      code: "DF",
      label: "onb.pos.football.df.label",
      desc: "onb.pos.football.df.desc",
      from: "#38bdf8",
      to: "#0369a1",
      emoji: "🛡️",
    },
    {
      code: "MF",
      label: "onb.pos.football.mf.label",
      desc: "onb.pos.football.mf.desc",
      from: "#34d399",
      to: "#047857",
      emoji: "🎯",
    },
    {
      code: "FW",
      label: "onb.pos.football.fw.label",
      desc: "onb.pos.football.fw.desc",
      from: "#fb7185",
      to: "#9f1239",
      emoji: "⚡",
    },
    {
      code: "Any",
      label: "onb.pos.football.any.label",
      desc: "onb.pos.football.any.desc",
      from: "#a78bfa",
      to: "#6d28d9",
      emoji: "✨",
    },
  ],
  Futsal: [
    {
      code: "GK",
      label: "onb.pos.futsal.gk.label",
      desc: "onb.pos.futsal.gk.desc",
      from: "#fbbf24",
      to: "#b45309",
      emoji: "🧤",
    },
    {
      code: "FX",
      label: "onb.pos.futsal.fx.label",
      desc: "onb.pos.futsal.fx.desc",
      from: "#38bdf8",
      to: "#0369a1",
      emoji: "🛡️",
    },
    {
      code: "AL",
      label: "onb.pos.futsal.al.label",
      desc: "onb.pos.futsal.al.desc",
      from: "#34d399",
      to: "#047857",
      emoji: "🎯",
    },
    {
      code: "PV",
      label: "onb.pos.futsal.pv.label",
      desc: "onb.pos.futsal.pv.desc",
      from: "#fb7185",
      to: "#9f1239",
      emoji: "⚡",
    },
    {
      code: "Any",
      label: "onb.pos.futsal.any.label",
      desc: "onb.pos.futsal.any.desc",
      from: "#a78bfa",
      to: "#6d28d9",
      emoji: "✨",
    },
  ],
  Basketball: [
    {
      code: "G",
      label: "onb.pos.basketball.g.label",
      desc: "onb.pos.basketball.g.desc",
      from: "#38bdf8",
      to: "#0369a1",
      emoji: "🎯",
    },
    {
      code: "F",
      label: "onb.pos.basketball.f.label",
      desc: "onb.pos.basketball.f.desc",
      from: "#34d399",
      to: "#047857",
      emoji: "⚡",
    },
    {
      code: "C",
      label: "onb.pos.basketball.c.label",
      desc: "onb.pos.basketball.c.desc",
      from: "#fb7185",
      to: "#9f1239",
      emoji: "🛡️",
    },
    {
      code: "Any",
      label: "onb.pos.basketball.any.label",
      desc: "onb.pos.basketball.any.desc",
      from: "#a78bfa",
      to: "#6d28d9",
      emoji: "✨",
    },
  ],
  Volleyball: [
    {
      code: "S",
      label: "onb.pos.volleyball.s.label",
      desc: "onb.pos.volleyball.s.desc",
      from: "#34d399",
      to: "#047857",
      emoji: "🎯",
    },
    {
      code: "L",
      label: "onb.pos.volleyball.l.label",
      desc: "onb.pos.volleyball.l.desc",
      from: "#38bdf8",
      to: "#0369a1",
      emoji: "🛡️",
    },
    {
      code: "MB",
      label: "onb.pos.volleyball.mb.label",
      desc: "onb.pos.volleyball.mb.desc",
      from: "#fbbf24",
      to: "#b45309",
      emoji: "⚡",
    },
    {
      code: "OH",
      label: "onb.pos.volleyball.oh.label",
      desc: "onb.pos.volleyball.oh.desc",
      from: "#fb7185",
      to: "#9f1239",
      emoji: "🔥",
    },
    {
      code: "Any",
      label: "onb.pos.volleyball.any.label",
      desc: "onb.pos.volleyball.any.desc",
      from: "#a78bfa",
      to: "#6d28d9",
      emoji: "✨",
    },
  ],
  Padel: [
    {
      code: "L",
      label: "onb.pos.padel.l.label",
      desc: "onb.pos.padel.l.desc",
      from: "#34d399",
      to: "#047857",
      emoji: "🎯",
    },
    {
      code: "R",
      label: "onb.pos.padel.r.label",
      desc: "onb.pos.padel.r.desc",
      from: "#fb7185",
      to: "#9f1239",
      emoji: "⚡",
    },
    {
      code: "Any",
      label: "onb.pos.padel.any.label",
      desc: "onb.pos.padel.any.desc",
      from: "#a78bfa",
      to: "#6d28d9",
      emoji: "✨",
    },
  ],
  Tennis: [
    {
      code: "BL",
      label: "onb.pos.tennis.bl.label",
      desc: "onb.pos.tennis.bl.desc",
      from: "#38bdf8",
      to: "#0369a1",
      emoji: "🎯",
    },
    {
      code: "SV",
      label: "onb.pos.tennis.sv.label",
      desc: "onb.pos.tennis.sv.desc",
      from: "#fb7185",
      to: "#9f1239",
      emoji: "⚡",
    },
    {
      code: "Any",
      label: "onb.pos.tennis.any.label",
      desc: "onb.pos.tennis.any.desc",
      from: "#a78bfa",
      to: "#6d28d9",
      emoji: "✨",
    },
  ],
  Badminton: [
    {
      code: "SG",
      label: "onb.pos.badminton.sg.label",
      desc: "onb.pos.badminton.sg.desc",
      from: "#38bdf8",
      to: "#0369a1",
      emoji: "🎯",
    },
    {
      code: "DB",
      label: "onb.pos.badminton.db.label",
      desc: "onb.pos.badminton.db.desc",
      from: "#fb7185",
      to: "#9f1239",
      emoji: "⚡",
    },
    {
      code: "Any",
      label: "onb.pos.badminton.any.label",
      desc: "onb.pos.badminton.any.desc",
      from: "#a78bfa",
      to: "#6d28d9",
      emoji: "✨",
    },
  ],
  Pickleball: [
    {
      code: "L",
      label: "onb.pos.pickleball.l.label",
      desc: "onb.pos.pickleball.l.desc",
      from: "#34d399",
      to: "#047857",
      emoji: "🎯",
    },
    {
      code: "R",
      label: "onb.pos.pickleball.r.label",
      desc: "onb.pos.pickleball.r.desc",
      from: "#fb7185",
      to: "#9f1239",
      emoji: "⚡",
    },
    {
      code: "Any",
      label: "onb.pos.pickleball.any.label",
      desc: "onb.pos.pickleball.any.desc",
      from: "#a78bfa",
      to: "#6d28d9",
      emoji: "✨",
    },
  ],
  Netball: [
    {
      code: "GS",
      label: "onb.pos.netball.gs.label",
      desc: "onb.pos.netball.gs.desc",
      from: "#fb7185",
      to: "#9f1239",
      emoji: "🎯",
    },
    {
      code: "GA",
      label: "onb.pos.netball.ga.label",
      desc: "onb.pos.netball.ga.desc",
      from: "#fbbf24",
      to: "#b45309",
      emoji: "⚡",
    },
    {
      code: "C",
      label: "onb.pos.netball.c.label",
      desc: "onb.pos.netball.c.desc",
      from: "#34d399",
      to: "#047857",
      emoji: "🔥",
    },
    {
      code: "WD",
      label: "onb.pos.netball.wd.label",
      desc: "onb.pos.netball.wd.desc",
      from: "#38bdf8",
      to: "#0369a1",
      emoji: "🛡️",
    },
    {
      code: "Any",
      label: "onb.pos.netball.any.label",
      desc: "onb.pos.netball.any.desc",
      from: "#a78bfa",
      to: "#6d28d9",
      emoji: "✨",
    },
  ],
};

/** Static archetype derivation — sport + skill + position. */
function deriveArchetype(sport: string, skill: string, position: string): string {
  const key = `${sport}:${position}`;
  // Values are i18n keys (onboarding-data domain), translated at render.
  const map: Record<string, string> = {
    "Football:GK": "onb.archetype.footballGk",
    "Football:DF": "onb.archetype.footballDf",
    "Football:MF": "onb.archetype.footballMf",
    "Football:FW": "onb.archetype.footballFw",
    "Basketball:G": "onb.archetype.basketballG",
    "Basketball:F": "onb.archetype.basketballF",
    "Basketball:C": "onb.archetype.basketballC",
    "Futsal:PV": "onb.archetype.futsalPv",
    "Volleyball:S": "onb.archetype.volleyballS",
    "Volleyball:OH": "onb.archetype.volleyballOh",
    "Padel:L": "onb.archetype.padelL",
    "Padel:R": "onb.archetype.padelR",
    "Tennis:BL": "onb.archetype.tennisBl",
    "Badminton:SG": "onb.archetype.badmintonSg",
  };
  const archetype = map[key];
  if (archetype) return archetype;
  if (skill === "pro" || skill === "advanced") return "onb.archetype.elite";
  if (skill === "intermediate") return "onb.archetype.workhorse";
  return "onb.archetype.discipline";
}

function OnboardingPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const qc = useQueryClient();
  // SSR-safe init: always start with defaults so the server-rendered HTML
  // matches the client's first render. Restore from localStorage in a
  // post-mount effect to avoid hydration mismatches (step/progress jumping
  // from 1→2 between SSR and client).
  const [step, setStep] = useState<number>(0);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<{
    sports: string[];
    skill: (typeof skills)[number] | "";
    position: string;
    positionSport: string;
    size: string;
    gender: "" | "male" | "female";
    phone: string;
  }>({
    sports: [],
    skill: "",
    position: "",
    positionSport: "",
    size: "",
    gender: "",
    phone: "",
  });
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  // Diagnostics: track the last successful onboarding milestone + last
  // Supabase-style error so users (and support) can see exactly where the
  // flow stopped instead of a generic "something went wrong".
  const [diag, setDiag] = useState<DiagState>({
    lastStep: "mounted",
    lastStepAt: Date.now(),
  });
  const [diagOpen, setDiagOpen] = useState(false);
  const recordDiag = (lastStep: string) =>
    setDiag((d) => ({ ...d, lastStep, lastStepAt: Date.now() }));
  const recordDiagError = (
    context: string,
    err: { code?: string; message?: string } | null | undefined,
  ) =>
    setDiag((d) => {
      const isPerm =
        err?.code === "42501" || /permission denied|rls|not allowed/i.test(err?.message ?? "");
      return {
        ...d,
        lastErrorContext: context,
        lastErrorCode: err?.code,
        lastErrorMessage: err?.message,
        lastErrorAt: Date.now(),
        ...(isPerm
          ? {
              lastPermissionContext: context,
              lastPermissionCode: err?.code,
              lastPermissionMessage: err?.message,
              lastPermissionAt: Date.now(),
            }
          : {}),
      };
    });
  const bumpAvatarAttempt = (err?: { code?: string; message?: string } | null) =>
    setDiag((d) => {
      const kind = err ? classifyAvatarError(err) : undefined;
      const history = [...(d.avatarAttemptHistory ?? []), Date.now()].slice(-10);
      return {
        ...d,
        avatarAttempts: (d.avatarAttempts ?? 0) + 1,
        avatarLastErrorCode: err?.code,
        avatarLastErrorMessage: err?.message,
        avatarLastErrorAt: err ? Date.now() : d.avatarLastErrorAt,
        avatarLastErrorKind: kind,
        avatarAttemptHistory: history,
        avatarSkipped: false,
      };
    });
  const markAvatarSkipped = () => setDiag((d) => ({ ...d, avatarSkipped: true }));
  // Reset only avatar-retry + last-error fields; preserves lastStep + permission
  // history so support can still trace what caused the original failure.
  const resetDiagAvatar = () =>
    setDiag((d) => ({
      lastStep: d.lastStep,
      lastStepAt: d.lastStepAt,
      lastPermissionCode: d.lastPermissionCode,
      lastPermissionMessage: d.lastPermissionMessage,
      lastPermissionAt: d.lastPermissionAt,
      lastPermissionContext: d.lastPermissionContext,
    }));

  // Pending file awaiting crop (Step 4).
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  // Track whether we've finished hydrating from localStorage so the persist
  // effect doesn't overwrite saved progress with the default state on mount.
  const hydrated = useRef(false);
  // Rotating welcome tagline (Step 0) — first tagline on SSR for hydration
  // safety, then randomized after mount.
  const [welcomeTagline, setWelcomeTagline] = useState(welcomeTaglines[0]);
  useEffect(() => {
    setWelcomeTagline(welcomeTaglines[Math.floor(Math.random() * welcomeTaglines.length)]);
  }, []);

  // Post-mount: restore any previously saved progress. Runs client-only so
  // the server HTML and the first client render stay identical.
  useEffect(() => {
    const resumed = loadResumeState();
    if (resumed) {
      setStep(resumed.step);
      setPicked(resumed.picked as typeof picked);
      setAvatarPreview(resumed.avatarPreview);
    }
    const savedDiag = loadDiagState();
    if (savedDiag) setDiag(savedDiag);
    hydrated.current = true;
    // Hydrate gender + phone from DB so re-entry pre-fills (phone via RPC —
    // direct column is revoked from authenticated; see get_my_phone).
    (async () => {
      try {
        const { currentUserId } = await import("@/lib/current-user");
        const uid = await currentUserId();
        if (!uid) return;
        const { data: privateRows } = await (supabase.rpc as any)(
          "get_my_profile_sensitive_fields",
        );
        const privateRow: any = Array.isArray(privateRows) ? privateRows[0] : privateRows;
        const g = privateRow?.gender;
        const phoneRow = privateRow;
        setPicked((p) => ({
          ...p,
          gender: g === "male" || g === "female" ? g : p.gender,
          phone: typeof phoneRow?.phone === "string" && !p.phone ? phoneRow.phone : p.phone,
        }));
      } catch {
        /* ignore */
      }
    })();
  }, []);

  // Resume persistence — write whenever core state changes, but only after
  // we've attempted to hydrate so we don't clobber saved state with defaults.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!hydrated.current) return;
    try {
      const payload: ResumeState = { step, picked, avatarPreview };
      window.localStorage.setItem(RESUME_KEY, JSON.stringify(payload));
    } catch {
      /* ignore quota / privacy mode */
    }
  }, [step, picked, avatarPreview]);

  // Diagnostics persistence — survives refresh/retry so the panel never
  // forgets the last successful step or the last Supabase error code.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!hydrated.current) return;
    try {
      window.localStorage.setItem(DIAG_KEY, JSON.stringify(diag));
    } catch {
      /* ignore */
    }
  }, [diag]);

  // If we restored an avatar preview from a previous session, rebuild a File
  // from the data URL so the upload at finish() still has bytes to send.
  useEffect(() => {
    if (avatarPreview && !avatarFile) {
      dataUrlToFile(avatarPreview).then((f) => {
        if (f) setAvatarFile(f);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Per-sport dedupe so rapid double-taps don't double-fire the same event.
  const sportEventGuard = useRef<Map<string, number>>(new Map());
  const toggleSport = (v: string) =>
    setPicked((p) => {
      const isOn = p.sports.includes(v);
      const evt = isOn ? "onboarding_sport_deselected" : "onboarding_sport_selected";
      const key = `${evt}:${v}`;
      const now = Date.now();
      const last = sportEventGuard.current.get(key) ?? 0;
      if (now - last > 300) {
        sportEventGuard.current.set(key, now);
        track(evt, {
          sport: v,
          total_selected: isOn ? p.sports.length - 1 : p.sports.length + 1,
        });
      }
      return {
        ...p,
        sports: isOn ? p.sports.filter((x) => x !== v) : [...p.sports, v],
      };
    });

  // Hardened `onboarding_started`: per-tab guard via sessionStorage + module
  // ref, plus localStorage backstop via `trackOnce`. Cannot fire more than
  // once per tab, even across remounts / fast-refresh.
  const startedThisTab = useRef(false);
  useEffect(() => {
    if (startedThisTab.current) return;
    startedThisTab.current = true;
    let firedInTab = false;
    try {
      firedInTab = sessionStorage.getItem("ilwir.onboarding.started") === "1";
      if (!firedInTab) sessionStorage.setItem("ilwir.onboarding.started", "1");
    } catch {
      // storage unavailable — fall through; trackOnce still gates by browser
    }
    if (!firedInTab) {
      trackOnce("onboarding_started", "onboarding_started");
    }
  }, []);

  const total = ONBOARDING_TOTAL_STEPS;
  const currentManifestStep = ONBOARDING_STEPS[step];
  const mergedSubCount =
    (picked.sports.length > 0 ? 1 : 0) +
    (picked.gender === "male" || picked.gender === "female" ? 1 : 0) +
    (normalizeToE164(picked.phone).ok ? 1 : 0);
  const progress =
    step === 1 ? ((step + mergedSubCount / 3) / total) * 100 : ((step + 1) / total) * 100;
  // Reduced-motion preference for skipping auto-scroll + heavy springs on the merged step.
  // Read after mount (D-262): a render-time matchMedia read differs between
  // SSR (always false) and a reduced-motion client.
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    setPrefersReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);
  const mergedSportsRef = useRef<HTMLDivElement | null>(null);
  const mergedGenderRef = useRef<HTMLDivElement | null>(null);
  const mergedPhoneRef = useRef<HTMLDivElement | null>(null);
  const prevSportsCount = useRef(0);
  const prevGender = useRef<string>("");
  const prevMergedReady = useRef(false);
  const scrollBehavior: ScrollBehavior = prefersReducedMotion ? "auto" : "smooth";
  useEffect(() => {
    if (step !== 1) return;
    if (prefersReducedMotion) return;
    const wentFromZero = prevSportsCount.current === 0 && picked.sports.length > 0;
    if (wentFromZero)
      mergedGenderRef.current?.scrollIntoView({
        behavior: scrollBehavior,
        block: "center",
      });
    prevSportsCount.current = picked.sports.length;
    const genderJustPicked =
      !prevGender.current && (picked.gender === "male" || picked.gender === "female");
    if (genderJustPicked)
      mergedPhoneRef.current?.scrollIntoView({
        behavior: scrollBehavior,
        block: "center",
      });
    prevGender.current = picked.gender;
  }, [step, picked.sports.length, picked.gender, prefersReducedMotion, scrollBehavior]);
  useEffect(() => {
    if (step !== 1) return;
    const nowReady = mergedSubCount === 3;
    if (nowReady && !prevMergedReady.current) haptic([12, 30, 18]);
    prevMergedReady.current = nowReady;
  }, [step, mergedSubCount]);

  // Legacy deep-link handler: /onboarding?section=gender|phone|sports lands on
  // Step 1 and scrolls/focuses the correct mini-section header (motion-safe).
  const deepLinkedRef = useRef(false);
  useEffect(() => {
    if (deepLinkedRef.current) return;
    const section = (search as { section?: "sports" | "gender" | "phone" }).section;
    if (!section) return;
    deepLinkedRef.current = true;
    setStep(1);
    // Defer until Step 1 mounts.
    const t = window.setTimeout(() => {
      const target =
        section === "gender"
          ? mergedGenderRef.current
          : section === "phone"
            ? mergedPhoneRef.current
            : mergedSportsRef.current;
      target?.scrollIntoView({ behavior: scrollBehavior, block: "start" });
      target?.focus?.();
    }, 60);
    return () => window.clearTimeout(t);
  }, [search, scrollBehavior]);

  // Dedupe step views and sports_shown across re-renders/back-forward navs.
  const seenSteps = useRef<Set<number>>(new Set());
  const shownSports = useRef(false);
  // Per-step entry timestamps for `step_N_timing` events.
  const stepEnteredAt = useRef<number>(Date.now());
  const stepTimedFired = useRef<Set<number>>(new Set());
  // Sport-selection lifecycle guards.
  const sportSelectionStarted = useRef(false);
  const sportSelectionCompleted = useRef(false);
  // Skill-selection lifecycle guards.
  const skillSelectionStarted = useRef(false);
  const skillSelectionCompleted = useRef(false);
  const prevStep = useRef<number>(0);

  useEffect(() => {
    const manifestStep = ONBOARDING_STEPS[step];
    if (!seenSteps.current.has(step)) {
      seenSteps.current.add(step);
      track("onboarding_step_viewed", {
        step,
        step_key: manifestStep?.key ?? null,
        onboarding_version: ONBOARDING_VERSION,
      });
    }
    if (step === 1 && !shownSports.current) {
      shownSports.current = true;
      track("onboarding_sports_shown", {
        sports: sportsList.map((s) => s.name),
        step,
        step_key: manifestStep?.key ?? "sport_gender_phone",
        onboarding_version: ONBOARDING_VERSION,
      });
    }
    if (step === 1 && !sportSelectionStarted.current) {
      sportSelectionStarted.current = true;
      track("sport_selection_start", { available: sportsList.length });
    }
    if (step === 2 && !skillSelectionStarted.current) {
      skillSelectionStarted.current = true;
      track("skill_selection_start", { available: skillMeta.length });
    }
    // Fire timing for the step we just LEFT (prevStep), capped to once each.
    const left = prevStep.current;
    if (left !== step && !stepTimedFired.current.has(left)) {
      const dur = Date.now() - stepEnteredAt.current;
      stepTimedFired.current.add(left);
      track(`step_${left + 1}_timing`, { step: left, duration_ms: dur });
      // Sport picker complete fires the first time the user moves off step 1.
      if (left === 1 && !sportSelectionCompleted.current) {
        sportSelectionCompleted.current = true;
        track("sport_selection_complete", {
          selected_count: picked.sports.length,
          sports: picked.sports,
          duration_ms: dur,
        });
      }
      // Skill picker complete fires the first time the user moves off step 2.
      if (left === 2 && !skillSelectionCompleted.current) {
        skillSelectionCompleted.current = true;
        track("skill_selection_complete", {
          tier: picked.skill || null,
          selected: Boolean(picked.skill),
          duration_ms: dur,
        });
      }
    }
    stepEnteredAt.current = Date.now();
    prevStep.current = step;
  }, [step, picked.sports, picked.skill]);

  // Idempotency for completion: ref guards same-tab double-taps, the
  // `onboarded` profile flag guards reloads / different devices, and
  // `trackOnce` provides a localStorage backstop keyed by user id.
  const completing = useRef(false);
  const finish = async () => {
    if (completing.current) return;
    if (picked.sports.length === 0 || !picked.skill || !picked.size) {
      toast.error("Complete every step first.");
      return;
    }
    if (picked.gender !== "male" && picked.gender !== "female") {
      toast.error("Pick men's or women's category to continue.");
      setStep(1);
      return;
    }
    const phoneNorm = normalizeToE164(picked.phone);
    if (!phoneNorm.ok) {
      toast.error(`${describeNormalizeError(phoneNorm)} Try +60 12 345 6789.`);
      setStep(1);
      return;
    }
    const phoneE164 = phoneNorm.e164;
    completing.current = true;
    setBusy(true);

    // Fire submission-time analytics for ALL users (logged-in or not), so the
    // onboarding funnel actually has a "completed" stage to compare against.
    const completedFields = [
      picked.sports.length > 0 ? "sports" : null,
      picked.gender ? "gender" : null,
      phoneNorm.ok ? "phone" : null,
      picked.skill ? "skill" : null,
      picked.position ? "position" : null,
      picked.size ? "jersey_size" : null,
    ].filter(Boolean) as string[];
    track("onboarding_profile_fields_completed", {
      fields: completedFields,
      field_count: completedFields.length,
      sports_count: picked.sports.length,
      has_position: Boolean(picked.position),
      onboarding_version: ONBOARDING_VERSION,
    });

    // Final manifest step timing — `setStep` never fires for the last step,
    // so we record it here at submission time.
    const finalStepIndex = total - 1;
    if (!stepTimedFired.current.has(finalStepIndex)) {
      stepTimedFired.current.add(finalStepIndex);
      track(`step_${total}_timing`, {
        step: finalStepIndex,
        duration_ms: Date.now() - stepEnteredAt.current,
      });
    }
    // Backstop sport_selection_complete in case user submitted directly.
    if (!sportSelectionCompleted.current) {
      sportSelectionCompleted.current = true;
      track("sport_selection_complete", {
        selected_count: picked.sports.length,
        sports: picked.sports,
        duration_ms: 0,
      });
    }
    // Backstop skill_selection_complete in case user moved fast through.
    if (!skillSelectionCompleted.current) {
      skillSelectionCompleted.current = true;
      track("skill_selection_complete", {
        tier: picked.skill || null,
        selected: Boolean(picked.skill),
        duration_ms: 0,
      });
    }

    const authUser = authBoot.getState().user;
    const userId = getClientUserId();
    if (!userId) {
      completing.current = false;
      setBusy(false);
      navigate({ to: "/login" });
      return;
    }

    const completedProps = {
      sports: picked.sports,
      sport_count: picked.sports.length,
      skill: picked.skill,
      position: picked.position || null,
      jersey_size: picked.size,
      onboarding_version: ONBOARDING_VERSION,
      step_key: "review_finish",
    };

    // If the user is somehow already onboarded, skip the DB work but still
    // record the funnel completion (idempotent via trackOnce key).
    const { data: existing } = await supabase
      .from("profiles")
      .select("onboarded, display_name, avatar_url")
      .eq("id", userId)
      .maybeSingle();
    if (existing?.onboarded) {
      trackOnce(`onboarding_completed:${userId}`, "onboarding_completed", {
        ...completedProps,
        already_onboarded: true,
      });
      // Completion is a high-signal event. Start the authenticated insert now,
      // before navigation, rather than waiting up to 15s for the batch timer.
      // Best effort: analytics must never delay or prevent onboarding.
      void flushAnalytics();
      clearResumeState();
      clearDiagState();
      setBusy(false);
      {
        const dest = resolveNextStep({
          redirect: search.redirect ?? null,
          onboardingComplete: true,
        });
        navigate({ to: dest as never, replace: true });
      }
      return;
    }

    // Optional avatar upload to public "avatars" bucket under the user's
    // own folder. Best-effort: a failure here does not block onboarding —
    // but we surface the underlying code in the diagnostics panel AND offer
    // a one-tap retry that handles timeouts + permission-denied gracefully.
    const tryUploadAvatar = async (
      file: File,
    ): Promise<{
      url: string | null;
      err?: { code?: string; message?: string };
    }> => {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const path = `${userId}/avatar-${Date.now()}.${ext}`;
      const uploadPromise = supabase.storage
        .from("avatars")
        .upload(path, file, { upsert: true, contentType: file.type });
      const timeoutPromise = new Promise<{
        error: { code: string; message: string };
      }>((resolve) =>
        window.setTimeout(
          () =>
            resolve({
              error: { code: "TIMEOUT", message: "Upload timed out after 20s" },
            }),
          20000,
        ),
      );
      const result = (await Promise.race([uploadPromise, timeoutPromise])) as
        | { error: { code?: string; message?: string } | null }
        | { error: { code: string; message: string } };
      if (!result.error) {
        const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
        return { url: pub.publicUrl };
      }
      return {
        url: null,
        err: result.error as { code?: string; message?: string },
      };
    };
    const friendlyAvatarError = (err: { code?: string; message?: string }) => {
      switch (classifyAvatarError(err)) {
        case "timeout":
          return "Photo upload timed out (20s). Likely a slow connection — retry, or skip and add it later from your profile.";
        case "permission":
          return "Storage permission denied for your photo (RLS). Retry, or skip — your profile will still save with a letter avatar.";
        case "network":
          return "Network dropped while uploading your photo. Check your connection, then retry — or skip for now.";
        default:
          return "Couldn't attach your photo. Retry, or continue without it — you can add a photo later.";
      }
    };

    let avatarUrl: string | null = null;
    if (avatarFile) {
      const { url, err } = await tryUploadAvatar(avatarFile);
      bumpAvatarAttempt(err);
      if (url) {
        avatarUrl = url;
        recordDiag("avatar_uploaded");
        track("onboarding_avatar_uploaded", { size: avatarFile.size });
      } else if (err) {
        recordDiagError("avatar_upload", err);
        const toastId = toast.error(friendlyAvatarError(err), {
          description: err.code ? `Code ${err.code}` : undefined,
          duration: 14000,
          action: {
            label: "Retry photo",
            onClick: async () => {
              const retry = await tryUploadAvatar(avatarFile);
              bumpAvatarAttempt(retry.err);
              if (retry.url) {
                recordDiag("avatar_uploaded_retry");
                toast.success("Photo attached. Tap Complete again to save.");
              } else if (retry.err) {
                recordDiagError("avatar_upload_retry", retry.err);
                toast.error(friendlyAvatarError(retry.err), {
                  description: retry.err.code ? `Code ${retry.err.code}` : undefined,
                });
              }
            },
          },
          cancel: {
            label: "Skip for now",
            onClick: () => {
              setAvatarFile(null);
              setAvatarPreview(null);
              markAvatarSkipped();
              recordDiag("avatar_skipped");
              track("onboarding_avatar_skipped", {});
              toast.success(
                "Skipped photo. Tap Complete to finish — we'll glow up a letter avatar.",
                {
                  id: toastId,
                },
              );
            },
          },
        });
      }
    }

    // Belt-and-braces: if the trigger missed it (e.g. legacy users predating
    // the Google-metadata fix), fill display_name + avatar_url from auth
    // metadata so edit-profile shows the Google name + photo on first visit.
    const meta = (authUser?.user_metadata ?? {}) as Record<string, unknown>;
    const metaName =
      (typeof meta.display_name === "string" && meta.display_name) ||
      (typeof meta.full_name === "string" && meta.full_name) ||
      (typeof meta.name === "string" && meta.name) ||
      null;
    const metaAvatar =
      (typeof meta.avatar_url === "string" && meta.avatar_url) ||
      (typeof meta.picture === "string" && meta.picture) ||
      null;
    const fallbackDisplayName = !existing?.display_name?.trim() && metaName ? metaName : null;
    const fallbackAvatar = !avatarUrl && !existing?.avatar_url && metaAvatar ? metaAvatar : null;

    const friendlyError = (err: { message?: string; code?: string } | null | undefined) => {
      const msg = err?.message || "";
      if (err?.code === "42501" || /permission denied/i.test(msg)) {
        return "We couldn't save your profile due to a permissions issue. Please try again — if it keeps failing, contact support.";
      }
      if (err?.code === "23505" || /duplicate/i.test(msg)) {
        return "That username or profile is already taken. Please try again.";
      }
      if (/network|fetch|failed to fetch/i.test(msg)) {
        return "Network hiccup while saving. Check your connection and tap Retry.";
      }
      return msg || "Something went wrong saving your profile. Please try again.";
    };
    const showRetry = (label: string, err: { code?: string; message?: string }) => {
      recordDiagError(label, err);
      toast.error(friendlyError(err), {
        description: err?.code ? `Code ${err.code}` : undefined,
        duration: 10000,
        action: {
          label: "Retry",
          onClick: () => {
            completing.current = false;
            void finish();
          },
        },
      });
    };

    // Ensure the public profile row exists before touching the private one
    // (profiles_private.id has a FK to profiles.id).
    //
    // RLS-SAFE WRITE (conv-B): the auth trigger (handle_new_user) already
    // created this row, so UPDATE is the correct path — client upsert()
    // evaluates the INSERT policy and throws 42501 even when the row exists.
    // UPDATE self is covered by "profiles update self" (USING id=auth.uid());
    // INSERT is only the backstop for legacy users predating the trigger,
    // covered by "profiles insert self". No RLS widening, no RPC.
    const profilePatch = {
      onboarded: true,
      gender: picked.gender,
      phone: phoneE164,
      ...(avatarUrl
        ? { avatar_url: avatarUrl }
        : fallbackAvatar
          ? { avatar_url: fallbackAvatar }
          : {}),
      ...(fallbackDisplayName ? { display_name: fallbackDisplayName } : {}),
    };
    const { error: pErr } = existing
      ? await supabase.from("profiles").update(profilePatch).eq("id", userId)
      : await supabase.from("profiles").insert({ id: userId, ...profilePatch });
    if (pErr) {
      completing.current = false;
      setBusy(false);
      showRetry("profiles_upsert", pErr);
      return;
    }
    recordDiag("profile_saved");
    const { error: ppErr } = await supabase
      .from("profiles_private")
      .upsert({ id: userId, jersey_size: picked.size }, { onConflict: "id" });
    if (ppErr) {
      completing.current = false;
      setBusy(false);
      showRetry("profiles_private_upsert", ppErr);
      return;
    }
    recordDiag("profile_private_saved");
    const { data: sports, error: sportsErr } = await supabase
      .from("sports")
      .select("id,name,slug")
      .in("name", picked.sports);
    if (sportsErr) recordDiagError("sports_lookup", sportsErr);
    if (sports?.length) {
      const rows = sports.map((s) => ({
        user_id: userId,
        sport_id: s.id,
        skill_level: picked.skill || "beginner",
        positions: picked.position ? [picked.position] : [],
      }));
      const { error: usErr } = await supabase
        .from("user_sports")
        .upsert(rows, { onConflict: "user_id,sport_id" });
      if (usErr) recordDiagError("user_sports_upsert", usErr);
      else recordDiag("user_sports_saved");
      // Mirror key answers into user_sport_prefs so recommendations + Player Card pick them up immediately.
      const skillForPrefs = picked.skill === "pro" ? "advanced" : picked.skill || "any";
      const { error: uspErr } = await supabase.from("user_sport_prefs").upsert(
        {
          user_id: userId,
          favorite_sport_ids: sports.map((s) => s.id),
          skill_level: skillForPrefs,
          preferred_position: picked.position || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );
      if (uspErr) recordDiagError("user_sport_prefs_upsert", uspErr);

      // Seed the "tune your feed" prefs cache so favorites appear instantly
      // the first time the home discovery sheet opens — no fetch flicker.
      const seededPrefs = {
        favorite_sport_ids: sports.map((s) => s.id),
        skill_level: skillForPrefs,
        preferred_distance_km: 15,
        preferred_time_bands: ["evening"],
        barakah_mode: false,
        session_energy: "balanced",
        preferred_position: picked.position || null,
      };
      if (!uspErr && getClientUserId() === userId) qc.setQueryData(sportPrefsKey(userId), (old: any) => ({
        actorId: userId,
        sports: old?.sports ?? sports.map((s) => ({ id: s.id, name: s.name, slug: s.slug })),
        prefs: seededPrefs,
      }));
    }
    setBusy(false);
    recordDiag("completed");
    trackOnce(`onboarding_completed:${userId}`, "onboarding_completed", completedProps);
    // Trigger delivery immediately while the authenticated wizard is mounted.
    // Do not fabricate events or block a successful profile update on telemetry.
    void flushAnalytics();
    // Drop server-side profile cache so payments/participant lists pick up
    // the freshly-onboarded display name and avatar without TTL delay.
    notifyProfileUpdated({ data: {} }).catch(() => {});
    clearResumeState();
    clearDiagState();
    toast.success("Bismillah — welcome to ILWIR.");
    // Best-effort: prompt for push permission once onboarding completes so the
    // user starts receiving session/club alerts. Silent no-op when unsupported,
    // already-granted (just refreshes token), or denied.
    if (isPushSupported() && getCurrentPermission() === "default") {
      // Defer so the success toast paints first; never block navigation.
      window.setTimeout(() => {
        requestPushPermission()
          .then((result) => track("push_permission_prompted", { result, source: "onboarding" }))
          .catch(() => {});
      }, 400);
    } else if (isPushSupported() && getCurrentPermission() === "granted") {
      // Re-register token for the freshly-onboarded account.
      void requestPushPermission();
    }
    {
      const dest = resolveNextStep({
        redirect: search.redirect ?? null,
        onboardingComplete: true,
      });
      navigate({ to: dest as never, replace: true });
    }
  };

  return (
    <div
      data-protected-shell="onboarding"
      className="relative flex min-h-dvh flex-col bg-background"
    >
      {step === 4 && <FinaleAtmosphere />}

      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[40vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.35), transparent 70%)",
        }}
      />

      <header className="relative z-10 flex items-center gap-4 px-5 pt-5">
        <div className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-emerald shadow-emerald-soft">
          <span className="font-display text-sm font-bold text-primary-foreground">I</span>
        </div>
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-gradient-emerald transition-all motion-reduce:transition-none"
            style={{ width: `${progress}%` }}
            aria-hidden
          />
        </div>
        <div className="sr-only" role="status" aria-live="polite">
          Step {step + 1} of {total}
          {currentManifestStep ? `, ${currentManifestStep.playerLabel}` : ""}
          {step === 1 ? `, ${mergedSubCount} of 3 sections complete` : ""}
        </div>
        <span className="text-[10px] uppercase tracking-[0.3em] text-mist">
          {step + 1}/{total}
        </span>
        <button
          type="button"
          onClick={() => setDiagOpen((o) => !o)}
          aria-expanded={diagOpen}
          aria-label="Onboarding diagnostics"
          title="Onboarding diagnostics"
          className="grid h-7 w-7 place-items-center rounded-full border border-border/60 bg-background/60 text-[11px] text-mist hover:text-foreground"
        >
          ?
        </button>
      </header>

      {/* 42501 permission banner — surfaces the precise failing context so
          users (and support) can act without digging through console logs. */}
      {diag.lastPermissionCode === "42501" && (
        <div
          role="alert"
          className="relative z-10 mx-5 mt-3 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-100 shadow-sm"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold uppercase tracking-[0.2em] text-red-200">
                Permission denied · 42501
              </p>
              <p className="mt-1 text-red-100/90">
                {diag.lastPermissionContext
                  ? `Failed at: ${diag.lastPermissionContext}`
                  : "A database permission check blocked your save."}
              </p>
              {diag.lastPermissionMessage && (
                <p className="mt-1 break-words font-mono text-[10px] text-red-100/70">
                  {diag.lastPermissionMessage}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                completing.current = false;
                void finish();
              }}
              className="shrink-0 rounded-full border border-red-300/40 bg-red-400/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.15em] text-red-50 hover:bg-red-400/20"
            >
              Retry
            </button>
          </div>
        </div>
      )}

      {diagOpen && (
        <div className="relative z-10 mx-5 mt-3 rounded-xl border border-border/60 bg-card/80 p-3 text-xs text-mist shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold uppercase tracking-[0.2em] text-foreground/80">
              Diagnostics
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const payload = {
                    capturedAt: new Date().toISOString(),
                    step: step + 1,
                    totalSteps: total,
                    picked,
                    diag,
                    hasAvatarFile: !!avatarFile,
                    userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null,
                  };
                  const blob = JSON.stringify(payload, null, 2);
                  navigator.clipboard?.writeText(blob).then(
                    () => toast.success("Diagnostics copied"),
                    () => toast.error("Couldn't copy diagnostics"),
                  );
                }}
                className="text-[10px] uppercase tracking-[0.2em] text-mist hover:text-foreground"
              >
                Copy
              </button>
              <button
                type="button"
                onClick={() => {
                  const payload = {
                    capturedAt: new Date().toISOString(),
                    step: step + 1,
                    totalSteps: total,
                    picked,
                    diag,
                    hasAvatarFile: !!avatarFile,
                    userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null,
                  };
                  try {
                    const blob = new Blob([JSON.stringify(payload, null, 2)], {
                      type: "application/json",
                    });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `ilwir-onboarding-diagnostics-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(url);
                    toast.success("Diagnostics exported");
                  } catch {
                    toast.error("Couldn't export diagnostics");
                  }
                }}
                className="text-[10px] uppercase tracking-[0.2em] text-mist hover:text-foreground"
              >
                Export
              </button>
              <button
                type="button"
                onClick={() => {
                  resetDiagAvatar();
                  toast.success("Diagnostics reset", {
                    description:
                      "Cleared: avatar attempts, last avatar error (kind/code/message/time), retry timeline, skip flag. Kept: last successful step, last permission error, support notes.",
                    duration: 7000,
                  });
                }}
                className="text-[10px] uppercase tracking-[0.2em] text-mist hover:text-foreground"
              >
                Reset diagnostics
              </button>
            </div>
          </div>
          <dl className="mt-2 space-y-1">
            <div className="flex justify-between gap-3">
              <dt>Last successful step</dt>
              <dd className="font-mono text-foreground/90">{diag.lastStep}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Current step</dt>
              <dd className="font-mono text-foreground/90">
                {step + 1}/{total}
              </dd>
            </div>
            {diag.lastErrorContext && (
              <>
                <div className="flex justify-between gap-3">
                  <dt>Last error</dt>
                  <dd className="font-mono text-red-400">{diag.lastErrorContext}</dd>
                </div>
                {diag.lastErrorCode && (
                  <div className="flex justify-between gap-3">
                    <dt>Code</dt>
                    <dd className="font-mono text-red-400">{diag.lastErrorCode}</dd>
                  </div>
                )}
                {diag.lastErrorMessage && (
                  <div className="break-words text-red-400/90">{diag.lastErrorMessage}</div>
                )}
              </>
            )}
            {diag.lastPermissionCode && (
              <>
                <div className="mt-2 flex justify-between gap-3">
                  <dt>Last permission error</dt>
                  <dd className="font-mono text-red-400">{diag.lastPermissionCode}</dd>
                </div>
                {diag.lastPermissionContext && (
                  <div className="flex justify-between gap-3">
                    <dt>At</dt>
                    <dd className="font-mono text-red-400/90">{diag.lastPermissionContext}</dd>
                  </div>
                )}
                {diag.lastPermissionMessage && (
                  <div className="break-words text-red-400/80">{diag.lastPermissionMessage}</div>
                )}
              </>
            )}
            {(diag.avatarAttempts || diag.avatarSkipped || diag.avatarLastErrorCode) && (
              <>
                <div className="mt-2 flex justify-between gap-3">
                  <dt>Avatar attempts</dt>
                  <dd className="font-mono text-foreground/90">{diag.avatarAttempts ?? 0}</dd>
                </div>
                {diag.avatarSkipped && (
                  <div className="flex justify-between gap-3">
                    <dt>Avatar</dt>
                    <dd className="font-mono text-amber-400">skipped</dd>
                  </div>
                )}
                {diag.avatarLastErrorKind && (
                  <div className="flex justify-between gap-3">
                    <dt>Avatar failure</dt>
                    <dd className="font-mono text-red-400">{diag.avatarLastErrorKind}</dd>
                  </div>
                )}
                {diag.avatarLastErrorCode && (
                  <div className="flex justify-between gap-3">
                    <dt>Avatar error code</dt>
                    <dd className="font-mono text-red-400">{diag.avatarLastErrorCode}</dd>
                  </div>
                )}
                {diag.avatarLastErrorMessage && (
                  <div className="break-words text-red-400/90">{diag.avatarLastErrorMessage}</div>
                )}
                {!!diag.avatarAttemptHistory?.length && (
                  <div className="mt-1">
                    <dt className="text-mist/80">Retry timeline</dt>
                    <ul className="mt-1 space-y-0.5 font-mono text-[10px] text-mist">
                      {diag.avatarAttemptHistory.slice(-5).map((ts, i, arr) => {
                        const prev = i > 0 ? arr[i - 1] : undefined;
                        const delta = prev ? `+${Math.round((ts - prev) / 1000)}s` : "—";
                        return (
                          <li key={ts} className="flex justify-between gap-3">
                            <span>
                              #{(diag.avatarAttempts ?? arr.length) - (arr.length - 1 - i)}
                            </span>
                            <span>{new Date(ts).toLocaleTimeString()}</span>
                            <span>{delta}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </>
            )}
          </dl>
          {(() => {
            const redirectParam = (search as { redirect?: string | null }).redirect ?? null;
            const homeDest = resolveNextStep({
              redirect: redirectParam,
              onboardingComplete: true,
            });
            const finished = diag.lastStep === "completed" || diag.avatarSkipped === true;
            // Best-effort checklist using whatever client-side state/events
            // are already available — trackOnce() writes `lov:once:<key>` to
            // localStorage, so we surface any matching success markers.
            const hasOnceKey = (prefix: string) => {
              if (typeof window === "undefined") return false;
              try {
                for (let i = 0; i < window.localStorage.length; i++) {
                  const k = window.localStorage.key(i);
                  if (k && k.startsWith(`lov:once:${prefix}`)) return true;
                }
              } catch {
                /* ignore */
              }
              return false;
            };
            const checks: Array<{ label: string; ok: boolean }> = [
              {
                label: "Onboarding",
                ok: diag.lastStep === "completed" || hasOnceKey("onboarding_completed"),
              },
              {
                label: "Session join",
                ok: hasOnceKey("session_join") || hasOnceKey("session_joined"),
              },
              { label: "RSVP", ok: hasOnceKey("rsvp_") },
              {
                label: "Club create",
                ok: hasOnceKey("club_created") || hasOnceKey("club_create"),
              },
              {
                label: "Chat",
                ok: hasOnceKey("chat_sent") || hasOnceKey("chat_message"),
              },
              {
                label: "Payment receipt",
                ok: hasOnceKey("payment_receipt") || hasOnceKey("payment_received"),
              },
              {
                label: "MVP vote",
                ok: hasOnceKey("mvp_vote") || hasOnceKey("mvp_voted"),
              },
            ];
            return (
              <>
                <div className="mt-3 rounded-md border border-border/40 bg-background/40 p-2">
                  <div className="text-[10px] uppercase tracking-[0.2em] text-mist">
                    Home destination after finish
                  </div>
                  <div className="mt-1 break-all font-mono text-foreground/90">{homeDest}</div>
                  {redirectParam && (
                    <div className="mt-1 text-[10px] text-mist/80">
                      ?redirect = <span className="font-mono">{redirectParam}</span>
                    </div>
                  )}
                  <div className="mt-1 text-[10px] text-mist">
                    {finished
                      ? "You're past finish/skip — refresh-safe; this is where you'll land."
                      : "Will be used once you complete or skip onboarding."}
                  </div>
                </div>
                <div className="mt-3 rounded-md border border-border/40 bg-background/40 p-2">
                  <div className="text-[10px] uppercase tracking-[0.2em] text-mist">
                    Success checklist (this device)
                  </div>
                  <ul className="mt-1 space-y-0.5">
                    {checks.map((c) => (
                      <li key={c.label} className="flex items-center justify-between gap-3">
                        <span>{c.label}</span>
                        <span
                          className={cn(
                            "font-mono text-[10px]",
                            c.ok ? "text-emerald-400" : "text-mist",
                          )}
                        >
                          {c.ok ? "✓ done" : "— pending"}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1 text-[10px] text-mist">
                    Derived from local first-time success markers — clears if you wipe site data.
                  </p>
                </div>
              </>
            );
          })()}
          <p className="mt-2 text-[10px] text-mist/80">
            Your progress is saved automatically — sign in again on any device to continue where you
            left off. The diagnostics above survive page refreshes during retries.
          </p>
        </div>
      )}

      <main className="relative z-10 flex flex-1 flex-col px-5 py-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1"
          >
            {step === 0 && (
              <>
                <motion.p
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4 }}
                  className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow"
                >
                  Welcome
                </motion.p>
                <motion.h1
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.5,
                    delay: 0.05,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="mt-2 font-display text-[32px] font-bold leading-[1.05] text-pearl"
                >
                  No Ego.
                  <br />
                  Just <span className="text-gradient-emerald">ILWIR</span>.
                </motion.h1>
                <motion.p
                  key={welcomeTagline}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.12 }}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-gold/30 bg-gold/5 px-3 py-1 font-display text-[11px] font-semibold uppercase tracking-[0.18em] text-gradient-gold"
                >
                  <DiamondIcon className="h-3 w-3" still />
                  {t(welcomeTagline)}
                </motion.p>
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.5, delay: 0.2 }}
                  className="mt-3 text-sm leading-relaxed text-mist"
                >
                  The first premium Islamic sports super-app. Sessions, clubs, tournaments, deen —
                  one ecosystem for the Muslim athlete.
                </motion.p>
                <div className="mt-6 flex items-center gap-3">
                  <span className="h-px flex-1 bg-gradient-to-r from-transparent to-border" />
                  <span className="text-[10px] font-bold uppercase tracking-[0.4em] text-emerald-glow">
                    The Five Pillars
                  </span>
                  <span className="h-px flex-1 bg-gradient-to-l from-transparent to-border" />
                </div>
                <motion.div
                  className="mt-5 space-y-2.5"
                  initial="hidden"
                  animate="show"
                  variants={{
                    hidden: {},
                    show: {
                      transition: {
                        staggerChildren: 0.13,
                        delayChildren: 0.25,
                      },
                    },
                  }}
                >
                  {code.map((c, i) => (
                    <motion.div
                      key={c.l}
                      variants={{
                        hidden: { opacity: 0, x: -18, scale: 0.96 },
                        show: { opacity: 1, x: 0, scale: 1 },
                      }}
                      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                      className="group relative flex items-center gap-3 overflow-hidden rounded-2xl border border-border bg-card p-3.5"
                    >
                      {/* sweep highlight */}
                      <motion.span
                        aria-hidden
                        className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-emerald-400/10 to-transparent"
                        animate={{ x: ["-100%", "200%"] }}
                        transition={{
                          duration: 2.4,
                          delay: 0.5 + i * 0.13,
                          ease: "easeInOut",
                        }}
                      />
                      <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-emerald font-display text-base font-bold text-primary-foreground shadow-emerald-soft">
                        <span aria-hidden>{c.glyph}</span>
                        <motion.span
                          aria-hidden
                          className="absolute inset-0 rounded-xl ring-2 ring-emerald-300/40"
                          initial={{ opacity: 0, scale: 1 }}
                          animate={{
                            opacity: [0, 0.7, 0],
                            scale: [1, 1.4, 1.6],
                          }}
                          transition={{
                            duration: 1.6,
                            delay: 0.4 + i * 0.13,
                            ease: "easeOut",
                          }}
                        />
                      </span>
                      <div className="relative min-w-0">
                        <p className="font-display text-sm font-bold text-pearl">{t(c.l)}</p>
                        <p className="text-[12px] text-mist">{t(c.d)}</p>
                      </div>
                      <span className="relative ml-auto text-[10px] font-bold tabular-nums uppercase tracking-[0.2em] text-emerald-glow/70">
                        0{i + 1}
                      </span>
                    </motion.div>
                  ))}
                </motion.div>
              </>
            )}

            {step === 1 && (
              <>
                <h1 className="font-display text-[28px] font-bold leading-tight text-pearl">
                  Build your player profile
                </h1>
                <p className="mt-2 text-sm text-mist">
                  Three quick picks — sports, sessions, and how we reach you. Keep scrolling.
                </p>

                {/* Section 1 — Sports */}
                <section
                  ref={mergedSportsRef}
                  id="onb-section-sports"
                  aria-labelledby="onb-section-sports-heading"
                  tabIndex={-1}
                  className="mt-6 scroll-mt-24 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 rounded-2xl"
                >
                  <h2
                    id="onb-section-sports-heading"
                    className="text-[11px] font-bold uppercase tracking-[0.3em] text-emerald-glow"
                  >
                    01 · What do you play?
                  </h2>
                  <p className="mt-1 text-[12px] text-mist">
                    Tap every sport you play. They light up just for you.
                  </p>
                  <div className="relative mt-3">
                    <div className="grid grid-cols-2 gap-2.5">
                      {sportsList.map((s, i) => (
                        <SportTile
                          key={s.name}
                          sport={s}
                          selected={picked.sports.includes(s.name)}
                          onToggle={() => toggleSport(s.name)}
                          index={i}
                          insight={getSportInsight(s.name, picked.skill)}
                        />
                      ))}
                    </div>
                    {/* Bottom scroll-fade affordance — subtle hint there's more below */}
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-background to-transparent"
                    />
                  </div>
                  {picked.sports.length === 0 && (
                    <p className="mt-2 text-[11px] text-amber-200/80">
                      Pick at least 1 sport to unlock the next section.
                    </p>
                  )}
                </section>

                {/* Divider */}
                <div
                  className="my-10 h-px w-full bg-gradient-to-r from-transparent via-border to-transparent"
                  aria-hidden
                />

                {/* Section 2 — Gender */}
                <section
                  ref={mergedGenderRef}
                  id="onb-section-gender"
                  aria-labelledby="onb-section-gender-heading"
                  tabIndex={-1}
                  className="scroll-mt-24 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 rounded-2xl"
                >
                  <h2
                    id="onb-section-gender-heading"
                    className="text-[11px] font-bold uppercase tracking-[0.3em] text-emerald-glow"
                  >
                    02 · How should we address you?
                  </h2>
                  <p className="mt-1 text-[12px] text-mist">
                    We use this to match you to men's or women's sessions — so you only see games
                    you can actually play.
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    {(["male", "female"] as const).map((g) => {
                      const selected = picked.gender === g;
                      return (
                        <motion.button
                          key={g}
                          type="button"
                          whileTap={{ scale: 0.95 }}
                          animate={selected ? { scale: 1.03 } : { scale: 1 }}
                          transition={{
                            type: "spring",
                            stiffness: 380,
                            damping: 22,
                          }}
                          onClick={() => {
                            setPicked((p) => ({ ...p, gender: g }));
                            haptic(10);
                            track("onboarding_gender_selected" as any, {
                              gender: g,
                            });
                          }}
                          aria-pressed={selected}
                          className={cn(
                            "group relative flex items-center gap-3 overflow-hidden rounded-2xl border p-4 text-left transition",
                            selected
                              ? "border-emerald-400/60 bg-emerald-500/10 shadow-[0_0_0_1px_oklch(0.78_0.18_160_/_0.35)_inset,_0_18px_40px_-20px_oklch(0.78_0.18_160_/_0.55)]"
                              : "border-white/10 bg-white/5 hover:border-white/20",
                          )}
                        >
                          {selected && !prefersReducedMotion && (
                            <motion.span
                              aria-hidden
                              initial={{ scale: 0, opacity: 0.6 }}
                              animate={{ scale: 6, opacity: 0 }}
                              transition={{ duration: 0.5, ease: "easeOut" }}
                              className="absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-400/30"
                            />
                          )}
                          <Users2
                            className={cn(
                              "h-5 w-5 shrink-0",
                              selected ? "text-emerald-300" : "text-mist",
                            )}
                            aria-hidden
                          />
                          <div className="min-w-0">
                            <p className="font-display text-base font-bold capitalize text-pearl">
                              {g}
                            </p>
                            <p className="text-[10px] uppercase tracking-[0.2em] text-mist/80">
                              {g === "male" ? "Brother" : "Sister"}
                            </p>
                          </div>
                          {selected && (
                            <motion.span
                              initial={{ scale: 0, opacity: 0 }}
                              animate={{ scale: 1, opacity: 1 }}
                              transition={{
                                type: "spring",
                                stiffness: 420,
                                damping: 22,
                              }}
                              className="ml-auto grid h-6 w-6 place-items-center rounded-full bg-emerald-400/90 text-onyx"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </motion.span>
                          )}
                        </motion.button>
                      );
                    })}
                  </div>
                </section>

                {/* Divider */}
                <div
                  className="my-10 h-px w-full bg-gradient-to-r from-transparent via-border to-transparent"
                  aria-hidden
                />

                {/* Section 3 — Phone */}
                <section
                  ref={mergedPhoneRef}
                  id="onb-section-phone"
                  aria-labelledby="onb-section-phone-heading"
                  tabIndex={-1}
                  className="scroll-mt-24 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/60 rounded-2xl"
                >
                  <h2
                    id="onb-section-phone-heading"
                    className="text-[11px] font-bold uppercase tracking-[0.3em] text-emerald-glow"
                  >
                    03 · Stay in the loop
                  </h2>
                  <p className="mt-1 text-[12px] text-mist">
                    So your captain and ILWIR can reach you when the match is on.
                  </p>
                  <div className="mt-3">
                    <PhoneStep
                      value={picked.phone}
                      onChange={(v) => setPicked((p) => ({ ...p, phone: v }))}
                      compact
                    />
                  </div>
                </section>
              </>
            )}

            {step === 2 && (
              <Step title="Skill level" sub="Be honest. Workrate beats hype.">
                <div role="radiogroup" aria-label="Select your skill level" className="space-y-2.5">
                  {skillMeta.map((m, i) => (
                    <SkillCard
                      key={m.name}
                      meta={m}
                      selected={picked.skill === m.name}
                      onSelect={() => {
                        const wasSelected = picked.skill === m.name;
                        setPicked({
                          ...picked,
                          skill: wasSelected ? "" : m.name,
                        });
                        track(
                          wasSelected ? "onboarding_skill_deselected" : "onboarding_skill_selected",
                          { tier: m.name, level: m.level },
                        );
                      }}
                      index={i}
                    />
                  ))}
                </div>
              </Step>
            )}

            {step === 3 && (
              <Step3PositionsBlock
                pickedSports={picked.sports}
                pickedSkill={picked.skill}
                pickedPosition={picked.position}
                pickedPositionSport={picked.positionSport}
                onSelect={(sport: string, code: string) => {
                  const wasSelected = picked.position === code && picked.positionSport === sport;
                  setPicked({
                    ...picked,
                    position: wasSelected ? "" : code,
                    positionSport: wasSelected ? "" : sport,
                  });
                  track(
                    wasSelected ? "onboarding_position_deselected" : "onboarding_position_selected",
                    { position: code, sport },
                  );
                }}
              />
            )}

            {step === 4 && (
              <Step title="Your identity" sub="Add a photo and pick your kit size. Done.">
                <AvatarUploadCard
                  preview={avatarPreview}
                  busy={avatarBusy}
                  fallbackLetter={"A"}
                  sportTint={picked.sports[0] ?? null}
                  onPick={(file: File) => {
                    // Open the crop modal — we only commit preview + file
                    // after the user confirms framing.
                    setPendingCropFile(file);
                    track("onboarding_avatar_selected", { size: file.size });
                  }}
                  onClear={() => {
                    setAvatarFile(null);
                    setAvatarPreview(null);
                    track("onboarding_avatar_cleared", {});
                  }}
                />
                <div className="mt-6 mb-2 flex items-center gap-3">
                  <span className="h-px flex-1 bg-gradient-to-r from-transparent to-border" />
                  <span className="text-[10px] font-bold uppercase tracking-[0.4em] text-emerald-glow">
                    Jersey size
                  </span>
                  <span className="h-px flex-1 bg-gradient-to-l from-transparent to-border" />
                </div>
                <div
                  role="radiogroup"
                  aria-label="Select your jersey size"
                  className="grid grid-cols-2 gap-3 sm:gap-3.5"
                >
                  {sizes.map((s, i) => (
                    <SizeCard
                      key={s}
                      size={s}
                      selected={picked.size === s}
                      onSelect={() => {
                        const wasSelected = picked.size === s;
                        setPicked({ ...picked, size: wasSelected ? "" : s });
                        track(
                          wasSelected ? "onboarding_size_deselected" : "onboarding_size_selected",
                          { size: s },
                        );
                      }}
                      index={i}
                    />
                  ))}
                </div>
                <div className="mt-6 mb-2 flex items-center gap-3">
                  <span className="h-px flex-1 bg-gradient-to-r from-transparent to-border" />
                  <span className="text-[10px] font-bold uppercase tracking-[0.4em] text-emerald-glow">
                    Live discovery
                  </span>
                  <span className="h-px flex-1 bg-gradient-to-l from-transparent to-border" />
                </div>
                <LocationBenefitCard variant="block" />
              </Step>
            )}

            {step === 5 && (
              <ReviewPanel
                sports={picked.sports}
                gender={picked.gender}
                phone={picked.phone}
                onEditSports={() => setStep(1)}
                onEditGender={() => setStep(1)}
                onEditPhone={() => setStep(1)}
              />
            )}
          </motion.div>
        </AnimatePresence>

        <div className="relative z-10 mt-6 flex items-center gap-2">
          {step > 0 && (
            <button
              onClick={() => setStep((s) => s - 1)}
              className="rounded-full border border-border bg-card px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.18em] text-mist transition hover:border-emerald-core/40"
            >
              Back
            </button>
          )}
          {(() => {
            const phoneValid = normalizeToE164(picked.phone).ok;
            const genderValid = picked.gender === "male" || picked.gender === "female";
            const stepReady =
              step === 0
                ? true
                : step === 1
                  ? picked.sports.length > 0 && genderValid && phoneValid
                  : step === 2
                    ? Boolean(picked.skill)
                    : step === 3
                      ? true
                      : step === 4
                        ? Boolean(picked.size)
                        : /* step 5 review */ picked.sports.length > 0 &&
                          Boolean(picked.skill) &&
                          Boolean(picked.size) &&
                          genderValid &&
                          phoneValid;
            const stepGuidance =
              step === 1 && !(picked.sports.length > 0 && genderValid && phoneValid)
                ? picked.sports.length === 0
                  ? "Pick at least 1 sport to continue — this tailors your sessions and player card."
                  : !genderValid
                    ? "Pick men's or women's so we match you to the right sessions."
                    : "Add a valid mobile number so your captain can reach you."
                : null;
            if (step < total - 1) {
              return (
                <div className="flex flex-1 flex-col gap-1.5">
                  <button
                    onClick={() => setStep((s) => s + 1)}
                    disabled={!stepReady}
                    className="flex items-center justify-center gap-2 rounded-full bg-gradient-emerald px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-primary-foreground shadow-emerald-soft transition motion-reduce:transition-none active:scale-[0.98] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-400/50"
                  >
                    Continue <ArrowRight className="h-4 w-4" />
                  </button>
                  {stepGuidance && (
                    <p className="text-center text-[11px] text-amber-200/80">{stepGuidance}</p>
                  )}
                </div>
              );
            }
            return <FinaleCTA busy={busy} ready={stepReady} onClick={finish} />;
          })()}
        </div>
      </main>

      {/* Avatar crop modal — square frame, zoom + drag, 512×512 JPEG output. */}
      <AvatarCropModal
        file={pendingCropFile}
        ringFrom={sportsList.find((s) => s.name === picked.sports[0])?.from ?? "#10b981"}
        ringTo={sportsList.find((s) => s.name === picked.sports[0])?.to ?? "#fbbf24"}
        onCancel={() => setPendingCropFile(null)}
        onConfirm={(blob, dataUrl) => {
          const cropped = new File([blob], "avatar-cropped.jpg", {
            type: "image/jpeg",
          });
          setAvatarFile(cropped);
          setAvatarPreview(dataUrl);
          setPendingCropFile(null);
          track("onboarding_avatar_cropped", { size: cropped.size });
        }}
      />
    </div>
  );
}

function Step({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <>
      <h1 className="font-display text-[28px] font-bold leading-tight text-pearl">{title}</h1>
      <p className="mt-2 text-sm text-mist">{sub}</p>
      <div className="mt-6">{children}</div>
    </>
  );
}

/**
 * Phone step — required, E.164 normalize via the canonical normalizeToE164
 * helper (same path the Bland AI confirm-call pipeline uses), with live
 * border, green check celebration when valid, and the AI-call expectation +
 * consent copy. Writes profiles.phone on finish (handled in finish()).
 */
function PhoneStep({
  value,
  onChange,
  compact = false,
}: {
  value: string;
  onChange: (v: string) => void;
  compact?: boolean;
}) {
  const [savedPhone, setSavedPhone] = useState<string | null>(null);
  const [savedLoaded, setSavedLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { currentUserId } = await import("@/lib/current-user");
        const uid = await currentUserId();
        if (cancelled || !uid) {
          if (!cancelled) setSavedLoaded(true);
          return;
        }
        const { data } = await supabase.rpc("get_my_phone");
        if (cancelled) return;
        const row = Array.isArray(data) ? (data[0] as any) : (data as any);
        const p = typeof row === "string" ? row : (row?.phone ?? null);
        if (p) setSavedPhone(p);
      } catch {
        /* ignore */
      } finally {
        if (!cancelled) setSavedLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const validation = useMemo(() => {
    if (!value.trim()) return { state: "empty" as const };
    const r = normalizeToE164(value);
    if (r.ok) return { state: "valid" as const, e164: r.e164 };
    return { state: "invalid" as const, message: describeNormalizeError(r) };
  }, [value]);

  const savedNormalized = savedPhone ? normalizeToE164(savedPhone) : null;
  const hasSaved =
    savedLoaded &&
    savedNormalized?.ok &&
    savedNormalized.e164 !== (validation.state === "valid" ? validation.e164 : "");

  const body = (
    <section className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5">
      {hasSaved && savedNormalized?.ok && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-100/90">
          <span>
            Saved on your profile:{" "}
            <span className="font-mono text-emerald-200">{savedNormalized.e164}</span>
          </span>
          <button
            type="button"
            onClick={() => onChange(savedNormalized.e164)}
            className="rounded-full border border-emerald-400/40 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-200 hover:bg-emerald-400/10"
          >
            Use saved
          </button>
        </div>
      )}

      <label className="block">
        <span className="text-xs font-semibold uppercase tracking-wider text-mist">
          Mobile number
        </span>
        <motion.div
          animate={
            validation.state === "valid"
              ? {
                  boxShadow:
                    "0 0 0 1px oklch(0.78 0.18 160 / 0.55), 0 18px 40px -22px oklch(0.78 0.18 160 / 0.55)",
                }
              : { boxShadow: "0 0 0 0 transparent" }
          }
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            "mt-2 flex items-center gap-2 rounded-xl border bg-background px-3 transition-colors",
            validation.state === "invalid"
              ? "border-rose-500/40"
              : validation.state === "valid"
                ? "border-emerald-500/50"
                : "border-white/10",
          )}
        >
          <PhoneIcon
            className={cn(
              "h-4 w-4",
              validation.state === "valid" ? "text-emerald-300" : "text-emerald-300/70",
            )}
          />
          <Input
            inputMode="tel"
            autoComplete="tel"
            placeholder="+60 12 345 6789"
            className="border-0 bg-transparent shadow-none focus-visible:ring-0"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-invalid={validation.state === "invalid"}
          />
          {validation.state === "valid" && (
            <motion.span
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 420, damping: 20 }}
            >
              <Check className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden />
            </motion.span>
          )}
        </motion.div>
        <span className="mt-1 block text-[11px] text-mist">
          Default country: Malaysia (+60). Use full international format for others.
        </span>
        {validation.state === "valid" && (
          <p className="mt-1 text-[11px] text-emerald-300">
            Will dial as <span className="font-mono">{validation.e164}</span>
          </p>
        )}
        {validation.state === "invalid" && (
          <p role="alert" className="mt-1 text-[11px] text-rose-300">
            {validation.message} — try <span className="font-mono">+60 12 345 6789</span>
          </p>
        )}
        <p className="mt-2 text-[11px] text-mist/80">
          We'll only WhatsApp/call you for match updates — never spam, never shared.
        </p>
      </label>

      <div className="space-y-2 rounded-xl border border-emerald-500/15 bg-emerald-500/5 p-3">
        <p className="flex items-start gap-2 text-xs text-emerald-100/85">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" />
          <span>
            ILWIR's assistant may WhatsApp or call you to confirm your spot — so you never miss a
            game or play short. Only your captain and ILWIR see it. Never shared.
          </span>
        </p>
        <Link
          to="/settings/notifications"
          search={{ returnTo: "/onboarding?section=phone" } as never}
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-200 transition hover:bg-emerald-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
        >
          Manage AI calls (allow_ai_calls) <ArrowRight className="h-3 w-3" aria-hidden />
        </Link>
      </div>
    </section>
  );
  if (compact) return body;
  return (
    <Step
      title="Add your number"
      sub="Your number is how your squad and ILWIR reach you for matches — so you never miss a game or play short."
    >
      {body}
    </Step>
  );
}

/**
 * ReviewPanel — cinematic final review of the user's onboarding picks
 * (sports · gender · normalized phone). Motion-safe: static premium glow
 * with subtle spring-in stagger; every row has an Edit button that jumps
 * back to the relevant step for re-validation.
 */
function ReviewPanel({
  sports,
  gender,
  phone,
  onEditSports,
  onEditGender,
  onEditPhone,
}: {
  sports: string[];
  gender: string;
  phone: string;
  onEditSports: () => void;
  onEditGender: () => void;
  onEditPhone: () => void;
}) {
  const phoneNorm = normalizeToE164(phone);
  const phoneDisplay = phoneNorm.ok ? phoneNorm.e164 : phone || "—";
  const phoneOk = phoneNorm.ok;

  const rows: Array<{
    key: string;
    label: string;
    value: React.ReactNode;
    onEdit: () => void;
    ok: boolean;
  }> = [
    {
      key: "sports",
      label: "Sports",
      value:
        sports.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {sports.map((s) => (
              <span
                key={s}
                className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-100"
              >
                {s}
              </span>
            ))}
          </div>
        ) : (
          <span className="text-rose-300/80 text-xs">Pick at least 1</span>
        ),
      onEdit: onEditSports,
      ok: sports.length > 0,
    },
    {
      key: "gender",
      label: "Gender",
      value: (
        <span
          className={cn(
            "font-display text-sm font-bold capitalize",
            gender ? "text-pearl" : "text-rose-300/80",
          )}
        >
          {gender || "Not set"}
        </span>
      ),
      onEdit: onEditGender,
      ok: gender === "male" || gender === "female",
    },
    {
      key: "phone",
      label: "Phone",
      value: (
        <span
          className={cn("font-mono text-sm", phoneOk ? "text-emerald-200" : "text-rose-300/80")}
        >
          {phoneDisplay}
        </span>
      ),
      onEdit: onEditPhone,
      ok: phoneOk,
    },
  ];

  return (
    <Step
      title="Review your identity"
      sub="A quick look before we light it up. Tap Edit on any row to re-validate."
    >
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-3xl border border-emerald-500/25 bg-gradient-to-b from-emerald-500/10 via-white/5 to-transparent p-5 shadow-[0_30px_80px_-40px_oklch(0.78_0.18_160_/_0.55)]"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 right-[-20%] h-64 w-64 rounded-full bg-emerald-400/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 left-[-10%] h-56 w-56 rounded-full bg-amber-300/10 blur-3xl"
        />

        <div className="relative flex items-center gap-2">
          <DiamondIcon className="h-4 w-4" still />
          <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-200">
            Final review · 5 Pillars
          </span>
        </div>

        <ul className="relative mt-4 divide-y divide-white/5">
          {rows.map((row, i) => (
            <motion.li
              key={row.key}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                delay: 0.08 + i * 0.06,
                type: "spring",
                stiffness: 340,
                damping: 26,
              }}
              className="flex items-start justify-between gap-3 py-3"
            >
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-mist">
                  {row.label}
                </p>
                <div className="mt-1">{row.value}</div>
              </div>
              <div className="flex items-center gap-2">
                {row.ok ? (
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-emerald-400/90 text-onyx">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                ) : (
                  <span className="grid h-6 w-6 place-items-center rounded-full bg-rose-400/80 text-onyx">
                    <X className="h-3.5 w-3.5" />
                  </span>
                )}
                <button
                  type="button"
                  onClick={row.onEdit}
                  className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-pearl transition hover:border-emerald-400/40 hover:text-emerald-200"
                >
                  Edit
                </button>
              </div>
            </motion.li>
          ))}
        </ul>

        <p className="relative mt-4 flex items-start gap-2 rounded-xl border border-emerald-500/15 bg-emerald-500/5 p-3 text-[11px] text-emerald-100/80">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" />
          <span>Sport. Brotherhood. Community. Identity. Deen. Tap Complete to enter ILWIR.</span>
        </p>
      </motion.section>
    </Step>
  );
}

/**
 * Premium sport tile with vibrant per-sport gradient, animated emoji + lucide
 * icon stack, ripple tap feedback, glow pulse on select, and spring scale.
 */
function SportTile({
  sport,
  selected,
  onToggle,
  index,
  insight,
}: {
  sport: SportMeta;
  selected: boolean;
  onToggle: () => void;
  index: number;
  insight?: string;
}) {
  const { t } = useI18n();
  const Icon = sport.icon;
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);

  const handleTap = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const id = Date.now() + Math.random();
    setRipples((r) => [...r, { id, x: e.clientX - rect.left, y: e.clientY - rect.top }]);
    setTimeout(() => setRipples((r) => r.filter((p) => p.id !== id)), 650);
    onToggle();
  };

  return (
    <motion.button
      type="button"
      onClick={handleTap}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        delay: Math.min(index * 0.025, 0.4),
        duration: 0.35,
        ease: [0.22, 1, 0.36, 1],
      }}
      whileTap={{ scale: 0.96 }}
      whileHover={{ y: -2 }}
      aria-pressed={selected}
      className={cn(
        "group relative isolate flex items-start gap-3 overflow-hidden rounded-2xl border px-3.5 py-3 text-left",
        "transition-[border-color,box-shadow,transform] duration-300 ease-out",
        selected
          ? "border-transparent text-pearl"
          : "border-border bg-card hover:border-emerald-core/40",
      )}
      style={
        selected
          ? {
              backgroundImage: `linear-gradient(135deg, ${sport.from}26, ${sport.to}40)`,
              boxShadow: `0 0 0 1px ${sport.from}66, 0 10px 30px -12px ${sport.to}80, inset 0 1px 0 ${sport.from}33`,
            }
          : undefined
      }
    >
      {/* Glow pulse on select */}
      <AnimatePresence>
        {selected && (
          <motion.span
            aria-hidden
            key="glow"
            initial={{ opacity: 0.7, scale: 0.6 }}
            animate={{ opacity: 0, scale: 1.4 }}
            transition={{ duration: 0.7, ease: "easeOut" }}
            className="pointer-events-none absolute -inset-1 -z-10 rounded-3xl blur-2xl"
            style={{
              background: `radial-gradient(closest-side, ${sport.from}80, transparent 70%)`,
            }}
          />
        )}
      </AnimatePresence>

      {/* Ripple stack */}
      <span className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-2xl">
        <AnimatePresence>
          {ripples.map((r) => (
            <motion.span
              key={r.id}
              initial={{ opacity: 0.4, scale: 0 }}
              animate={{ opacity: 0, scale: 4 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.6, ease: "easeOut" }}
              style={{
                left: r.x - 40,
                top: r.y - 40,
                background: `radial-gradient(circle, ${sport.from} 0%, transparent 70%)`,
              }}
              className="absolute h-20 w-20 rounded-full"
            />
          ))}
        </AnimatePresence>
      </span>

      {/* Icon block */}
      <motion.span
        animate={
          selected ? { rotate: [0, -10, 8, 0], scale: [1, 1.18, 1.05] } : { rotate: 0, scale: 1 }
        }
        transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          "relative mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl text-lg",
          "transition-shadow duration-300",
          selected ? "shadow-lg" : "bg-muted text-mist",
        )}
        style={
          selected
            ? {
                backgroundImage: `linear-gradient(135deg, ${sport.from}, ${sport.to})`,
                boxShadow: `0 6px 18px -6px ${sport.to}cc, inset 0 1px 0 #ffffff33`,
              }
            : undefined
        }
      >
        <span
          aria-hidden
          className={cn(
            "absolute text-xl transition-all duration-300",
            selected
              ? "opacity-100 scale-110 drop-shadow-[0_2px_4px_rgba(0,0,0,0.4)]"
              : "opacity-0 scale-75",
          )}
        >
          {sport.emoji}
        </span>
        <Icon
          className={cn(
            "h-4.5 w-4.5 transition-opacity duration-300",
            selected ? "opacity-0" : "opacity-100",
          )}
          strokeWidth={2.2}
        />
      </motion.span>

      {/* Text */}
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "text-sm font-semibold transition-colors",
              selected ? "text-pearl" : "text-pearl",
            )}
            style={selected ? { textShadow: `0 0 18px ${sport.from}80` } : undefined}
          >
            {sport.name}
          </span>
          <AnimatePresence>
            {selected && (
              <motion.span
                key="check"
                initial={{ scale: 0, rotate: -90, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                exit={{ scale: 0, opacity: 0 }}
                transition={{ type: "spring", stiffness: 500, damping: 18 }}
                className="grid h-5 w-5 place-items-center rounded-full"
                style={{
                  backgroundImage: `linear-gradient(135deg, ${sport.from}, ${sport.to})`,
                  boxShadow: `0 4px 12px -2px ${sport.to}aa`,
                }}
              >
                <Check className="h-3 w-3 text-white" strokeWidth={3} />
              </motion.span>
            )}
          </AnimatePresence>
        </span>
        <span className="mt-0.5 block text-[11px] leading-snug text-mist">{t(sport.desc)}</span>
        {/* Hybrid AI insight — appears once selected; tier-aware via getSportInsight. */}
        <AnimatePresence>
          {selected && insight && (
            <motion.span
              key={insight}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="mt-1.5 inline-flex items-center gap-1 rounded-full border border-gold/30 bg-gold/5 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-gradient-gold"
              style={{ textShadow: `0 0 12px ${sport.from}55` }}
            >
              <span aria-hidden>✦</span>
              {t(insight)}
            </motion.span>
          )}
        </AnimatePresence>
      </span>
    </motion.button>
  );
}

/**
 * Premium skill card — animated tap ripple, per-tier gradient identity,
 * progression bar that fills with a spring, glow pulse, and check stamp.
 */
function SkillCard({
  meta,
  selected,
  onSelect,
  index,
}: {
  meta: SkillMeta;
  selected: boolean;
  onSelect: () => void;
  index: number;
}) {
  const { t } = useI18n();
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);

  const triggerRipple = (x: number, y: number) => {
    const id = Date.now() + Math.random();
    setRipples((r) => [...r, { id, x, y }]);
    setTimeout(() => setRipples((r) => r.filter((p) => p.id !== id)), 700);
  };

  const handleTap = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (selected) {
      // Deselect — lighter, single short tick.
      haptic(8);
      onSelect();
      return;
    }
    // Select — slightly more pronounced double tick (works on Android;
    // iOS Safari ignores Vibration API silently — no error, no harm).
    haptic([10, 30, 14]);
    const rect = e.currentTarget.getBoundingClientRect();
    triggerRipple(e.clientX - rect.left, e.clientY - rect.top);
    onSelect();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      if (selected) {
        haptic(8);
      } else {
        haptic([10, 30, 14]);
        const rect = e.currentTarget.getBoundingClientRect();
        triggerRipple(rect.width / 2, rect.height / 2);
      }
      onSelect();
    }
  };

  const a11yLabel = `${t(meta.label)} skill — ${t(meta.desc)} Tier ${meta.level} of 4.`;

  return (
    <motion.button
      type="button"
      onClick={handleTap}
      onKeyDown={handleKeyDown}
      initial={{ opacity: 0, y: 14 }}
      animate={{
        opacity: 1,
        y: selected ? -2 : 0,
        scale: selected ? 1.015 : 1,
      }}
      transition={{
        delay: Math.min(index * 0.05, 0.2),
        type: "spring",
        stiffness: 320,
        damping: 22,
      }}
      whileTap={{ scale: 0.97 }}
      whileHover={{ y: -2 }}
      role="radio"
      aria-checked={selected}
      aria-label={a11yLabel}
      tabIndex={0}
      className={cn(
        "group relative isolate flex w-full items-center gap-4 overflow-hidden rounded-2xl border px-4 py-4 text-left",
        "transition-[border-color,box-shadow] duration-300 ease-out",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        selected
          ? "border-transparent text-pearl"
          : "border-border bg-card hover:border-emerald-core/40",
      )}
      style={
        selected
          ? {
              backgroundImage: `linear-gradient(135deg, ${meta.from}26, ${meta.to}40)`,
              boxShadow: `0 0 0 1px ${meta.from}66, 0 14px 38px -14px ${meta.to}aa, inset 0 1px 0 ${meta.from}33`,
            }
          : undefined
      }
    >
      {/* Soft glow pulse on select */}
      <AnimatePresence>
        {selected && (
          <motion.span
            aria-hidden
            key="glow"
            initial={{ opacity: 0.7, scale: 0.6 }}
            animate={{ opacity: 0, scale: 1.3 }}
            transition={{ duration: 0.75, ease: "easeOut" }}
            className="pointer-events-none absolute -inset-1 -z-10 rounded-3xl blur-2xl"
            style={{
              background: `radial-gradient(closest-side, ${meta.from}80, transparent 70%)`,
            }}
          />
        )}
      </AnimatePresence>

      {/* Ripple stack */}
      <span className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-2xl">
        <AnimatePresence>
          {ripples.map((r) => (
            <motion.span
              key={r.id}
              initial={{ opacity: 0.45, scale: 0 }}
              animate={{ opacity: 0, scale: 5 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.65, ease: "easeOut" }}
              style={{
                left: r.x - 50,
                top: r.y - 50,
                background: `radial-gradient(circle, ${meta.from} 0%, transparent 70%)`,
              }}
              className="absolute h-24 w-24 rounded-full"
            />
          ))}
        </AnimatePresence>
      </span>

      {/* Emoji medallion */}
      <motion.span
        animate={
          selected ? { rotate: [0, -12, 10, 0], scale: [1, 1.2, 1.08] } : { rotate: 0, scale: 1 }
        }
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          "relative grid h-12 w-12 shrink-0 place-items-center rounded-xl text-2xl",
          "transition-shadow duration-300",
          selected ? "shadow-lg" : "bg-muted",
        )}
        style={
          selected
            ? {
                backgroundImage: `linear-gradient(135deg, ${meta.from}, ${meta.to})`,
                boxShadow: `0 8px 22px -8px ${meta.to}cc, inset 0 1px 0 #ffffff33`,
              }
            : undefined
        }
      >
        <span
          aria-hidden
          className={cn(
            "transition-all duration-300",
            selected ? "drop-shadow-[0_2px_4px_rgba(0,0,0,0.4)]" : "opacity-80 grayscale",
          )}
        >
          {meta.emoji}
        </span>
      </motion.span>

      {/* Body */}
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span
            className="font-display text-base font-bold text-pearl"
            style={selected ? { textShadow: `0 0 18px ${meta.from}80` } : undefined}
          >
            {t(meta.label)}
          </span>
          <AnimatePresence>
            {selected && (
              <motion.span
                key="check"
                initial={{ scale: 0, rotate: -90, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                exit={{ scale: 0, opacity: 0 }}
                transition={{ type: "spring", stiffness: 500, damping: 18 }}
                className="grid h-5 w-5 place-items-center rounded-full"
                style={{
                  backgroundImage: `linear-gradient(135deg, ${meta.from}, ${meta.to})`,
                  boxShadow: `0 4px 12px -2px ${meta.to}aa`,
                }}
              >
                <Check className="h-3 w-3 text-white" strokeWidth={3} />
              </motion.span>
            )}
          </AnimatePresence>
        </span>
        <span className="mt-0.5 block text-[11px] leading-snug text-mist">{t(meta.desc)}</span>

        {/* Progression bars — fill smoothly to the tier on select,
            revert cleanly to a dim baseline on deselect. */}
        <span
          className="mt-2 flex items-center gap-1"
          aria-label={`Tier ${meta.level} of 4`}
          role="img"
        >
          {[1, 2, 3, 4].map((i) => {
            const inTier = i <= meta.level;
            return (
              <span
                key={i}
                aria-hidden
                className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted/60"
              >
                <motion.span
                  className="absolute inset-y-0 left-0 origin-left rounded-full"
                  initial={false}
                  animate={{
                    scaleX: selected ? (inTier ? 1 : 0.15) : inTier ? 0.55 : 0.1,
                    opacity: selected ? (inTier ? 1 : 0.2) : inTier ? 0.55 : 0.18,
                  }}
                  transition={{
                    type: "spring",
                    stiffness: 260,
                    damping: 26,
                    delay: selected && inTier ? (i - 1) * 0.07 : 0,
                  }}
                  style={{
                    width: "100%",
                    background: inTier
                      ? `linear-gradient(90deg, ${meta.from}, ${meta.to})`
                      : `linear-gradient(90deg, ${meta.from}55, ${meta.to}55)`,
                    boxShadow: selected && inTier ? `0 0 10px -1px ${meta.from}cc` : undefined,
                  }}
                />
              </span>
            );
          })}
        </span>
        <span className="sr-only" aria-live="polite">
          {selected ? `${t(meta.label)} selected.` : ""}
        </span>
      </span>
    </motion.button>
  );
}

/**
 * Premium position card — vibrant per-position identity, animated active
 * border, glow pulse, ripple tap, scale/bounce feedback, and full
 * keyboard/screen-reader accessibility as a radio.
 */
function PositionCard({
  meta,
  selected,
  onSelect,
  index,
}: {
  meta: PositionMeta;
  selected: boolean;
  onSelect: () => void;
  index: number;
}) {
  const { t } = useI18n();
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);

  const triggerRipple = (x: number, y: number) => {
    const id = Date.now() + Math.random();
    setRipples((r) => [...r, { id, x, y }]);
    setTimeout(() => setRipples((r) => r.filter((p) => p.id !== id)), 700);
  };

  const fire = (x: number, y: number) => {
    if (selected) {
      haptic(8);
    } else {
      haptic([10, 30, 14]);
      triggerRipple(x, y);
    }
    onSelect();
  };

  const handleTap = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    fire(e.clientX - rect.left, e.clientY - rect.top);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      fire(rect.width / 2, rect.height / 2);
    }
  };

  return (
    <motion.button
      type="button"
      onClick={handleTap}
      onKeyDown={handleKeyDown}
      role="radio"
      aria-checked={selected}
      aria-label={`${t(meta.label)} (${meta.code}) — ${t(meta.desc)}`}
      tabIndex={0}
      initial={{ opacity: 0, y: 12, scale: 0.95 }}
      animate={{
        opacity: 1,
        y: selected ? -3 : 0,
        scale: selected ? 1.02 : 1,
      }}
      transition={{
        delay: Math.min(index * 0.05, 0.2),
        type: "spring",
        stiffness: 320,
        damping: 22,
      }}
      whileTap={{ scale: 0.95 }}
      whileHover={{ y: -2 }}
      className={cn(
        "group relative isolate flex aspect-[4/5] w-full flex-col items-center justify-between overflow-hidden rounded-2xl border px-3 py-4 text-center",
        "transition-[border-color,box-shadow] duration-300 ease-out",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        selected
          ? "border-transparent text-pearl"
          : "border-border bg-card text-pearl hover:border-emerald-core/40",
      )}
      style={
        selected
          ? {
              backgroundImage: `linear-gradient(150deg, ${meta.from}26, ${meta.to}40)`,
              boxShadow: `0 0 0 1px ${meta.from}80, 0 16px 40px -16px ${meta.to}cc, inset 0 1px 0 ${meta.from}40`,
            }
          : undefined
      }
    >
      {/* Animated conic border on select */}
      <AnimatePresence>
        {selected && (
          <motion.span
            aria-hidden
            key="ring"
            initial={{ opacity: 0, rotate: 0 }}
            animate={{ opacity: 0.55, rotate: 360 }}
            exit={{ opacity: 0 }}
            transition={{
              opacity: { duration: 0.35 },
              rotate: { duration: 6, ease: "linear", repeat: Infinity },
            }}
            className="pointer-events-none absolute -inset-px -z-10 rounded-2xl"
            style={{
              background: `conic-gradient(from 0deg, ${meta.from}, transparent 35%, ${meta.to}, transparent 75%, ${meta.from})`,
              maskImage: "linear-gradient(#000, #000) content-box, linear-gradient(#000, #000)",
              WebkitMaskImage:
                "linear-gradient(#000, #000) content-box, linear-gradient(#000, #000)",
              padding: 1,
              WebkitMaskComposite: "xor",
              maskComposite: "exclude",
            }}
          />
        )}
      </AnimatePresence>

      {/* Soft glow pulse */}
      <AnimatePresence>
        {selected && (
          <motion.span
            aria-hidden
            key="glow"
            initial={{ opacity: 0.7, scale: 0.6 }}
            animate={{ opacity: 0, scale: 1.3 }}
            transition={{ duration: 0.8, ease: "easeOut" }}
            className="pointer-events-none absolute -inset-2 -z-10 rounded-3xl blur-2xl"
            style={{
              background: `radial-gradient(closest-side, ${meta.from}90, transparent 70%)`,
            }}
          />
        )}
      </AnimatePresence>

      {/* Ripple stack */}
      <span className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-2xl">
        <AnimatePresence>
          {ripples.map((r) => (
            <motion.span
              key={r.id}
              initial={{ opacity: 0.45, scale: 0 }}
              animate={{ opacity: 0, scale: 5 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.65, ease: "easeOut" }}
              style={{
                left: r.x - 48,
                top: r.y - 48,
                background: `radial-gradient(circle, ${meta.from} 0%, transparent 70%)`,
              }}
              className="absolute h-24 w-24 rounded-full"
            />
          ))}
        </AnimatePresence>
      </span>

      {/* Emoji medallion */}
      <motion.span
        animate={
          selected ? { rotate: [0, -10, 8, 0], scale: [1, 1.18, 1.06] } : { rotate: 0, scale: 1 }
        }
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className={cn(
          "relative grid h-11 w-11 place-items-center rounded-xl text-2xl",
          "transition-shadow duration-300",
          selected ? "shadow-lg" : "bg-muted",
        )}
        style={
          selected
            ? {
                backgroundImage: `linear-gradient(135deg, ${meta.from}, ${meta.to})`,
                boxShadow: `0 8px 22px -8px ${meta.to}cc, inset 0 1px 0 #ffffff33`,
              }
            : undefined
        }
      >
        <span
          aria-hidden
          className={cn(
            "transition-all duration-300",
            selected ? "drop-shadow-[0_2px_4px_rgba(0,0,0,0.4)]" : "opacity-80 grayscale",
          )}
        >
          {meta.emoji}
        </span>

        {/* Spring check stamp */}
        <AnimatePresence>
          {selected && (
            <motion.span
              key="check"
              initial={{ scale: 0, rotate: -90, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 18 }}
              className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full ring-2 ring-background"
              style={{
                backgroundImage: `linear-gradient(135deg, ${meta.from}, ${meta.to})`,
                boxShadow: `0 4px 12px -2px ${meta.to}aa`,
              }}
            >
              <Check className="h-3 w-3 text-white" strokeWidth={3} />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.span>

      {/* Code + label */}
      <span className="flex flex-col items-center gap-0.5">
        <span
          className="font-display text-xl font-black leading-none tracking-wide"
          style={selected ? { textShadow: `0 0 18px ${meta.from}90` } : undefined}
        >
          {meta.code}
        </span>
        <span className="text-[11px] font-medium leading-snug text-mist">{t(meta.label)}</span>
      </span>

      <span className="sr-only" aria-live="polite">
        {selected ? `${t(meta.label)} selected.` : ""}
      </span>
    </motion.button>
  );
}

/**
 * Finale atmosphere — soft emerald + gold ambient gradients, breathing
 * radial pulses, and a handful of slow-floating particles. Pointer-events
 * disabled so it never interferes with selection. Kept lightweight: only
 * 10 particles, GPU transforms only.
 */
function FinaleAtmosphere() {
  const particles = Array.from({ length: 22 }, (_, i) => ({
    id: i,
    left: (i * 17 + 5) % 100,
    delay: (i * 0.43) % 6,
    duration: 11 + (i % 6) * 1.8,
    size: 1.2 + (i % 4) * 0.7,
    gold: i % 4 === 0,
    drift: (i % 2 === 0 ? 1 : -1) * (14 + (i % 4) * 10),
  }));
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* Base deep gradient floor */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, oklch(0.16 0.015 160) 0%, oklch(0.11 0.01 160) 55%, oklch(0.08 0.005 160) 100%)",
        }}
      />
      {/* Bright emerald top wash (behind progress bar / title) */}
      <motion.div
        className="absolute inset-x-0 top-0 h-[55vh]"
        animate={{ opacity: [0.7, 1, 0.7] }}
        transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
        style={{
          background:
            "radial-gradient(60% 70% at 50% 0%, oklch(0.55 0.16 160 / 0.55), transparent 70%)",
        }}
      />
      {/* Deep emerald wash — top-left accent */}
      <motion.div
        className="absolute inset-0"
        animate={{ opacity: [0.45, 0.75, 0.45] }}
        transition={{
          duration: 9,
          repeat: Infinity,
          ease: "easeInOut",
          delay: 0.6,
        }}
        style={{
          background:
            "radial-gradient(55% 50% at 15% 10%, oklch(0.5 0.15 160 / 0.4), transparent 70%)",
        }}
      />
      {/* Gold halo bottom-right */}
      <motion.div
        className="absolute inset-0"
        animate={{ opacity: [0.35, 0.6, 0.35], scale: [1, 1.05, 1] }}
        transition={{
          duration: 11,
          repeat: Infinity,
          ease: "easeInOut",
          delay: 1.5,
        }}
        style={{
          background:
            "radial-gradient(60% 50% at 85% 92%, oklch(0.72 0.12 80 / 0.28), transparent 72%)",
        }}
      />
      {/* Soft spotlight beam from above */}
      <motion.div
        className="absolute inset-x-0 top-0 h-[70vh]"
        animate={{ opacity: [0.16, 0.28, 0.16] }}
        transition={{
          duration: 10,
          repeat: Infinity,
          ease: "easeInOut",
          delay: 0.4,
        }}
        style={{
          background: "linear-gradient(180deg, oklch(0.95 0.04 90 / 0.18), transparent 70%)",
          maskImage: "radial-gradient(55% 80% at 50% 0%, #000 30%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(55% 80% at 50% 0%, #000 30%, transparent 75%)",
        }}
      />
      {/* Vignette to anchor center */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(80% 70% at 50% 50%, transparent 50%, oklch(0.06 0 0 / 0.7) 100%)",
        }}
      />
      {/* Slow rotating conic shimmer */}
      <motion.div
        className="absolute inset-[-40%] opacity-[0.05]"
        animate={{ rotate: 360 }}
        transition={{ duration: 120, repeat: Infinity, ease: "linear" }}
        style={{
          background:
            "conic-gradient(from 0deg, transparent, oklch(0.78 0.13 80 / 0.45), transparent 28%, oklch(0.55 0.14 160 / 0.5), transparent 62%)",
        }}
      />
      {/* Fine grain noise via SVG for premium texture */}
      <div
        className="absolute inset-0 opacity-[0.04] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='0.7'/></svg>\")",
        }}
      />
      {/* Floating particles */}
      {particles.map((p) => (
        <motion.span
          key={p.id}
          className="absolute rounded-full"
          style={{
            left: `${p.left}%`,
            bottom: -10,
            width: p.size,
            height: p.size,
            background: p.gold ? "oklch(0.85 0.14 80 / 0.85)" : "oklch(0.78 0.16 160 / 0.8)",
            boxShadow: p.gold
              ? "0 0 10px oklch(0.85 0.14 80 / 0.55)"
              : "0 0 10px oklch(0.78 0.16 160 / 0.5)",
          }}
          animate={{
            y: [0, -360, -420],
            opacity: [0, 0.85, 0],
            x: [0, p.drift, 0],
          }}
          transition={{
            duration: p.duration,
            repeat: Infinity,
            delay: p.delay,
            ease: "easeOut",
          }}
        />
      ))}
    </div>
  );
}

/**
 * Premium jersey size card — apparel hang-tag personality. Rectangular
 * "tag" shape, woven fabric texture, gold-stitched border on select,
 * calm lift motion (no shine sweep, no aggressive scale bounce).
 * Distinct from PositionCard by rhythm, layout, and tone.
 */
function SizeCard({
  size,
  selected,
  onSelect,
  index,
}: {
  size: string;
  selected: boolean;
  onSelect: () => void;
  index: number;
}) {
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([]);

  const triggerRipple = (x: number, y: number) => {
    const id = Date.now() + Math.random();
    setRipples((r) => [...r, { id, x, y }]);
    setTimeout(() => setRipples((r) => r.filter((p) => p.id !== id)), 750);
  };

  const fire = (x: number, y: number) => {
    if (selected) {
      haptic(8);
    } else {
      haptic([8, 24, 10]);
      triggerRipple(x, y);
    }
    onSelect();
  };

  const handleTap = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    fire(e.clientX - rect.left, e.clientY - rect.top);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
      fire(rect.width / 2, rect.height / 2);
    }
  };

  // Subtle woven-fabric texture via crossed linear gradients.
  const fabricTexture =
    "repeating-linear-gradient(45deg, oklch(1 0 0 / 0.025) 0 1px, transparent 1px 4px), " +
    "repeating-linear-gradient(-45deg, oklch(1 0 0 / 0.02) 0 1px, transparent 1px 4px)";

  return (
    <motion.button
      type="button"
      onClick={handleTap}
      onKeyDown={handleKeyDown}
      role="radio"
      aria-checked={selected}
      aria-label={`Jersey size ${size}`}
      tabIndex={0}
      initial={{ opacity: 0, y: 12 }}
      animate={{
        opacity: 1,
        y: selected ? -2 : 0,
      }}
      transition={{
        delay: Math.min(index * 0.05, 0.22),
        duration: 0.45,
        ease: [0.22, 1, 0.36, 1],
      }}
      whileTap={{ scale: 0.97 }}
      whileHover={{ y: -2 }}
      className={cn(
        "group relative isolate flex aspect-[5/3] w-full items-center overflow-hidden rounded-2xl border px-4 py-3 text-left",
        "transition-[border-color,box-shadow,background-color] duration-500 ease-out",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        selected
          ? "border-gold/70 bg-obsidian text-pearl"
          : "border-border bg-card/80 text-pearl hover:border-gold/30",
      )}
      style={
        selected
          ? {
              backgroundImage: `${fabricTexture}, linear-gradient(140deg, oklch(0.22 0.04 160 / 0.85) 0%, oklch(0.18 0.02 80 / 0.6) 60%, oklch(0.20 0.05 80 / 0.85) 100%)`,
              boxShadow:
                "0 0 0 1px oklch(0.78 0.13 80 / 0.55), 0 18px 50px -22px oklch(0.55 0.14 160 / 0.55), inset 0 1px 0 oklch(1 0 0 / 0.08), inset 0 0 0 1px oklch(0.78 0.13 80 / 0.18)",
            }
          : { backgroundImage: fabricTexture }
      }
    >
      {/* Soft luxury lighting — top-left gleam */}
      <span
        aria-hidden
        className="pointer-events-none absolute -left-6 -top-8 h-24 w-24 rounded-full opacity-60 blur-2xl transition-opacity duration-500"
        style={{
          background: "radial-gradient(closest-side, oklch(1 0 0 / 0.12), transparent 70%)",
          opacity: selected ? 0.9 : 0.4,
        }}
      />

      {/* Breathing emerald glow when selected (calm, slow) */}
      <AnimatePresence>
        {selected && (
          <motion.span
            aria-hidden
            key="breathe"
            initial={{ opacity: 0 }}
            animate={{ opacity: [0.35, 0.6, 0.35] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
            className="pointer-events-none absolute -inset-4 -z-10 rounded-3xl blur-2xl"
            style={{
              background:
                "radial-gradient(closest-side, oklch(0.68 0.16 158 / 0.55), transparent 70%)",
            }}
          />
        )}
      </AnimatePresence>

      {/* Ripple stack — soft, single muted gold ring */}
      <span className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-2xl">
        <AnimatePresence>
          {ripples.map((r) => (
            <motion.span
              key={r.id}
              initial={{ opacity: 0.35, scale: 0 }}
              animate={{ opacity: 0, scale: 4 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.7, ease: "easeOut" }}
              style={{
                left: r.x - 36,
                top: r.y - 36,
                background:
                  "radial-gradient(circle, oklch(0.85 0.12 82 / 0.55) 0%, transparent 70%)",
              }}
              className="absolute h-[72px] w-[72px] rounded-full"
            />
          ))}
        </AnimatePresence>
      </span>

      {/* Tag content — left meta, right size letter */}
      <div className="flex flex-1 items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span
            className={cn(
              "font-display text-[9px] font-semibold uppercase tracking-[0.28em] transition-colors duration-300",
              selected ? "text-gold" : "text-mist",
            )}
          >
            ILWIR
          </span>
          <span
            className={cn(
              "text-[10px] font-medium uppercase tracking-[0.18em] transition-colors duration-300",
              selected ? "text-pearl/80" : "text-mist",
            )}
          >
            Jersey
          </span>
          {/* Tiny size dots — apparel detail. Highlights up to size index. */}
          <span className="mt-0.5 flex items-center gap-1">
            {Array.from({ length: 6 }).map((_, dotIdx) => (
              <span
                key={dotIdx}
                className="h-[3px] w-[3px] rounded-full transition-colors duration-300"
                style={{
                  background:
                    dotIdx <= index
                      ? selected
                        ? "oklch(0.85 0.14 80 / 0.95)"
                        : "oklch(0.72 0.005 90 / 0.55)"
                      : "oklch(1 0 0 / 0.08)",
                }}
              />
            ))}
          </span>
        </div>

        <motion.span
          animate={selected ? { scale: [1, 1.08, 1.02] } : { scale: 1 }}
          transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
          className={cn(
            "font-display text-3xl font-black leading-none tracking-tight transition-colors duration-300",
            selected ? "text-gradient-gold" : "text-pearl",
          )}
          style={selected ? { textShadow: "0 1px 0 oklch(1 0 0 / 0.12)" } : undefined}
        >
          {size}
        </motion.span>
      </div>

      {/* Hanger / tag stitch dot top-right */}
      <span
        aria-hidden
        className={cn(
          "absolute right-3 top-3 h-1.5 w-1.5 rounded-full transition-all duration-300",
          selected ? "bg-gold shadow-[0_0_8px_oklch(0.85_0.14_80_/_0.7)]" : "bg-mist/30",
        )}
      />

      {/* Stitched gold underline accent on selection */}
      <AnimatePresence>
        {selected && (
          <motion.span
            aria-hidden
            key="stitch"
            initial={{ scaleX: 0, opacity: 0 }}
            animate={{ scaleX: 1, opacity: 1 }}
            exit={{ scaleX: 0, opacity: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute bottom-2.5 left-4 right-4 h-px origin-left"
            style={{
              background:
                "repeating-linear-gradient(90deg, oklch(0.85 0.14 80 / 0.85) 0 4px, transparent 4px 8px)",
            }}
          />
        )}
      </AnimatePresence>

      <span className="sr-only" aria-live="polite">
        {selected ? `Size ${size} selected.` : ""}
      </span>
    </motion.button>
  );
}

/**
 * Final CTA — premium gold glow, breathing pulse when ready, intelligent
 * loading state with progress shimmer, and a celebratory tap response.
 */
function FinaleCTA({
  busy,
  ready,
  onClick,
}: {
  busy: boolean;
  ready: boolean;
  onClick: () => void;
}) {
  return (
    <motion.button
      type="button"
      onClick={onClick}
      disabled={busy}
      aria-busy={busy}
      aria-label="Bismillah, enter ILWIR"
      whileTap={{ scale: 0.97 }}
      animate={
        ready && !busy
          ? {
              boxShadow: [
                "0 10px 30px -12px rgba(251,191,36,0.55), 0 0 0 0 rgba(251,191,36,0.0)",
                "0 14px 38px -12px rgba(251,191,36,0.85), 0 0 0 6px rgba(251,191,36,0.18)",
                "0 10px 30px -12px rgba(251,191,36,0.55), 0 0 0 0 rgba(251,191,36,0.0)",
              ],
            }
          : { boxShadow: "0 10px 28px -14px rgba(251,191,36,0.45)" }
      }
      transition={{
        duration: 2.4,
        repeat: ready && !busy ? Infinity : 0,
        ease: "easeInOut",
      }}
      className={cn(
        "relative isolate flex flex-1 items-center justify-center gap-2 overflow-hidden rounded-full px-6 py-4 font-display text-sm font-bold uppercase tracking-[0.22em] text-onyx",
        "bg-gradient-gold transition-opacity",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        "disabled:cursor-wait",
      )}
      style={{ opacity: busy ? 0.95 : ready ? 1 : 0.85 }}
    >
      {/* Inner shine sweep loop when ready */}
      {ready && !busy && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12"
          style={{
            background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent)",
          }}
          animate={{ x: ["0%", "420%"] }}
          transition={{
            duration: 2.6,
            repeat: Infinity,
            ease: "easeInOut",
            repeatDelay: 0.6,
          }}
        />
      )}

      {/* Loading progress bar overlay */}
      {busy && (
        <motion.span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] origin-left"
          style={{
            background: "linear-gradient(90deg, #1a1a1a40, #1a1a1a, #1a1a1a40)",
          }}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: [0, 0.7, 0.95] }}
          transition={{ duration: 1.6, ease: "easeOut" }}
        />
      )}

      <AnimatePresence mode="wait" initial={false}>
        {busy ? (
          <motion.span
            key="loading"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="flex items-center gap-2"
          >
            <Loader2 className="h-4 w-4 animate-spin" />
            Entering…
          </motion.span>
        ) : (
          <motion.span
            key="ready"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="flex items-center gap-2"
          >
            Bismillah · enter ILWIR
            <ArrowRight className="h-4 w-4" />
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

/* ============================================================
 * Step 3 — Sport-aware positions block.
 * Renders a card per selected sport with that sport's positions
 * + an AI-derived archetype label once a position is chosen.
 * ============================================================ */
function Step3PositionsBlock({
  pickedSports,
  pickedSkill,
  pickedPosition,
  pickedPositionSport,
  onSelect,
}: {
  pickedSports: string[];
  pickedSkill: string;
  pickedPosition: string;
  pickedPositionSport: string;
  onSelect: (sport: string, code: string) => void;
}) {
  const { t } = useI18n();
  const sports = pickedSports.length > 0 ? pickedSports : ["Football"];
  const archetype =
    pickedPosition && pickedPositionSport
      ? deriveArchetype(pickedPositionSport, pickedSkill, pickedPosition)
      : null;

  return (
    <Step title="Play style + positions" sub="Where do you play best in each sport?">
      <AnimatePresence>
        {archetype && (
          <motion.div
            key={archetype}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mb-4 inline-flex items-center gap-2 rounded-full border border-gold/40 bg-gold/5 px-3 py-1.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] text-gradient-gold"
          >
            <DiamondIcon className="h-3 w-3" still />
            {t(archetype)}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Smart sport chips — reflect Step 2 sport selections; tapping a chip
          scrolls to that sport's position block so multi-sport users move fast. */}
      {pickedSports.length > 0 && (
        <div className="-mx-1 mb-4 flex flex-wrap gap-1.5 px-1">
          {pickedSports.map((s) => {
            const meta = sportsList.find((x) => x.name === s);
            const active = pickedPositionSport === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => {
                  const el = document.getElementById(`pos-block-${s}`);
                  el?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] transition",
                  active
                    ? "border-transparent text-pearl"
                    : "border-border bg-card/60 text-mist hover:border-emerald-core/40",
                )}
                style={
                  active && meta
                    ? {
                        backgroundImage: `linear-gradient(135deg, ${meta.from}33, ${meta.to}55)`,
                        boxShadow: `0 0 0 1px ${meta.from}66, 0 6px 16px -8px ${meta.to}99`,
                      }
                    : undefined
                }
              >
                {meta?.emoji ?? "✦"} {s}
              </button>
            );
          })}
        </div>
      )}

      <div className="space-y-5">
        {sports.map((sport) => {
          const positions = sportPositions[sport] ?? sportPositions.Football;
          return (
            <div key={sport} id={`pos-block-${sport}`}>
              <div className="mb-2 flex items-center gap-2">
                <span className="font-display text-xs font-bold uppercase tracking-[0.22em] text-emerald-glow">
                  {sport}
                </span>
                <span className="h-px flex-1 bg-gradient-to-r from-emerald-core/40 to-transparent" />
              </div>
              <div
                role="radiogroup"
                aria-label={`Select your preferred ${sport} position`}
                className="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
              >
                {positions.map((p, i) => (
                  <PositionCard
                    key={p.code}
                    meta={p}
                    selected={pickedPosition === p.code && pickedPositionSport === sport}
                    onSelect={() => onSelect(sport, p.code)}
                    index={i}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Step>
  );
}

/* ============================================================
 * Avatar upload card with luxury ring + AI-style letter fallback.
 * ============================================================ */
function AvatarUploadCard({
  preview,
  busy,
  fallbackLetter,
  sportTint,
  onPick,
  onClear,
}: {
  preview: string | null;
  busy: boolean;
  fallbackLetter: string;
  sportTint: string | null;
  onPick: (file: File) => void;
  onClear: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const tint = sportsList.find((s) => s.name === sportTint);
  const ringFrom = tint?.from ?? "#10b981";
  const ringTo = tint?.to ?? "#fbbf24";

  return (
    <div className="relative flex flex-col items-center gap-3 rounded-2xl border border-border bg-card/60 p-5">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
          e.currentTarget.value = "";
        }}
      />
      <div className="relative">
        {/* breathing ring */}
        <motion.span
          aria-hidden
          className="absolute -inset-1.5 rounded-full"
          style={{
            background: `conic-gradient(from 0deg, ${ringFrom}, ${ringTo}, ${ringFrom})`,
          }}
          animate={{ rotate: 360 }}
          transition={{ duration: 12, repeat: Infinity, ease: "linear" }}
        />
        <motion.span
          aria-hidden
          className="absolute -inset-3 rounded-full blur-xl opacity-60"
          style={{
            background: `radial-gradient(closest-side, ${ringFrom}66, transparent 70%)`,
          }}
          animate={{ opacity: [0.4, 0.7, 0.4] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="relative grid h-24 w-24 place-items-center overflow-hidden rounded-full bg-obsidian text-pearl"
          aria-label="Upload profile photo"
        >
          {preview ? (
            <img src={preview} alt="" className="h-full w-full object-cover" />
          ) : (
            <span
              className="grid h-full w-full place-items-center font-display text-4xl font-black text-pearl"
              style={{
                backgroundImage: `linear-gradient(135deg, ${ringFrom}, ${ringTo})`,
                textShadow: "0 2px 8px rgba(0,0,0,0.4)",
              }}
            >
              {fallbackLetter}
            </span>
          )}
          {busy && (
            <span className="absolute inset-0 grid place-items-center bg-black/40">
              <Loader2 className="h-5 w-5 animate-spin text-pearl" />
            </span>
          )}
        </button>
        {preview && (
          <button
            type="button"
            onClick={onClear}
            className="absolute -right-1 -top-1 grid h-6 w-6 place-items-center rounded-full border border-border bg-card text-mist hover:text-pearl"
            aria-label="Remove photo"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-core/30 bg-emerald-core/5 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-glow"
      >
        <Camera className="h-3 w-3" />
        {preview ? "Change photo" : "Add photo"}
      </button>
      <p className="text-center text-[11px] text-mist">
        {preview
          ? "Looking sharp. Tap to swap."
          : "Optional. We'll glow up a letter avatar if you skip."}
      </p>
    </div>
  );
}
