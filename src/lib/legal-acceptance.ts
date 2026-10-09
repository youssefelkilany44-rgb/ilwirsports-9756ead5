/**
 * Single write path for legal-agreement acceptance on `profiles_private`.
 *
 * Used by LegalConsentGate (existing users re-accepting) AND by email signup
 * (D-057): signup collects acceptance of all three agreements but only stored
 * it in auth user_metadata, so profiles_private kept null versions and the
 * gate re-prompted a user who had just accepted. Both paths now go through
 * `recordLegalAcceptance`, which is idempotent (it writes the same version
 * strings every time).
 */
import { supabase } from "@/integrations/supabase/client";
import {
  CURRENT_GUIDELINES_VERSION,
  CURRENT_PRIVACY_VERSION,
  CURRENT_TERMS_VERSION,
} from "@/lib/legal-versions";

export type LegalDocs = { terms: boolean; privacy: boolean; guidelines: boolean };
export type LegalAuditContext = {
  ip: string | null;
  region: string | null;
  language: string | null;
  device: string | null;
};

export function buildLegalAcceptancePatch(
  docs: LegalDocs,
  ctx: LegalAuditContext,
  acceptedAt: string,
): Record<string, string | null> {
  const patch: Record<string, string | null> = {
    legal_accepted_ip: ctx.ip,
    legal_accepted_region: ctx.region,
    legal_accepted_language: ctx.language,
    legal_accepted_device: ctx.device,
  };
  if (docs.terms) {
    patch.terms_version_accepted = CURRENT_TERMS_VERSION;
    patch.terms_accepted_at = acceptedAt;
  }
  if (docs.privacy) {
    patch.privacy_version_accepted = CURRENT_PRIVACY_VERSION;
    patch.privacy_accepted_at = acceptedAt;
  }
  if (docs.guidelines) {
    patch.guidelines_version_accepted = CURRENT_GUIDELINES_VERSION;
    patch.guidelines_accepted_at = acceptedAt;
  }
  return patch;
}

export async function recordLegalAcceptance(
  userId: string,
  docs: LegalDocs,
  ctx: LegalAuditContext,
  acceptedAt: string = new Date().toISOString(),
): Promise<{ error: { message: string } | null }> {
  const { error } = await supabase
    .from("profiles_private")
    .update(buildLegalAcceptancePatch(docs, ctx, acceptedAt) as never)
    .eq("id", userId);
  return { error: error ? { message: error.message } : null };
}

/**
 * What the user accepted on the signup form, read back from the metadata that
 * `supabase.auth.signUp` stored. Only a version equal to the CURRENT one
 * counts — an older signup must still re-accept a changed policy.
 */
export function signupAcceptance(meta: Record<string, unknown> | null | undefined): {
  docs: LegalDocs;
  acceptedAt: string;
  ctx: LegalAuditContext;
} | null {
  if (!meta) return null;
  const docs: LegalDocs = {
    terms: meta.terms_version_accepted === CURRENT_TERMS_VERSION,
    privacy: meta.privacy_version_accepted === CURRENT_PRIVACY_VERSION,
    guidelines: meta.guidelines_version_accepted === CURRENT_GUIDELINES_VERSION,
  };
  if (!docs.terms && !docs.privacy && !docs.guidelines) return null;
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  return {
    docs,
    acceptedAt: str(meta.terms_accepted_at) ?? new Date().toISOString(),
    ctx: {
      ip: null,
      region: str(meta.legal_accepted_region),
      language: str(meta.legal_accepted_language),
      device: str(meta.legal_accepted_device),
    },
  };
}
