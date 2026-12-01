import { useCallback, useEffect, useRef, useState } from "react";
import { Compass, Navigation, MapPin, Volume2, Square } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { milestoneHaptic, hapticSelection } from "@/lib/haptics";
import { compassLabel16, formatQiblaDeg, isValidCoord, qiblaBearingDeg } from "@/lib/qibla";
import { cn } from "@/lib/utils";

const QIBLA_DUAS = [
  {
    id: "opening-qibla",
    label: "Facing the Qibla",
    arabic:
      "وَجَّهْتُ وَجْهِيَ لِلَّذِي فَطَرَ السَّمَوَاتِ وَالأَرْضَ حَنِيفًا وَمَا أَنَا مِنَ الْمُشْرِكِينَ",
    translation:
      "I have turned my face sincerely towards Him who originated the heavens and the earth, and I am not among the polytheists.",
    source: "Sahih Muslim #771a · Hisn al-Muslim #29",
    audioUrl: "https://www.hisnmuslim.com/audio/ar/29.mp3",
  },
  {
    id: "acceptance-prayer",
    label: "Acceptance of Prayer",
    arabic: "رَبَّنَا تَقَبَّلْ مِنَّا ۖ إِنَّكَ أَنتَ السَّمِيعُ الْعَلِيمُ ﴿١٢٧﴾",
    translation: "Our Lord, accept this from us. Indeed You are the All-Hearing, the All-Knowing.",
    source: "Qur'an 2:127 (Al-Baqarah) · Sheikh Mishary Alafasy",
    audioUrl: "https://everyayah.com/data/Alafasy_128kbps/002127.mp3",
  },
] as const;

type Coords = { lat: number; lng: number } | null;

type CompassState = "idle" | "live" | "denied" | "unsupported";

/** Smallest absolute angular difference between two bearings, in [0,180]. */
function angleDelta(a: number, b: number): number {
  const d = Math.abs(((a - b + 180 + 360) % 360) - 180);
  return d;
}

/** Read an absolute compass heading (deg CW from true north) from an event. */
function readHeading(e: DeviceOrientationEvent): number | null {
  const anyE = e as unknown as { webkitCompassHeading?: number };
  if (typeof anyE.webkitCompassHeading === "number" && isFinite(anyE.webkitCompassHeading)) {
    // iOS: already degrees clockwise from north.
    return ((anyE.webkitCompassHeading % 360) + 360) % 360;
  }
  if (e.absolute && typeof e.alpha === "number" && isFinite(e.alpha)) {
    // Standard absolute orientation: alpha is counter-clockwise, convert to CW heading.
    return (((360 - e.alpha) % 360) + 360) % 360;
  }
  return null;
}

/**
 * Premium Qibla compass for the Deen tab.
 *
 * Two honest modes:
 *  - Static: dial fixed with North up, Qibla marker at the true bearing. Labeled
 *    "bearing from north" — never pretends to track the phone.
 *  - Live: after the user enables the compass (iOS needs a permission gesture),
 *    the dial rotates with the phone so the marker points at the real Qibla.
 *
 * False-precision policy (F2): bearing is displayed as whole degrees + a compass
 * label via formatQiblaDeg — never a long float.
 */
