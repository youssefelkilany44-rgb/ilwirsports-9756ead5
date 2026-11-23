import { Link } from "@tanstack/react-router";
import {
  CalendarDays,
  ChevronRight,
  CircleDot,
  Clock3,
  Home,
  MessageCircle,
  PackageSearch,
  Shield,
  ShoppingBag,
  Trophy,
  Users,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { FeatureFlag, FeatureKey } from "@/lib/feature-flags";

type SafeRoute = "/" | "/sessions" | "/profile" | "/compete" | "/chats" | "/rewards";

type FeatureUnavailableConfig = {
  Icon: LucideIcon;
  eyebrow: string;
  capabilities: readonly [string, string, string];
  fallbackLabel: string;
  fallbackTo: SafeRoute;
};

const CONFIG: Record<FeatureKey, FeatureUnavailableConfig> = {
  home: {
    Icon: Home,
    eyebrow: "Home feed",
    capabilities: ["Personal discovery", "Nearby session signals", "Player progress highlights"],
    fallbackLabel: "Browse sessions",
    fallbackTo: "/sessions",
  },
  sessions: {
    Icon: CalendarDays,
    eyebrow: "Sessions",
    capabilities: ["Discover nearby games", "Clear join confirmation", "Match-day check-in"],
    fallbackLabel: "Return home",
    fallbackTo: "/",
  },
  chats: {
    Icon: MessageCircle,
    eyebrow: "Chats",
    capabilities: ["Direct player messages", "Session conversations", "Club rooms"],
    fallbackLabel: "Browse sessions",
    fallbackTo: "/sessions",
  },
  clubs: {
    Icon: Shield,
    eyebrow: "Clubs",
    capabilities: ["Discover real clubs", "Join a club community", "Open club sessions and rooms"],
    fallbackLabel: "Find sessions",
    fallbackTo: "/sessions",
  },
  store: {
    Icon: ShoppingBag,
    eyebrow: "Store",
    capabilities: [
      "Browse active products",
      "Save wishlist signals",
      "Use the secure checkout flow",
    ],
    fallbackLabel: "View rewards",
    fallbackTo: "/rewards",
  },
  tournaments: {
    Icon: Trophy,
    eyebrow: "Tournaments",
    capabilities: [
      "Browse real competitions",
      "Register eligible teams",
      "Follow brackets and results",
    ],
    fallbackLabel: "Open Compete",
    fallbackTo: "/compete",
  },
  memberships: {
    Icon: Users,
    eyebrow: "Memberships",
    capabilities: ["Compare real tiers", "Review active entitlements", "Manage billing safely"],
    fallbackLabel: "View profile",
    fallbackTo: "/profile",
  },
  home_store_drops: {
    Icon: PackageSearch,
    eyebrow: "Store drops",
    capabilities: ["See published drops", "Open product details", "Save products for later"],
    fallbackLabel: "Return home",
    fallbackTo: "/",
  },
  ai_calls: {
    Icon: MessageCircle,
    eyebrow: "Player confirmation calls",
    capabilities: ["Consent before contact", "Clear call purpose", "Quiet-hours protection"],
    fallbackLabel: "Open chats",
    fallbackTo: "/chats",
  },
  // Store marketing policy switch, not a standalone customer module.
  store_early_access_promo: {
    Icon: ShoppingBag,
    eyebrow: "Store early access",
    capabilities: [
      "Published drop information",
      "Verified member eligibility",
      "Transparent release dates",
    ],
    fallbackLabel: "Browse Store alternatives",
    fallbackTo: "/profile",
  },
  // Policy switch for host creation, not a dedicated member page.
  split_halves_hosting: {
    Icon: CalendarDays,
    eyebrow: "Pay as You Play",
    capabilities: ["Choose playing halves", "See the exact package price", "Keep existing match bookings"],
    fallbackLabel: "Browse sessions",
    fallbackTo: "/sessions",
  },
  // Policy switch, not a page: the create page renders its own "Leagues are created by ILWIR" state.
  // The entry exists so every FeatureKey has copy and the Record stays exhaustive.
  clubs_may_create_leagues: {
    Icon: Trophy,
    eyebrow: "Club leagues",
    capabilities: ["Staff-run leagues", "Club leagues after approval", "Clear review status"],
    fallbackLabel: "Open Compete",
    fallbackTo: "/compete",
  },
};

export function FeatureUnavailableExperience({ flag }: { flag: FeatureFlag }) {
  const config = CONFIG[flag.key];
  const StatusIcon = flag.status === "maintenance" ? Wrench : Clock3;
  const title =
    flag.title?.trim() ||
    `${config.eyebrow} ${flag.status === "maintenance" ? "is being refined" : "is coming soon"}`;
  const message =
    flag.message?.trim() ||
    (flag.status === "maintenance"
      ? "This module is temporarily unavailable while we make it stable. Your existing data is preserved."
      : "This module is not open yet. We will only switch it on when the complete journey is ready.");

  return (
    <main className="relative isolate min-h-[calc(100dvh-var(--bottom-nav-h)-2rem)] overflow-hidden px-5 pb-24 pt-10">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(70% 45% at 50% 0%, color-mix(in oklab, var(--emerald-deep) 42%, transparent), transparent 72%), linear-gradient(180deg, color-mix(in oklab, var(--background) 92%, black), var(--background))",
        }}
      />

      <div className="relative mx-auto max-w-md">
        <div className="motion-safe:animate-fade-in">
          <div className="flex items-center justify-between gap-3">
            <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl border border-emerald-glow/25 bg-emerald-core/10 text-emerald-glow shadow-emerald-soft">
              <config.Icon className="h-6 w-6" aria-hidden />
            </div>
            <span className="inline-flex min-h-9 items-center gap-2 rounded-full border border-gold/30 bg-gold/8 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-gold-soft">
              <StatusIcon className="h-3.5 w-3.5" aria-hidden />
              {flag.status === "maintenance" ? "Maintenance" : "Coming soon"}
            </span>
          </div>

          <p className="mt-7 text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
            {config.eyebrow}
          </p>
          <h1 className="mt-2 max-w-sm font-display text-3xl font-black leading-tight text-pearl">
            {title}
          </h1>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-mist">{message}</p>
        </div>

        <section
          className="mt-8 border-y border-border/60 py-5"
          aria-labelledby="module-capabilities"
        >
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-gold" aria-hidden />
            <h2 id="module-capabilities" className="font-display text-sm font-bold text-pearl">
              What belongs here
            </h2>
          </div>
          <ul className="mt-4 grid gap-3">
            {config.capabilities.map((capability) => (
              <li key={capability} className="flex min-w-0 items-center gap-3 text-sm text-mist">
                <CircleDot className="h-4 w-4 shrink-0 text-emerald-glow" aria-hidden />
                <span className="min-w-0 break-words">{capability}</span>
              </li>
            ))}
          </ul>
        </section>

        <p className="mt-5 text-xs leading-relaxed text-mist/75">
          This is an app-wide availability setting. It is not unlocked by XP or membership level.
        </p>

        <Link
          to={config.fallbackTo}
          className="mt-7 flex min-h-12 w-full items-center justify-between rounded-xl border border-emerald-glow/30 bg-emerald-core/12 px-4 text-sm font-bold text-pearl transition-colors hover:bg-emerald-core/18 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
        >
          <span>{config.fallbackLabel}</span>
          <ChevronRight className="h-4 w-4 text-emerald-glow" aria-hidden />
        </Link>

        <p className="mt-5 text-center text-[10px] font-semibold uppercase tracking-[0.22em] text-mist">
          No Ego. Just ILWIR SPORTS.
        </p>
      </div>
    </main>
  );
}
