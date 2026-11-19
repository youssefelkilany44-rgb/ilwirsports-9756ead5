/**
 * Spec036 R220 — host-authored public match recap validation.
 * AI does not write host notes, and these notes are never automatically
 * published to Google: recap/session-story SEO gates remain independent.
 */
export type HostRecapValidation =
  | { ok: true; text: string | null; words: number }
  | { ok: false; reason: "empty" | "too_short" | "too_long" | "personal_contact" | "html_markup" | "no_public_consent" };

export function hostRecapWordCount(value: string): number {
  return value.trim().split(/\s+/u).filter(Boolean).length;
}

export function validateHostRecap(
  raw: string, publicConsent: boolean, retract = false,
): HostRecapValidation {
  if (!publicConsent) return {ok:false,reason:"no_public_consent"};
  if (retract) return {ok:true,text:null,words:0};
  const text = raw.replace(/\r\n?/g,"\n").trim();
  if (!text) return {ok:false,reason:"empty"};
  if (text.length>3600) return {ok:false,reason:"too_long"};
  const words = hostRecapWordCount(text);
  if (words<25) return {ok:false,reason:"too_short"};
  if (/\b[^\s@]+@[^\s@]+\.[^\s@]+\b/u.test(text) ||
      /(?:\+?\d[\s().-]?){9,16}/u.test(text)) return {ok:false,reason:"personal_contact"};
  if (/<\s*\/?\s*[a-z][^>]*>/iu.test(text) || /\bjavascript:/iu.test(text)) {
    return {ok:false,reason:"html_markup"};
  }
  return {ok:true,text,words};
}

export function hostRecapEditAllowed(
  session: {host_id?: unknown;visibility?: unknown;status?: unknown;end_at?: unknown},
  userId: string, now: Date,
): {ok:true}|{ok:false;reason:"not_host"|"not_public"|"cancelled"|"not_ended"} {
  if (!userId || session.host_id!==userId) return {ok:false,reason:"not_host"};
  if (session.visibility!=="public") return {ok:false,reason:"not_public"};
  if (session.status==="cancelled") return {ok:false,reason:"cancelled"};
  const end = typeof session.end_at==="string"?Date.parse(session.end_at):NaN;
  if (!Number.isFinite(end)||!Number.isFinite(now.getTime())||end>now.getTime()) {
    return {ok:false,reason:"not_ended"};
  }
  return {ok:true};
}
