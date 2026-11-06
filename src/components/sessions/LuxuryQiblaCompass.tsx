import { useEffect, useRef, type CSSProperties } from "react";
import { motion } from "framer-motion";
import { haptic, isHapticEnabled, milestoneHaptic } from "@/lib/haptics";
import { compassLabel } from "@/lib/qibla";
import "./compass.css";

/**
 * How the compass is currently driven.
 *  - "auto"        : the 24/7 Qibla bearing computed from coordinates (no sensor).
 *  - "live"        : the rotating device-orientation dial (one-tap on iOS Safari,
 *                    which hard-requires a user gesture for requestPermission).
 *  - "denied"      : device-orientation permission was refused.
 *  - "unsupported" : the device / browser has no orientation sensor.
 * In every non-"live" mode the automatic bearing from coordinates is still shown
 * and is never passed off as a calibrated live reading.
 */
export type LuxuryCompassMode = "auto" | "live" | "denied" | "unsupported";

export type QiblaOrigin = "gps" | "venue";

export type LuxuryQiblaCompassProps = {
  /** Qibla bearing in degrees clockwise from TRUE north. */
  bearingDeg: number;
  /** Human cardinal for the bearing, e.g. "north-west". */
  cardinal: string;
  /** Phone heading from the orientation sensor, or null when not live. */
  headingDeg: number | null;
  mode: LuxuryCompassMode;
  /** True when the reading must not be presented as exact. */
  approximate: boolean;
  origin: QiblaOrigin;
  accuracyM: number | null;
  /** One-tap activation of the live device-orientation dial. */
  onEnableLive?: () => void;
  /** Manual GPS re-request (kept as an explicit, conscious action). */
  onUseMyLocation?: () => void;
  /** Whether the live sensor is currently active. */
  compassEnabled: boolean;
  /**
   * True on iOS Safari, where DeviceOrientationEvent.requestPermission must be
   * called from a tap. Elsewhere the parent subscribes automatically, so the
   * CTA is the explicit location request instead of a pretend "activate".
   */
  liveNeedsGesture?: boolean;
  /** True when the browser refused location: origin note says so. */
  locationDenied?: boolean;
};

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** One clear, honest guidance string per mode. Each distinguishes the fixed
 *  true-north bearing from a phone's magnetic-north sensor. */
const GUIDANCE: Record<LuxuryCompassMode, string> = {
  auto: "Automatic Qibla bearing from your coordinates — always on. The bearing is measured from true north; a phone sensor reads magnetic north. One tap turns on the live rotating dial.",
  live: "Live dial active — turn until the Kaaba arrow points straight ahead. The dial follows magnetic north; the fixed bearing above is from true north.",
  denied: "Live compass permission was denied. Showing the automatic bearing from true north; re-enable the sensor in your browser settings.",
  unsupported: "This device has no compass sensor. Showing the automatic bearing from true north; a live dial needs device-orientation support.",
};

