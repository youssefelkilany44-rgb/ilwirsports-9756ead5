import { z } from "zod";
import { isLocaleSegment } from "@/lib/locales";
import { isWorshipContext, isAdForbiddenRoute } from "@/lib/worship-privacy";

// Explicit cohort matches the current short UI prefixes used by worship privacy.
// Keep this small policy independent of the full translation store.
const UI_LANGUAGE_PREFIXES = new Set(["en", "ms", "ar", "id", "tr", "ur", "fr"]);

export const webVitalNames = ["LCP", "INP", "CLS"] as const;
export const webVitalNavigationTypes = [
  "navigate",
  "reload",
  "back-forward",
  "back-forward-cache",
  "prerender",
  "restore",
] as const;
export const webVitalEventSchema = z
  .object({
    measurement_version: z.literal(1),
    measurement_scope: z.literal("public_document"),
    metric: z.enum(webVitalNames),
    value: z.number().finite().nonnegative(),
    unit: z.enum(["ms", "score"]),
    viewport: z.enum(["mobile", "desktop"]),
    viewport_basis: z.literal("initial_width"),
    navigation_type: z.enum(webVitalNavigationTypes),
    sample_id: z.string().regex(/^[a-zA-Z0-9_-]{1,96}$/),
    sample_rate: z.literal(1),
  })
  .strict()
  .refine((sample) => sample.unit === (sample.metric === "CLS" ? "score" : "ms"));
export type WebVitalEvent = z.infer<typeof webVitalEventSchema>;

/** Explicit public scope. Unknown, private and worship paths do not enter this cohort. */
export function eligibleWebVitalsPath(pathname: string): boolean {
  if (!pathname.startsWith("/") || /[?#%\\\\]/.test(pathname) || pathname.includes("//"))
    return false;
  if (isWorshipContext(pathname) || isAdForbiddenRoute(pathname)) return false;
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] && (UI_LANGUAGE_PREFIXES.has(parts[0].toLowerCase()) || isLocaleSegment(parts[0])))
    parts.shift();
  const path = "/" + parts.join("/");
  if (["/", "/store", "/blog", "/clubs", "/sessions", "/play"].includes(path)) return true;
  return /^\/(product|blog|collections|pages|authors)\/[a-z0-9][a-z0-9-]{0,119}$/.test(path);
}

/** Select numeric observations only; never spread a vendor metric or its DOM entries. */
export function projectWebVital(metric: unknown, initialWidth: number): WebVitalEvent | null {
  if (!Number.isFinite(initialWidth) || initialWidth <= 0) return null;
  if (!metric || typeof metric !== "object" || Array.isArray(metric)) return null;
  const source = metric as Record<string, unknown>;
  const parsed = webVitalEventSchema.safeParse({
    measurement_version: 1,
    measurement_scope: "public_document",
    metric: source.name,
    value: source.value,
    unit: source.name === "CLS" ? "score" : "ms",
    viewport: initialWidth < 768 ? "mobile" : "desktop",
    viewport_basis: "initial_width",
    navigation_type: source.navigationType,
    sample_id: source.id,
    sample_rate: 1,
  });
  return parsed.success ? parsed.data : null;
}
