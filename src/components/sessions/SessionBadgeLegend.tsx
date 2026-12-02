/**
 * SessionBadgeLegend
 *
 * Inline, collapsible legend on the Sessions screen that explains every
 * badge/chip a user can see on a session card or detail view without relying
 * on hover tooltips (which don't exist on mobile).
 */
import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronDown, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

type LegendItem = {
  id: string;
  labelFallback: string;
  meaningFallback: string;
  swatch: string;
};

type LegendGroup = {
  id: string;
  title: string;
  items: LegendItem[];
};

const GROUPS: LegendGroup[] = [
  {
    id: "demand",
    title: "Demand & Availability",
    items: [
      {
        id: "hot",
        labelFallback: "Hot",
        meaningFallback: "Filling fast — strong momentum and high demand.",
        swatch: "bg-[color-mix(in_oklab,oklch(0.70_0.20_25)_22%,transparent)] text-[oklch(0.88_0.15_25)]",
      },
      {
        id: "buzzing",
        labelFallback: "Buzzing",
        meaningFallback: "Active turnout with steady sign-ups.",
        swatch: "bg-[color-mix(in_oklab,var(--gold)_18%,transparent)] text-[var(--gold)]",
      },
      {
        id: "warm",
        labelFallback: "Warm",
        meaningFallback: "Building up nicely — plenty of room to join.",
        swatch: "bg-[var(--card-soft)] text-[var(--card-glow)]",
      },
      {
        id: "chill",
        labelFallback: "Chill",
        meaningFallback: "Freshly opened or relaxed pace.",
        swatch: "bg-[var(--surface-glass)] text-mist",
      },
      {
        id: "live",
        labelFallback: "Live",
        meaningFallback: "Match is underway right now.",
        swatch: "bg-emerald-500/20 text-emerald-300",
      },
      {
        id: "slotsLeft",
        labelFallback: "Slots Left",
        meaningFallback: "Remaining open spots before waitlist kicks in.",
        swatch: "bg-[var(--card-soft)] text-[var(--card-glow)]",
      },
      {
        id: "full",
        labelFallback: "Full",
        meaningFallback: "Roster is full — join the waitlist for auto-fill.",
        swatch: "bg-rose-500/15 text-rose-300",
      },
    ],
  },
  {
    id: "format",
    title: "Format & Level",
    items: [
      {
        id: "casual",
        labelFallback: "Casual",
        meaningFallback: "Friendly run focused on fitness and good vibes.",
        swatch: "bg-[var(--surface-glass)] text-pearl",
      },
      {
        id: "kingStay",
        labelFallback: "King Stay",
        meaningFallback: "Winner stays on court/pitch; challengers rotate in.",
        swatch: "bg-[var(--surface-glass)] text-pearl",
      },
      {
        id: "league",
        labelFallback: "League",
        meaningFallback: "Structured competitive fixture with recorded standings.",
        swatch: "bg-[var(--surface-glass)] text-pearl",
      },
      {
        id: "miniPlayoff",
        labelFallback: "Mini Playoff",
        meaningFallback: "Short tournament bracket with finals inside one session.",
        swatch: "bg-amber-400/15 text-amber-200",
      },
      {
        id: "allLevels",
        labelFallback: "All Levels",
        meaningFallback: "Open to beginners and experienced players alike.",
        swatch: "bg-[var(--surface-glass)] text-emerald-glow",
      },
      {
        id: "recurring",
        labelFallback: "Recurring",
        meaningFallback: "Repeats weekly or monthly on a fixed schedule.",
        swatch: "bg-sky-500/15 text-sky-300",
      },
    ],
  },
  {
    id: "access",
    title: "Access & Players",
    items: [
      {
        id: "open",
        labelFallback: "Open",
        meaningFallback: "Public session anyone in ILWIR can join.",
        swatch: "bg-emerald-500/15 text-emerald-300",
      },
      {
        id: "private",
        labelFallback: "Private",
        meaningFallback: "Invite-link or host-approval only.",
        swatch: "bg-[var(--surface-glass)] text-[oklch(0.82_0.16_18)]",
      },
      {
        id: "club",
        labelFallback: "Club",
        meaningFallback: "Hosted for verified members of a specific ILWIR club.",
        swatch: "bg-[var(--surface-glass)] text-[oklch(0.80_0.13_295)]",
      },
      {
        id: "squadLocked",
        labelFallback: "Locked",
        meaningFallback: "Host closed new joins to finalize teams.",
        swatch: "bg-rose-500/15 text-rose-300",
      },
      {
        id: "gender",
        labelFallback: "Men / Women / Mixed",
        meaningFallback: "Shows the designated player group for this run.",
        swatch: "bg-[var(--surface-glass)] text-pearl",
      },
      {
        id: "verifiedPlayers",
        labelFallback: "Verified",
        meaningFallback: "Host or roster carries verified attendance history.",
        swatch: "bg-emerald-500/15 text-emerald-200",
      },
    ],
  },
  {
    id: "venue",
    title: "Venue, Faith & Perks",
    items: [
      {
        id: "indoorOutdoor",
        labelFallback: "Indoor / Outdoor",
        meaningFallback: "Covered court vs open-air pitch (weather aware).",
        swatch: "bg-[var(--surface-glass)] text-pearl",
      },
      {
        id: "prayerBreak",
        labelFallback: "Prayer Break",
        meaningFallback: "Scheduled pause for Jama'ah prayer with nearby surau/mosque.",
        swatch: "bg-[var(--surface-glass)] text-emerald-glow",
      },
      {
        id: "barakahMode",
        labelFallback: "Barakah Mode",
        meaningFallback: "Faith-conscious etiquette, modest kit & zero trackers.",
        swatch: "bg-emerald-500/15 text-emerald-300",
      },
      {
        id: "mediaPerks",
        labelFallback: "Photo / Video / MVP",
        meaningFallback: "Match media coverage or post-game MVP voting enabled.",
        swatch: "bg-gold/15 text-gold",
      },
    ],
  },
  {
    id: "pricing",
    title: "Pricing & Payment",
    items: [
      {
        id: "free",
        labelFallback: "Free",
        meaningFallback: "Zero court fee — just confirm your spot.",
        swatch: "bg-emerald-500/15 text-emerald-300",
      },
      {
        id: "onlinePayment",
        labelFallback: "Online / Pay at Venue",
        meaningFallback: "Shows whether you pay in-app (HitPay/DuitNow) or on-site.",
        swatch: "bg-[var(--surface-glass)] text-pearl",
      },
      {
        id: "payAsYouPlay",
        labelFallback: "Pay as you play",
        meaningFallback: "Split-halves option: book 1st Half, 2nd Half, or Full match.",
        swatch: "border border-gold/30 bg-gold/10 text-gold",
      },
    ],
  },
];

