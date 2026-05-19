/**
 * Central legal version registry.
 *
 * Bump these strings whenever the published Terms or Privacy Policy text
 * materially changes. `LegalConsentGate` compares them against the values
 * stored in `profiles_private.{terms,privacy}_version_accepted` and prompts
 * the user to re-accept when they differ.
 *
 * Versions are short calendar tags ("YYYY.MM.DD") so they sort lexically and
 * read clearly in audit logs.
 */
export const CURRENT_TERMS_VERSION = "2026.05.19";
export const CURRENT_PRIVACY_VERSION = "2026.05.19";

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
} as const;

export type LegalDocKey = keyof typeof LEGAL_DOCS;
