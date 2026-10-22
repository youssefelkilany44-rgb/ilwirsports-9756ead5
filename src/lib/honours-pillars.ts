/**
 * 022 / lane LG / T032 — FR-041: the Honours pillars, localized.
 *
 * `src/lib/honours-code.ts` holds the English source (and the device-local
 * acceptance record). This module turns those five pillars into translated copy
 * through the i18n dictionary, so a player reads the code in their own language
 * — including the "under 18 with a parent or guardian" rule, which the owner
 * required to survive translation unchanged in meaning.
 *
 * It takes a `t` function rather than importing the store, so it stays usable
 * from a route, a component or a test without a React tree.
 */
import { HONOURS_PILLARS, type HonoursPillar } from "@/lib/honours-code";

export type Pillar = HonoursPillar;

/** The five pillars, in display order, with titles and bodies translated. */
export function honoursPillars(t: (key: string) => string): Pillar[] {
  return HONOURS_PILLARS.map((p) => ({
    key: p.key,
    title: t(`conduct.pillar.${p.key}.title`),
    body: t(`conduct.pillar.${p.key}.body`),
  }));
}

/** The conduct copy around the pillars: heading, lead-in, checkbox and refusals. */
export function conductCopy(t: (key: string) => string) {
  return {
    title: t("conduct.title"),
    intro: t("conduct.intro"),
    agree: t("conduct.agree"),
    required: t("conduct.required"),
    updated: t("conduct.updated"),
  };
}
