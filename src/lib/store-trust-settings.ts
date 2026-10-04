/**
 * Spec 015 T082 / FR-E01 — delivery & returns truth helpers (pure, no I/O).
 *
 * `store_settings.delivery_window_text` / `returns_policy_text` are jsonb
 * locale maps (`{ en: "...", ms: "..." }`). An empty map, a missing locale,
 * or a blank string all resolve to null so callers render the honest
 * fallback copy instead of an empty row.
 */
import type { Locale } from "@/lib/i18n";

export type TrustTextMap = Partial<Record<Locale | "en", string>>;

export function pickLocaleText(
  map: unknown,
  locale: string,
): string | null {
  if (!map || typeof map !== "object" || Array.isArray(map)) return null;
  const m = map as Record<string, unknown>;
  const raw = m[locale] ?? m.en;
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  return text.length > 0 ? text : null;
}

export function coerceTrustTextMap(input: unknown): TrustTextMap | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const out: TrustTextMap = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (typeof v === "string" && v.trim().length > 0) {
      (out as Record<string, string>)[k] = v.trim();
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}