export function QiblaCompass({
  coords,
  onRequestLocation,
}: {
  coords: Coords;
  onRequestLocation: () => void;
}) {
  const { t } = useI18n();
  const [state, setState] = useState<CompassState>("idle");
  const [heading, setHeading] = useState<number | null>(null);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [duaIdx, setDuaIdx] = useState(0);
  const [speakingDua, setSpeakingDua] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const mountedRef = useRef(false);
  const enablingRef = useRef(false);

  const stopQiblaAudio = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setSpeakingDua(false);
  }, []);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const toggleQiblaDuaAudio = () => {
    if (typeof window === "undefined") return;
    setAudioError(null);
    if (speakingDua) {
      stopQiblaAudio();
      return;
    }
    stopQiblaAudio();
    const audio = new Audio(QIBLA_DUAS[duaIdx].audioUrl);
    audio.preload = "auto";
    audioRef.current = audio;
    audio.onended = () => {
      audioRef.current = null;
      setSpeakingDua(false);
    };
    audio.onerror = () => {
      audioRef.current = null;
      setSpeakingDua(false);
      setAudioError("Recitation audio unavailable right now.");
    };
    setSpeakingDua(true);
    void audio.play().catch(() => {
      audioRef.current = null;
      setSpeakingDua(false);
      setAudioError("Tap again to play recitation audio.");
    });
    hapticSelection();
  };

  const hasCoords = coords != null && isValidCoord(coords.lat, coords.lng);
  const bearing = hasCoords ? qiblaBearingDeg(coords!.lat, coords!.lng) : null;
  const live = state === "live" && heading != null;
  // In live mode the dial rotates by -heading so its North aligns with real
  // north; the marker (fixed at `bearing` on the dial) then points at the Qibla.
  const dialRotation = live ? -(heading as number) : 0;
  const aligned = live && bearing != null && angleDelta(bearing, heading as number) <= 6;

  // Alignment celebration: a single respectful pulse the moment the phone
  // finds the Qibla (edge-triggered, not per-frame — re-fires only after the
  // user drifts out of alignment and returns). Honors the global haptic
  // enable flag + cooldown in @/lib/haptics.
  const wasAligned = useRef(false);
  useEffect(() => {
    if (aligned && !wasAligned.current) milestoneHaptic([10, 60, 10]);
    wasAligned.current = aligned;
  }, [aligned]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setReduceMotion(mq.matches);
    apply();
    mq.addEventListener?.("change", apply);
    return () => mq.removeEventListener?.("change", apply);
  }, []);

  // A permission request may finish after this screen has unmounted.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, []);

  const attachListeners = useCallback(() => {
    if (typeof window === "undefined") return;
    cleanupRef.current?.();
    let gotReading = false;
    const onOrient = (e: DeviceOrientationEvent) => {
      const h = readHeading(e);
      if (h != null) {
        gotReading = true;
        window.clearTimeout(timeout);
        setHeading(h);
      }
    };
    const hasAbsolute = "ondeviceorientationabsolute" in window;
    if (hasAbsolute)
      window.addEventListener("deviceorientationabsolute", onOrient as EventListener, true);
    window.addEventListener("deviceorientation", onOrient, true);
    cleanupRef.current = () => {
      window.clearTimeout(timeout);
      if (hasAbsolute)
        window.removeEventListener("deviceorientationabsolute", onOrient as EventListener, true);
      window.removeEventListener("deviceorientation", onOrient, true);
    };
    // If no reading arrives shortly, the device has no usable magnetometer.
    const timeout = window.setTimeout(() => {
      if (!gotReading) {
        cleanupRef.current?.();
        cleanupRef.current = null;
        setState((s) => (s === "live" ? "unsupported" : s));
      }
    }, 2500);
  }, []);

  const enableCompass = useCallback(async () => {
    if (typeof window === "undefined" || enablingRef.current) return;
    const DOE = (window as unknown as { DeviceOrientationEvent?: unknown })
      .DeviceOrientationEvent as
      | (typeof DeviceOrientationEvent & {
          requestPermission?: () => Promise<"granted" | "denied">;
        })
      | undefined;
    if (!DOE) {
      setState("unsupported");
      return;
    }
    enablingRef.current = true;
    try {
      if (typeof DOE.requestPermission === "function") {
        const res = await DOE.requestPermission();
        if (!mountedRef.current) return;
        if (res !== "granted") {
          setState("denied");
          return;
        }
      }
      setState("live");
      attachListeners();
    } catch {
      if (mountedRef.current) setState("denied");
    } finally {
      enablingRef.current = false;
    }
  }, [attachListeners]);

  // ---- No location yet -------------------------------------------------------
  if (!hasCoords) {
    return (
      <div className="w-full rounded-3xl border border-gold/25 bg-card/60 p-6 text-center">
        <Compass className="mx-auto h-8 w-8 text-gold/70" aria-hidden />
        <p className="mt-3 text-[10px] uppercase tracking-[0.3em] text-emerald-glow">
          {t("deen.qibla.title")}
        </p>
        <p className="mt-1 text-sm text-mist">{t("deen.qibla.needLocation")}</p>
        <button
          type="button"
          onClick={onRequestLocation}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground"
        >
          <MapPin className="h-3.5 w-3.5" aria-hidden />
          {t("deen.location.useMyLocation")}
        </button>
      </div>
    );
  }

  const size = 220;
  const c = size / 2;
  const r = c - 14;
  const markerRad = (((bearing as number) - 90) * Math.PI) / 180; // 0° = up (North)
  const markerX = c + r * Math.cos(markerRad);
  const markerY = c + r * Math.sin(markerRad);
  const cardinals = [
    { label: "N", deg: 0 },
    { label: "E", deg: 90 },
    { label: "S", deg: 180 },
    { label: "W", deg: 270 },
  ];

  return (
    <div
      className="w-full rounded-3xl border border-gold/25 bg-card/60 p-6"
      data-testid="qibla-compass"
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-[0.3em] text-emerald-glow">
            {t("deen.qibla.title")}
          </p>
          <p className="text-xs text-mist">{t("deen.qibla.subtitle")}</p>
        </div>
        <div className="text-right">
          <p
            className="font-display text-lg font-bold text-pearl tabular-nums"
            data-testid="qibla-bearing"
          >
            {formatQiblaDeg(bearing as number)}
          </p>
          <p className="text-[10px] uppercase tracking-[0.18em] text-mist/80">
            {live ? t("deen.qibla.pointPhone") : t("deen.qibla.bearingFromNorth")}
          </p>
        </div>
      </div>

      <div className="mt-5 grid place-items-center">
        <div className="relative" style={{ width: size, height: size }}>
          {/* Fixed 12 o'clock reference the user aligns the marker to (live mode). */}
          <div
            className="absolute left-1/2 top-0 -translate-x-1/2"
            aria-hidden
            style={{ width: 0, height: 0 }}
          >
            <div
              className={cn(
                "h-0 w-0 border-x-8 border-t-[12px] border-x-transparent",
                aligned ? "border-t-emerald-glow" : "border-t-gold/70",
              )}
            />
          </div>
          <svg
            viewBox={`0 0 ${size} ${size}`}
            width={size}
            height={size}
            role="img"
            aria-label={`${t("deen.qibla.title")} ${formatQiblaDeg(bearing as number)}`}
          >
            {/* Rotating rose */}
            <g
              style={{
                transform: `rotate(${dialRotation}deg)`,
                transformOrigin: "center",
                transition: reduceMotion ? "none" : "transform 240ms ease-out",
              }}
            >
              <circle cx={c} cy={c} r={r} className="fill-none stroke-gold/40" strokeWidth={1.5} />
              <circle
                cx={c}
                cy={c}
                r={r - 10}
                className="fill-none stroke-white/10"
                strokeWidth={1}
              />
              {Array.from({ length: 72 }).map((_, i) => {
                const a = ((i * 5 - 90) * Math.PI) / 180;
                const major = i % 9 === 0;
                const inner = r - (major ? 10 : 5);
                return (
                  <line
                    key={i}
                    x1={c + inner * Math.cos(a)}
                    y1={c + inner * Math.sin(a)}
                    x2={c + r * Math.cos(a)}
                    y2={c + r * Math.sin(a)}
                    className={major ? "stroke-gold/70" : "stroke-white/20"}
                    strokeWidth={major ? 1.5 : 1}
                  />
                );
              })}
              {cardinals.map((cd) => {
                const a = ((cd.deg - 90) * Math.PI) / 180;
                const tr = r - 26;
                return (
                  <text
                    key={cd.label}
                    x={c + tr * Math.cos(a)}
                    y={c + tr * Math.sin(a)}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className={cn(
                      "text-[11px] font-semibold",
                      cd.label === "N" ? "fill-gold" : "fill-pearl/75",
                    )}
                  >
                    {cd.label}
                  </text>
                );
              })}
              {/* Qibla marker (Kaaba direction), fixed on the rose. */}
              <line
                x1={c}
                y1={c}
                x2={markerX}
                y2={markerY}
                className={aligned ? "stroke-emerald-glow" : "stroke-gold"}
                strokeWidth={4}
                strokeLinecap="round"
              />
              <circle
                cx={markerX}
                cy={markerY}
                r={7}
                className={aligned ? "fill-emerald-glow" : "fill-gold"}
              />
            </g>
            <circle cx={c} cy={c} r={4} className="fill-pearl" />
          </svg>
        </div>
      </div>

      {/* Status line */}
      <p
        className={cn(
          "mt-4 text-center text-xs font-semibold",
          aligned ? "text-emerald-glow" : "text-mist",
        )}
        aria-live="polite"
        data-testid="qibla-status"
      >
        {aligned ? (
          <span className="inline-flex items-center gap-1.5">
            <Navigation className="h-3.5 w-3.5" aria-hidden />
            {t("deen.qibla.aligned")}
          </span>
        ) : state === "live" ? (
          // Live (heading acquired) or acquiring the first reading — either way,
          // guide the user rather than bouncing back to the enable button.
          t("deen.qibla.pointPhone")
        ) : state === "unsupported" || state === "denied" ? (
          <span className="inline-flex flex-col items-center gap-2">
            <span>{t("deen.qibla.unavailable")}</span>
            <button
              type="button"
              onClick={enableCompass}
              className="min-h-11 rounded-full border border-gold/40 px-4 text-gold"
            >
              {t("deen.action.retry")}
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={enableCompass}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-gold/40 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-gold transition hover:bg-gold/10"
          >
            <Compass className="h-3.5 w-3.5" aria-hidden />
            {t("deen.qibla.enableCompass")}
          </button>
        )}
      </p>

      {/* Authentic Qibla / Opening Prayer Du'a Strip (R159) */}
      <div
        data-testid="qibla-dua-strip"
        className="mt-4 rounded-2xl border border-gold/25 bg-gold/5 p-3.5 text-center"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-gold-ink">
            {QIBLA_DUAS[duaIdx].label}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleQiblaDuaAudio}
              aria-pressed={speakingDua}
              aria-label={speakingDua ? "Stop Qibla du'a audio" : "Listen to Qibla du'a"}
              data-testid="qibla-dua-listen-btn"
              className={cn(
                "inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition",
                speakingDua
                  ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.28)]"
                  : "border-gold/40 bg-card/70 text-gold-ink hover:bg-gold/15",
              )}
            >
              {speakingDua ? (
                <>
                  <span className="inline-flex h-3 items-end gap-[2px]" aria-hidden>
                    <span className={cn("w-[2px] rounded-full bg-emerald-300", reduceMotion ? "h-2" : "h-3 animate-pulse")} />
                    <span className={cn("w-[2px] rounded-full bg-gold", reduceMotion ? "h-3" : "h-2 animate-bounce")} />
                    <span className={cn("w-[2px] rounded-full bg-emerald-300", reduceMotion ? "h-1.5" : "h-3 animate-pulse")} />
                  </span>
                  <Square className="h-2.5 w-2.5" />
                  Stop
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  Listen
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                stopQiblaAudio();
                setAudioError(null);
                setDuaIdx((i) => (i + 1) % QIBLA_DUAS.length);
                hapticSelection();
              }}
              className="inline-flex min-h-[36px] items-center rounded-full border border-border bg-card/60 px-3 text-[11px] font-semibold text-mist hover:text-pearl"
            >
              Next du&apos;a
            </button>
          </div>
        </div>
        {audioError ? (
          <p className="mt-1.5 text-[10px] font-medium text-amber-400">{audioError}</p>
        ) : null}
        <p dir="rtl" lang="ar" className="mt-2 font-serif text-sm leading-relaxed text-pearl">
          {QIBLA_DUAS[duaIdx].arabic}
        </p>
        <p className="mt-1 text-[11px] leading-snug text-mist">
          {QIBLA_DUAS[duaIdx].translation}
        </p>
        <p className="mt-1 text-[9px] font-semibold uppercase tracking-[0.18em] text-gold-ink/80">
          {QIBLA_DUAS[duaIdx].source}
        </p>
      </div>

      <p className="mt-3 text-center text-[10px] leading-relaxed text-mist">
        {t("deen.qibla.privacy")}
      </p>
    </div>
  );
}