export function SessionBadgeLegend({
  className,
  defaultOpen = false,
}: {
  className?: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const { t } = useI18n();

  const resolveLabel = (it: LegendItem) => {
    const key = `sessions.legend.${it.id}.label`;
    const val = t(key);
    return val && val !== key ? val : it.labelFallback;
  };
  const resolveMeaning = (it: LegendItem) => {
    const key = `sessions.legend.${it.id}.meaning`;
    const val = t(key);
    return val && val !== key ? val : it.meaningFallback;
  };

  return (
    <section
      aria-label={t("sessions.legend.aria")}
      className={cn(
        "rounded-2xl bg-[var(--surface-glass)] backdrop-blur-xl hairline-soft",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-[44px] w-full items-center gap-2 px-4 py-3 text-left"
      >
        <Info className="h-4 w-4 shrink-0 text-emerald-glow" aria-hidden="true" />
        <span className="flex-1 text-[12px] font-semibold uppercase tracking-[0.16em] text-pearl">
          {t("sessions.legend.title")}
        </span>
        <ChevronDown
          className={cn("h-4 w-4 shrink-0 text-mist transition-transform", open && "rotate-180")}
          aria-hidden="true"
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="legend-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-4 px-4 pb-4">
              {GROUPS.map((group) => (
                <div key={group.id} className="min-w-0">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-gold/85">
                    {group.title}
                  </p>
                  <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {group.items.map((it) => (
                      <li key={it.id} className="flex min-w-0 items-start gap-2.5">
                        <span
                          className={cn(
                            "mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide",
                            it.swatch,
                          )}
                        >
                          {resolveLabel(it)}
                        </span>
                        <span className="min-w-0 break-words text-[12px] leading-snug text-mist">
                          {resolveMeaning(it)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
