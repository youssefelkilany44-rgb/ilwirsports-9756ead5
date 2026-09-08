/**
 * Central legal version registry + company identity for ILWIR SPORTS.
 *
 * Bump these strings whenever a published policy materially changes.
 * `LegalConsentGate` compares them against the values stored on
 * `profiles_private` and prompts re-acceptance when they differ.
 *
 * Versions are short calendar tags ("YYYY.MM.DD") so they sort lexically and
 * read clearly in audit logs.
 */
export const CURRENT_TERMS_VERSION = "2026.05.19";
export const CURRENT_PRIVACY_VERSION = "2026.05.19";
export const CURRENT_GUIDELINES_VERSION = "2026.05.19";

/** Official company identity — used in every legal surface. */
export const COMPANY = {
  legalName: "KILANY (M) SDN BHD",
  brand: "ILWIR SPORTS",
  tagline: "No Ego. Just ILWIR.",
  country: "Malaysia",
  attribution: 'KILANY (M) SDN BHD ("ILWIR", "we", "our", or "us")',
  ownership: "ILWIR SPORTS is owned, operated, and managed by KILANY (M) SDN BHD.",
  // Freeze the year at the published policy date. `new Date().getFullYear()`
  // at module load is a hydration trap if SSR and client disagree across a
  // year boundary, and it is not the document's authored version.
  copyright: "© 2026 KILANY (M) SDN BHD. All rights reserved.",
  sponsors: ["Little Egypt Shop", "MySportsActivitiesClub"] as const,
  emails: {
    support: "support@ilwirsports.app",
    privacy: "privacy@mail.ilwirsports.app",
    legal: "legal@mail.ilwirsports.app",
  },
} as const;

export const LEGAL_DOCS = {
  terms: {
    version: CURRENT_TERMS_VERSION,
    path: "/terms",
    titleKey: "settings.row.terms",
  },
  privacy: {
    version: CURRENT_PRIVACY_VERSION,
    path: "/privacy",
    titleKey: "settings.row.privacyPolicy",
  },
  guidelines: {
    version: CURRENT_GUIDELINES_VERSION,
    path: "/guidelines",
    titleKey: "settings.row.guidelines",
  },
} as const;

export type LegalDocKey = keyof typeof LEGAL_DOCS;
