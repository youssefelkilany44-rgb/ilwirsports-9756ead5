import * as React from "react";
import { motion } from "framer-motion";
import { MapPin, Radar, Users, X } from "lucide-react";
import { useGeoStore } from "@/lib/geo";
import { useMotionPreference } from "@/hooks/use-motion-preference";
import { track } from "@/lib/analytics";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

/**
 * Inline benefit card that explains WHY location matters before triggering
 * the native geolocation prompt. Shown when status is idle / denied /
 * unavailable. Auto-hides when permission becomes granted.
 *
 * Variants:
 *  - "inline": glass card for the home feed top.
 *  - "block":  full-bleed pane for onboarding finale.
 */
type Variant = "inline" | "block";

const DISMISS_KEY = "ilwir.geo.benefit.dismissed.v1";

export function LocationBenefitCard({
  variant = "inline",
  className,
  onEnabled,
}: {
  variant?: Variant;
  className?: string;
  onEnabled?: () => void;
}) {
  const { reduced } = useMotionPreference();
  const status = useGeoStore((s) => s.status);
  const request = useGeoStore((s) => s.request);

  const [dismissed, setDismissed] = React.useState(false);
  React.useEffect(() => {
    if (variant === "inline" && typeof localStorage !== "undefined") {
      setDismissed(localStorage.getItem(DISMISS_KEY) === "1");
    }
  }, [variant]);

  // Hide once granted (or we're actively locating from a granted state).
  if (status === "granted") return null;
  if (variant === "inline" && dismissed) return null;

  const denied = status === "denied" || status === "unavailable";

  const handleEnable = () => {
    track("location.benefit_card.enable_clicked", { status, variant });
    request();
    onEnabled?.();
  };

  const handleDismiss = () => {
    track("location.benefit_card.dismissed", { status, variant });
    if (typeof localStorage !== "undefined") localStorage.setItem(DISMISS_KEY, "1");
    setDismissed(true);
  };

  const Pulse = !reduced ? (
    <motion.span
      aria-hidden
      className="absolute inset-0 rounded-2xl border border-emerald-glow/45"
      animate={{ scale: [1, 1.35, 1.6], opacity: [0.55, 0.1, 0] }}
      transition={{ duration: 2.2, repeat: 0, ease: "easeOut" }}
    />
  ) : null;

  const bullets = (
    <ul className="mt-3 space-y-1.5 text-[12px] text-mist">
      <li className="flex items-start gap-2">
        <Radar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow" />
        Discover live sessions starting near you, instantly.
      </li>
      <li className="flex items-start gap-2">
        <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-glow" />
        Find athletes and brotherhood courts around you in real time.
      </li>
      <li className="flex items-start gap-2">
        <DiamondIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gold" />
        Never miss a nearby session — accurate distance, every time.
      </li>
    </ul>
  );

  if (variant === "block") {
    return (
      <div
        className={
          "relative overflow-hidden rounded-3xl border border-emerald-glow/30 bg-gradient-to-br from-emerald-core/[0.12] via-onyx/40 to-onyx p-5 shadow-elegant " +
          (className ?? "")
        }
      >
        <div className="flex items-start gap-3">
          <div className="relative grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-emerald-core/15 text-emerald-glow">
            <MapPin className="h-5 w-5" />
            {Pulse}
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
              Live near you
            </p>
            <p className="mt-0.5 font-display text-[18px] font-bold leading-tight text-pearl">
              {denied
                ? "Enable location to unlock nearby discovery"
                : "Turn on location for live discovery"}
            </p>
          </div>
        </div>
        {bullets}
        <button
          type="button"
          onClick={handleEnable}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-emerald px-4 py-3 font-display text-[13px] font-bold uppercase tracking-[0.18em] text-primary-foreground shadow-emerald-soft transition active:scale-[0.98]"
        >
          <Radar className="h-4 w-4" />
          {status === "loading" ? "Locating…" : "Enable location"}
        </button>
        {denied && (
          <p className="mt-2 text-center text-[10px] text-mist">
            If you blocked it, enable location for this site in your browser settings.
          </p>
        )}
      </div>
    );
  }

  return (
    <div
      className={
        "relative overflow-hidden rounded-[24px] border border-emerald-glow/25 bg-[var(--surface-glass)] p-4 backdrop-blur-xl hairline-soft " +
        (className ?? "")
      }
    >
      <button
        type="button"
        aria-label="Dismiss"
        onClick={handleDismiss}
        className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full text-mist hover:bg-white/5 hover:text-pearl"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      <div className="flex items-start gap-3 pr-7">
        <div className="relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-emerald-core/15 text-emerald-glow">
          <Radar className="h-5 w-5" />
          {Pulse}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            Unlock live discovery
          </p>
          <p className="mt-0.5 font-display text-[15px] font-bold leading-tight text-pearl">
            {denied
              ? "Enable location to unlock nearby athlete discovery"
              : "Discover sessions instantly near you"}
          </p>
          <p className="mt-1 text-[11px] leading-snug text-mist">
            We use your location only to surface live sessions, venues, and brothers close to you —
            never tracked in the background.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleEnable}
              className="inline-flex items-center gap-1.5 rounded-full bg-gradient-emerald px-3 py-1.5 font-display text-[11px] font-bold uppercase tracking-[0.18em] text-primary-foreground shadow-emerald-soft active:scale-[0.97]"
            >
              <MapPin className="h-3.5 w-3.5" />
              {status === "loading" ? "Locating…" : "Enable location"}
            </button>
            <span className="text-[10px] text-mist">
              {status === "loading" ? "Getting a quick fix…" : "Takes one tap."}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