export function LuxuryQiblaCompass(props: LuxuryQiblaCompassProps) {
  const {
    bearingDeg,
    cardinal,
    headingDeg,
    mode,
    approximate,
    origin,
    accuracyM,
    onEnableLive,
    onUseMyLocation,
    compassEnabled,
    liveNeedsGesture,
    locationDenied = false,
  } = props;

  const reduced = prefersReducedMotion();
  const whole = Math.round(((bearingDeg % 360) + 360) % 360);
  const headingWhole =
    headingDeg == null ? null : Math.round(((headingDeg % 360) + 360) % 360);
  // When live, the arrow points to the Qibla relative to the phone's facing;
  // otherwise it points to the fixed bearing from true north.
  const arrowDeg =
    headingDeg == null ? bearingDeg : (bearingDeg - headingDeg + 360) % 360;

  const live = mode === "live" || compassEnabled;
  // "Lock" = a live dial has engaged, or a valid GPS bearing first arrived.
  const locked = mode === "live" || (origin === "gps" && Number.isFinite(bearingDeg));

  // Fire exactly one haptic when the bearing locks. The ref guards against
  // repeats while the live heading keeps changing.
  const lockRef = useRef(false);
  useEffect(() => {
    if (locked && !lockRef.current) {
      lockRef.current = true;
      haptic(12);
    }
  }, [locked]);

  // A graceful visual pulse stands in for haptics when the device / settings
  // cannot vibrate. We NEVER call the vibration API directly — haptic() owns it.
  const hapticsUnavailable =
    typeof navigator === "undefined" || !isHapticEnabled() || !("vibrate" in navigator);

  // Accessible name of the dial. Keeps the "Live Qibla bearing … phone heading
  // …" contract used by the session-compass lifecycle test; when there is no
  // heading the label deliberately does NOT claim a live bearing.
  const dialAria =
    headingWhole != null
      ? `Live Qibla bearing ${whole} degrees, phone heading ${headingWhole} degrees`
      : `Qibla ${whole} degrees from true north, ${cardinal}. Automatic bearing — live compass not enabled.`;

  const bearingInWords =
    `Qibla bearing ${whole} degrees, ${cardinal} (${compassLabel(whole)}), ` +
    `from ${origin === "gps" ? "your current location" : "the session venue"}` +
    (accuracyM != null ? `, accuracy about ${Math.round(accuracyM)} meters` : "") +
    `. ${GUIDANCE[mode]}`;

  // ONE primary CTA. Its action and label adapt to the mode, never two buttons.
  // `liveNeedsGesture === undefined` keeps the legacy behaviour for callers that
  // do not report sensor support.
  const gestureCta = mode === "auto" && liveNeedsGesture !== false && !!onEnableLive;
  const primaryAction =
    mode === "live"
      ? (onUseMyLocation ?? onEnableLive)
      : gestureCta
        ? onEnableLive
        : liveNeedsGesture === undefined
          ? (onEnableLive ?? onUseMyLocation)
          : origin === "gps"
            ? undefined
            : onUseMyLocation;

  const ctaLabel =
    mode === "live" || (origin === "gps" && primaryAction === onUseMyLocation)
      ? "Update my location"
      : gestureCta
        ? "Activate live compass"
        : liveNeedsGesture !== undefined
          ? "Use my location"
          : mode === "denied"
            ? "Retry live compass"
            : mode === "unsupported"
              ? "Enable live compass"
              : "Activate live compass";
  const originNote =
    origin === "gps"
      ? "From your current location"
      : locationDenied
        ? "Location denied — using the session venue"
        : "Using the session venue";

  // CSS custom property is the no-JS / reduced-motion rotation of the Kaaba
  // arrow; framer-motion animates the same rotation with a spring when allowed.
  const needleStyle = { "--lqc-arrow": `${arrowDeg}deg` } as CSSProperties;

  return (
    <div
      className={`lqc-root${reduced ? " lqc--reduced" : ""}`}
      data-reduced-motion={reduced ? "true" : "false"}
      data-mode={mode}
      data-origin={origin}
      data-bearing={whole}
      data-testid="lqc-root"
    >
      <div className="lqc-stage" data-testid="lqc-stage">
        <div className="lqc-dial" role="img" aria-label={dialAria} data-testid="lqc-dial">
          <span className="lqc-ring" data-testid="lqc-ring" aria-hidden="true" />
          <span className="lqc-cardinal lqc-cardinal--n" aria-hidden="true">N</span>
          <span className="lqc-cardinal lqc-cardinal--e" aria-hidden="true">E</span>
          <span className="lqc-cardinal lqc-cardinal--s" aria-hidden="true">S</span>
          <span className="lqc-cardinal lqc-cardinal--w" aria-hidden="true">W</span>

          <motion.div
            className="lqc-needle"
            style={needleStyle}
            animate={{ rotate: arrowDeg }}
            initial={false}
            transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 120, damping: 18 }}
            data-arrow={Math.round(arrowDeg)}
            data-testid="lqc-needle"
            aria-hidden="true"
          >
            <span className="lqc-kaaba" aria-hidden="true">﷽</span>
            <span className="lqc-needle-shaft" aria-hidden="true" />
          </motion.div>

          <span className="lqc-hub" aria-hidden="true" />
        </div>
      </div>

      <div className="lqc-meta">
        {approximate && (
          <span
            className="lqc-approx"
            data-testid="lqc-approximate"
            aria-label="Approximate direction"
          >
            Approximate
          </span>
        )}
        <p className="lqc-guidance" data-testid="lqc-guidance">{GUIDANCE[mode]}</p>
        <p className="lqc-north-note" data-testid="lqc-origin-note">{originNote}</p>
        <p className="lqc-north-note">Bearing from true north; live dial follows magnetic north.</p>
        <p className="lqc-sr-only" aria-live="polite" data-testid="lqc-bearing-live">
          {bearingInWords}
        </p>
        <span
          className="lqc-lock-pulse"
          data-haptic-fallback={locked && hapticsUnavailable ? "true" : "false"}
          data-locked={locked ? "true" : "false"}
          aria-hidden="true"
        />
      </div>

      {primaryAction && (
        <button
          type="button"
          className="lqc-cta min-h-11"
          style={{ minHeight: 44, minWidth: 44 }}
          data-min-tap="44"
          data-testid="lqc-cta"
          aria-pressed={live}
          onClick={() => {
            milestoneHaptic();
            primaryAction();
          }}
        >
          {ctaLabel}
        </button>
      )}
    </div>
  );
}

export default LuxuryQiblaCompass;
