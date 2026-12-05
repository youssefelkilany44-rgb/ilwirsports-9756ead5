/**
 * Distance preferences + i18n-aware formatter.
 *
 * Centralized so PremiumSessionCard, the detail page, and any list view all
 * format the same way. Persists user choices (precision + unit) to
 * localStorage via zustand so picking "0.5 km" rounding survives reloads.
 */
import { create } from "zustand";
import { persist } from "zustand/middleware";

export type DistanceUnit = "auto" | "km" | "mi";
/** Rounding step in km. 0.1 = "3.4 km", 0.5 = "3.5 km", 1 = "3 km". */
export type DistancePrecision = 0.1 | 0.5 | 1;

const KM_PER_MILE = 1.609344;

type DistanceState = {
  unit: DistanceUnit;
  precision: DistancePrecision;
  setUnit: (u: DistanceUnit) => void;
  setPrecision: (p: DistancePrecision) => void;
};

export const useDistanceStore = create<DistanceState>()(
  persist(
    (set) => ({
      unit: "km",
      precision: 0.1,
      setUnit: (u) => set({ unit: u }),
      setPrecision: (p) => set({ precision: p }),
    }),
    { name: "ilwir.distance" },
  ),
);

/** Detect locale once on the client. Falls back to "en" during SSR. */
function detectLocale(): string {
  if (typeof navigator === "undefined") return "en";
  return navigator.language || (navigator as any).userLanguage || "en";
}

/**
 * App-wide policy: distances are always shown in km, regardless of locale or
 * stored user preference. We keep the DistanceUnit type for back-compat but
 * "auto" and "mi" both resolve to km here.
 */
export function resolveUnit(_unit: DistanceUnit, _locale = detectLocale()): "km" | "mi" {
  return "km";
}

function roundTo(value: number, step: number): number {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
}

/**
 * Format a haversine km distance into a localized "3.0 km away" / "1.9 mi away"
 * string. `away` toggles the trailing word — pass false for compact pills like
 * "3.0 km".
 */
export function formatDistance(
  km: number | null | undefined,
  opts: {
    unit?: DistanceUnit;
    precision?: DistancePrecision;
    away?: boolean;
    locale?: string;
  } = {},
): string | null {
  if (km == null || !Number.isFinite(km)) return null;
  const baseLocale = opts.locale ?? detectLocale();
  // The app shows Latin digits in Arabic and Urdu (dates do too), so keep distances consistent.
  const locale = /^(ar|ur)(-|$)/i.test(baseLocale) && !baseLocale.includes("-u-") ? `${baseLocale}-u-nu-latn` : baseLocale;
  const unit = resolveUnit(opts.unit ?? "auto", locale);
  const precision = opts.precision ?? 0.1;

  const valueRaw = unit === "mi" ? km / KM_PER_MILE : km;
  const stepInUnit = unit === "mi" ? precision / KM_PER_MILE : precision;
  const rounded = roundTo(valueRaw, stepInUnit);

  // Format with digit count matching precision so "0.5 km" never shows "3.50".
  const fractionDigits = precision >= 1 ? 0 : 1;
  const numFmt = new Intl.NumberFormat(locale, {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  });
  const num = numFmt.format(rounded);

  // Use Intl.NumberFormat unit style when supported so "away" wording follows
  // the user locale. Fall back to a manual string for older runtimes.
  let display: string;
  try {
    display = new Intl.NumberFormat(locale, {
      style: "unit",
      unit: unit === "mi" ? "mile" : "kilometer",
      unitDisplay: "short",
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(rounded);
  } catch {
    display = `${num} ${unit}`;
  }

  if (!opts.away) return display;
  return `${display} ${awayWord(locale)}`;
}

/** Locale-aware "away" suffix. Extend as new locales are translated. */
export function awayWord(locale = detectLocale()): string {
  const lang = locale.toLowerCase().split("-")[0];
  switch (lang) {
    case "ms":
    case "id":
      return "jauh";
    case "ar":
      return "بعيدًا";
    case "fr":
      return "de distance";
    case "es":
      return "de distancia";
    case "de":
      return "entfernt";
    case "zh":
      return "外";
    case "ja":
      return "先";
    case "pt":
      return "de distância";
    case "tr":
      return "uzakta";
    default:
      return "away";
  }
}
