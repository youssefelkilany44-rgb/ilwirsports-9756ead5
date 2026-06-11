import type { ConsoleMessage, Page } from "@playwright/test";

/**
 * Patterns that mean React/the DOM caught a hydration mismatch or an
 * invalid interactive-element nesting (e.g. `<button>` inside `<button>`,
 * `<a>` inside `<a>`, `<form>` inside `<form>`). Any single match means
 * the page is shipping broken markup — fail the test.
 */
export const HYDRATION_OR_NESTING_PATTERNS: RegExp[] = [
  /hydration/i,
  /cannot be a descendant of/i,
  /cannot contain a nested/i,
  /validateDOMNesting/i,
  /In HTML,.*<(button|a|form|select|textarea)>/i,
  /Warning:.*<(button|a|form|select|textarea)>.*descendant/i,
  /Text content does not match server-rendered HTML/i,
  /did not match.*server/i,
];

export type ConsoleProbe = {
  errors: string[];
  stop: () => void;
};

/**
 * Attach a console listener that records every error/warning matching the
 * hydration/nesting patterns. Returns a probe whose `errors` array should
 * be asserted empty at the end of the test.
 *
 *   const probe = collectHydrationConsoleErrors(page);
 *   // … run the test …
 *   expect(probe.errors, probe.errors.join("\n")).toEqual([]);
 */
export function collectHydrationConsoleErrors(page: Page): ConsoleProbe {
  const errors: string[] = [];
  const handler = (msg: ConsoleMessage) => {
    if (msg.type() !== "error" && msg.type() !== "warning") return;
    const text = msg.text();
    if (HYDRATION_OR_NESTING_PATTERNS.some((re) => re.test(text))) {
      errors.push(`[${msg.type()}] ${text}`);
    }
  };
  page.on("console", handler);
  return { errors, stop: () => page.off("console", handler) };
}
