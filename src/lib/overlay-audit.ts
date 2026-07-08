/**
 * ILWIR overlay audit — dev-only helpers used by nested-over-PremiumSheet
 * flows (currently VenuePickerSheet + DropPinPanel). Three responsibilities:
 *
 *  1. `announce(message)` — pushes a message into a single shared aria-live
 *     region so screen readers hear "Venue picker opened / closed" (and any
 *     future nested-sheet context changes) without visual noise.
 *
 *  2. `validateOverlayZ()` — walks every currently-open Radix Dialog overlay
 *     and content node, resolves its computed z-index, and warns when it
 *     violates the scale documented in `src/styles.css`:
 *        60  base sheet · 100 PremiumSheet · 120 nested · 130 fg map
 *     The check runs only when `import.meta.env.DEV` is true, so it's free
 *     in production.
 *
 *  3. `auditFocusTrap(root)` — logs the focusable-element count inside the
 *     given root and verifies the currently-focused element lives inside
 *     it. Useful to prove Radix's FocusScope wrapped the nested overlay
 *     (tab/shift-tab stays within the picker).
 *
 * Every helper is a no-op outside the browser and outside dev mode.
 */

const LIVE_REGION_ID = "ilwir-overlay-live-region";

function isDev(): boolean {
  return typeof import.meta !== "undefined" && Boolean(import.meta.env?.DEV);
}

function ensureLiveRegion(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  let el = document.getElementById(LIVE_REGION_ID);
  if (el) return el;
  el = document.createElement("div");
  el.id = LIVE_REGION_ID;
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  el.setAttribute("aria-atomic", "true");
  // Visually hidden but exposed to assistive tech.
  el.style.cssText =
    "position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;";
  document.body.appendChild(el);
  return el;
}

export function announce(message: string): void {
  const region = ensureLiveRegion();
  if (!region) return;
  // Clear then set so repeat announcements re-fire in NVDA/VoiceOver.
  region.textContent = "";
  window.setTimeout(() => {
    region.textContent = message;
  }, 30);
}

type ZViolation = {
  node: HTMLElement;
  role: string;
  expected: string;
  actual: number;
};

/**
 * Documented z-scale — keep in sync with `src/styles.css` overlay comment.
 * Any overlay that mounts and lands outside its band is a bug.
 */
const Z_BANDS: Array<{ match: (el: HTMLElement) => boolean; min: number; max: number; label: string }> = [
  {
    label: "PremiumSheet (100)",
    match: (el) => el.hasAttribute("data-premium-sheet"),
    min: 100,
    max: 100,
  },
  {
    label: "nested-over-PremiumSheet (120)",
    match: (el) => el.classList.contains("z-[120]") || el.dataset.zBand === "nested",
    min: 120,
    max: 129,
  },
  {
    label: "foreground map takeover (130)",
    match: (el) => el.classList.contains("z-[130]") || el.dataset.zBand === "fg-map",
    min: 130,
    max: 139,
  },
  {
    label: "base sheet (60)",
    match: (el) => el.matches("[data-radix-dialog-overlay], [data-radix-dialog-content]"),
    min: 60,
    max: 60,
  },
];

export function validateOverlayZ(): ZViolation[] {
  if (!isDev() || typeof document === "undefined") return [];
  const violations: ZViolation[] = [];
  const nodes = Array.from(
    document.querySelectorAll<HTMLElement>(
      "[data-radix-dialog-overlay], [data-radix-dialog-content], [data-premium-sheet], [data-z-band]",
    ),
  );
  for (const node of nodes) {
    const z = Number.parseInt(getComputedStyle(node).zIndex, 10);
    if (!Number.isFinite(z)) continue;
    const band = Z_BANDS.find((b) => b.match(node));
    if (!band) continue;
    if (z < band.min || z > band.max) {
      violations.push({
        node,
        role: band.label,
        expected: `${band.min}${band.max !== band.min ? `–${band.max}` : ""}`,
        actual: z,
      });
    }
  }
  if (violations.length) {
    // eslint-disable-next-line no-console
    console.warn(
      "[ilwir/overlay-audit] z-index scale violations detected:",
      violations.map((v) => ({
        role: v.role,
        expected: v.expected,
        actual: v.actual,
        node: v.node,
      })),
    );
    // Visual highlight so the offender is obvious in the preview.
    for (const v of violations) {
      v.node.style.outline = "2px dashed magenta";
      v.node.style.outlineOffset = "-2px";
    }
  }
  return violations;
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function auditFocusTrap(root: HTMLElement | null, label: string): void {
  if (!isDev() || !root || typeof document === "undefined") return;
  const focusables = root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  const active = document.activeElement as HTMLElement | null;
  const activeIsInside = !!active && root.contains(active);
  // eslint-disable-next-line no-console
  console.info(
    `[ilwir/overlay-audit] ${label}: focusables=${focusables.length}, activeInside=${activeIsInside}`,
    { active },
  );
  if (!activeIsInside) {
    // eslint-disable-next-line no-console
    console.warn(
      `[ilwir/overlay-audit] ${label}: focus escaped the overlay — Radix FocusScope may be missing.`,
    );
  }
}
