import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LOCALES, translate, translationCoverage } from "@/lib/i18n";

/**
 * 007 T052: hardcoded-string guard for accessible names.
 *
 * A screen-reader user in any non-English locale hears every `aria-label` on
 * the covered components through these keys — never a bare English literal.
 *
 * COVERED SET (Lane E owns these files; T051's evidence file inventories the
 * wider backlog for the owning lanes):
 * - src/components/layout/BottomNav.tsx
 * - src/components/ask-ilwir/FloatingAskPill.tsx
 */
const COVERED = [
  "src/components/layout/BottomNav.tsx",
  "src/components/ask-ilwir/FloatingAskPill.tsx",
] as const;

// New accessible-name keys introduced by the Lane E pass. Every one must
// resolve to a non-empty, non-key string in all seven locales.
const ARIA_KEYS = [
  "nav.primary",
  "nav.moreOptions",
  "nav.closeMore",
  "nav.unreadMessages",
  "nav.cartItems",
  "nav.statusMaintenance",
  "nav.statusComingSoon",
  "ask.pill.label",
  "ask.pill.companion",
  "ask.pill.changeLanguage",
  "ask.pill.muteVoice",
  "ask.pill.enableVoice",
  "ask.pill.collapseCompanion",
  "ask.pill.expandCompanion",
  "ask.pill.stopListening",
  "ask.pill.startVoiceInput",
  "ask.pill.send",
  "ask.pill.collapseHint",
  "ask.pill.expandHint",
  "ask.pill.inputPlaceholder",
] as const;

/**
 * Detector shared by the guard and its negative control: returns every bare
 * literal accessible name in `src` — `aria-label="English words"` plus the
 * single-quoted JSX-expression form `aria-label={"English words"}`.
 * `t("...")` calls, template expressions and `{var ? ... : ...}` ternaries
 * over keys are not literals and are ignored.
 */
export function findLiteralAriaLabels(src: string): string[] {
  const hits: string[] = [];
  const doubleQuoted = /aria-label="([A-Za-z][^"]*)"/g;
  const singleExpr = /aria-label=\{"([A-Za-z][^"}]*)"\}/g;
  let m: RegExpExecArray | null;
  while ((m = doubleQuoted.exec(src)) !== null) hits.push(m[0]);
  while ((m = singleExpr.exec(src)) !== null) hits.push(m[0]);
  return hits;
}

describe("007 T052: no hardcoded aria-label on the covered components", () => {
  it("finds zero bare-English-literal aria-labels in the covered set", () => {
    const violations: string[] = [];
    for (const rel of COVERED) {
      const src = readFileSync(resolve(process.cwd(), rel), "utf8");
      for (const hit of findLiteralAriaLabels(src)) violations.push(`${rel}: ${hit}`);
    }
    expect(violations, `Bare-literal accessible names:\n${violations.join("\n")}`).toEqual([]);
  });

  it("NEGATIVE CONTROL: the detector bites on a literal and stays quiet on t()", () => {
    const violating = `<button aria-label="Close">x</button><button aria-label={"Send"}>y</button>`;
    expect(findLiteralAriaLabels(violating)).toHaveLength(2);
    const clean = `<button aria-label={t("common.close")}>x</button><nav aria-label={t("nav.primary")}>y</nav>`;
    expect(findLiteralAriaLabels(clean)).toEqual([]);
  });

  it("resolves every new accessible-name key in all seven locales", () => {
    for (const locale of LOCALES) {
      for (const key of ARIA_KEYS) {
        const val = translate(locale, key);
        expect(val, `${key} in ${locale}`).not.toBe(key);
        expect(val.trim().length, `${key} in ${locale} is empty`).toBeGreaterThan(0);
      }
    }
  });

  it("interpolates count-bearing accessible names in every locale", () => {
    for (const locale of LOCALES) {
      expect(translate(locale, "nav.unreadMessages", { count: 3 })).toContain("3");
      expect(translate(locale, "nav.cartItems", { count: 2 })).toContain("2");
    }
  });

  it("keeps every locale dictionary complete (no English-only key)", () => {
    for (const locale of LOCALES) {
      expect(translationCoverage(locale).missing, locale).toEqual([]);
    }
  });
});
