/**
 * Global session-card label & icon overrides.
 *
 * Stores per-app overrides in localStorage so admins can rename CTAs,
 * section labels, and swap icons across every PremiumSessionCard without
 * deploying code. Read via `useCardLabels()` / `useCardIcon(key)`.
 *
 * Persistence is client-only (per-device). Cross-tab sync uses the
 * native `storage` event; same-tab updates dispatch a custom event.
 */
import * as React from "react";
import {
  Calendar,
  Clock,
  MapPin,
  Users,
  Crown,
  Wand2,
  Sparkles,
  Star,
  Flame,
  Zap,
  Trophy,
  Heart,
  Shield,
  Rocket,
  CheckCircle2,
  ArrowRight,
  ChevronRight,
  Plus,
  Tag,
  type LucideIcon,
} from "lucide-react";

const STORAGE_KEY = "ilwir.cardLabels.v1";
const EVENT = "ilwir:cardLabels:updated";

export const ICON_REGISTRY = {
  Calendar,
  Clock,
  MapPin,
  Users,
  Crown,
  Wand2,
  Sparkles,
  Star,
  Flame,
  Zap,
  Trophy,
  Heart,
  Shield,
  Rocket,
  CheckCircle2,
  ArrowRight,
  ChevronRight,
  Plus,
  Tag,
} as const satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICON_REGISTRY;

export type CardLabels = {
  ctaJoin: string;
  ctaWaitlist: string;
  ctaRequest: string;
  aiPick: string;
  hostedBy: string;
  playersSuffix: string;
  slotLeftSingular: string;
  slotLeftPlural: string;
  fullLabel: string;
};

export type CardIcons = {
  date: IconName;
  time: IconName;
  location: IconName;
  players: IconName;
  host: IconName;
  aiPick: IconName;
  cta: IconName;
};

export type CardSettings = { labels: CardLabels; icons: CardIcons };

export const DEFAULT_LABELS: CardLabels = {
  ctaJoin: "+ Join Session",
  ctaWaitlist: "Join Waitlist",
  ctaRequest: "Request to Join",
  aiPick: "AI Pick",
  hostedBy: "Hosted by",
  playersSuffix: "Players",
  slotLeftSingular: "Slot Left",
  slotLeftPlural: "Slots Left",
  fullLabel: "Full — join waitlist",
};

export const DEFAULT_ICONS: CardIcons = {
  date: "Calendar",
  time: "Clock",
  location: "MapPin",
  players: "Users",
  host: "Crown",
  aiPick: "Wand2",
  cta: "ArrowRight",
};

export const DEFAULT_SETTINGS: CardSettings = {
  labels: DEFAULT_LABELS,
  icons: DEFAULT_ICONS,
};

function readStorage(): CardSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<CardSettings>;
    return {
      labels: { ...DEFAULT_LABELS, ...(parsed.labels ?? {}) },
      icons: { ...DEFAULT_ICONS, ...(parsed.icons ?? {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let cache: CardSettings | null = null;
const subscribers = new Set<() => void>();

function getSnapshot(): CardSettings {
  if (cache) return cache;
  cache = readStorage();
  return cache;
}

function getServerSnapshot(): CardSettings {
  return DEFAULT_SETTINGS;
}

function subscribe(cb: () => void): () => void {
  subscribers.add(cb);
  if (typeof window !== "undefined" && subscribers.size === 1) {
    window.addEventListener("storage", onStorage);
    window.addEventListener(EVENT, onStorage as EventListener);
  }
  return () => {
    subscribers.delete(cb);
    if (typeof window !== "undefined" && subscribers.size === 0) {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(EVENT, onStorage as EventListener);
    }
  };
}

function onStorage(e?: Event) {
  if (e instanceof StorageEvent && e.key && e.key !== STORAGE_KEY) return;
  cache = readStorage();
  subscribers.forEach((cb) => cb());
}

export function useCardSettings(): CardSettings {
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function useCardLabels(): CardLabels {
  return useCardSettings().labels;
}

export function useCardIcon(key: keyof CardIcons): LucideIcon {
  const icons = useCardSettings().icons;
  return ICON_REGISTRY[icons[key]] ?? ICON_REGISTRY[DEFAULT_ICONS[key]];
}

export function saveCardSettings(next: CardSettings): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  cache = next;
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function resetCardSettings(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
  cache = DEFAULT_SETTINGS;
  window.dispatchEvent(new CustomEvent(EVENT));
}

export const ICON_NAMES = Object.keys(ICON_REGISTRY) as IconName[];
