import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildHostWhatsAppLink } from "@/lib/session-host-whatsapp-links";
const read = (path: string) => readFileSync(path, "utf8");

describe("Spec 034 host WhatsApp contact — saved number and scoped security", () => {
  it("uses official wa.me form with international number and editable prefill", () => {
    const url = buildHostWhatsAppLink("+60123456789", "Alex", "Football Saturday", "c4801cab-5a6b-4475-9a3d-f5800b230cfd");
    expect(url).toMatch(/^https:\/\/wa\.me\/60123456789\?text=/);
    expect(decodeURIComponent(url!.split("text=")[1])).toContain("Assalamu alaikum Alex");
    expect(decodeURIComponent(url!.split("text=")[1])).toContain("I'm hosting *Football Saturday*");
    expect(url).not.toContain("sendMessage");
    const publicUrl = buildHostWhatsAppLink(
      "+60123456789", "Alex", "Football Saturday",
      "c4801cab-5a6b-4475-9a3d-f5800b230cfd",
      "fun-under-the-sun-11vs11-social-football",
    );
    expect(decodeURIComponent(publicUrl!.split("text=")[1]))
      .toContain("https://ilwirsports.app/join/fun-under-the-sun-11vs11-social-football");
    const unsafeSlug = buildHostWhatsAppLink(
      "+60123456789", "Alex", "Football Saturday",
      "c4801cab-5a6b-4475-9a3d-f5800b230cfd",
      "javascript:evil",
    );
    expect(decodeURIComponent(unsafeSlug!.split("text=")[1]))
      .toContain("https://ilwirsports.app/sessions/c4801cab-5a6b-4475-9a3d-f5800b230cfd");
    expect(decodeURIComponent(unsafeSlug!.split("text=")[1])).not.toContain("javascript:evil");
    const message = decodeURIComponent(url!.split("text=")[1]);
    expect(message).toContain("https://ilwirsports.app/sessions/c4801cab-5a6b-4475-9a3d-f5800b230cfd");
    expect(message).toContain("Iman • Leadership • Workrate • Ikhlas • Respect");
    expect(message).toContain("May Allah grant everyone a safe, fair and enjoyable match");
    expect(message).toContain("Play with purpose. Lead with respect.");
  });
  it("rejects malformed phone values and strips control characters from the draft", () => {
    for (const v of ["", "0123456789", "+600", "+60abc", "+60-123", "++60123456789"]) {
      expect(buildHostWhatsAppLink(v, "Player", "Match", "c4801cab-5a6b-4475-9a3d-f5800b230cfd")).toBeNull();
    }
    const text = decodeURIComponent(buildHostWhatsAppLink("+60123456789", "Alex\r\nBob", "Match\nLah", "c4801cab-5a6b-4475-9a3d-f5800b230cfd")!.split("text=")[1]);
    expect(text).not.toContain("Alex\r\nBob");
    expect(text).toContain("Alex Bob");
    expect(text).toContain("Match Lah");
    expect(buildHostWhatsAppLink("+60123456789", "Alex", "Match", "not-a-uuid")).toBeNull();
  });
  it("uses saved profile phone without a new opt-in, while enforcing host, player and explicit opt-out boundaries", () => {
    const src = read("src/lib/session-host-whatsapp.functions.ts");
    expect(src).toContain('session_host_whatsapp_consents');
    expect(src).toContain('getHostPlayerWhatsAppContact');
    expect(src).toContain("session.host_id !== hostId");
    expect(src).toContain('select("phone")');
    expect(src).toContain("row?.opted_in !== false");
    expect(src).toContain("preference?.opted_in === false");
    expect(src).toContain("getSavedPhone(data.participant_user_id)");
    expect(src).not.toContain("phone_verified_at");
    expect(src).toContain("validParticipant(participant)");
    expect(src).toContain("session_host_whatsapp_contact_audit");
    expect(src.indexOf("if (auditError)")).toBeLessThan(src.indexOf('return { ok: true as const, phone_e164: phone }'));
    expect(src).not.toContain('whatsapp_preferences');
  });
  it("service-only RLS keeps consent and contact access logs private", () => {
    const sql = read("supabase/migrations/20261108060000_session_host_whatsapp_consent.sql");
    expect(sql).toContain("SET LOCAL lock_timeout = '8s'");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("host_user_id uuid NOT NULL REFERENCES auth.users");
    expect(sql).toContain("REVOKE ALL ON public.session_host_whatsapp_consents FROM PUBLIC, anon, authenticated");
    expect(sql).toContain("REVOKE ALL ON public.session_host_whatsapp_contact_audit FROM PUBLIC, anon, authenticated");
    expect(sql).not.toContain("GRANT SELECT ON public.profiles TO authenticated");
    expect(sql).not.toContain("ALTER TABLE public.session_participants");
  });
  it("does not leak phone data from payment list; only a host click gets a contact URL", () => {
    const payments = read("src/lib/payments-flow.functions.ts");
    const start = payments.indexOf("export const listSessionPayments");
    const end = payments.indexOf("/** Generate an AI-polished", start);
    expect(payments.slice(start, end)).not.toMatch(/\.select\(".*phone/);
    const button = read("src/components/sessions/HostPaymentWhatsAppButton.tsx");
    expect(button).toContain("getHostPlayerWhatsAppContact");
    expect(button).toContain("window.location.assign(link)");
    expect(button).not.toContain("setReadyUrl(");
    expect(button).toContain("onOpenThread()");
    const player = read("src/components/sessions/PlayerHostWhatsAppConsent.tsx");
    expect(player).toContain("checked={!enabled && data.phone_saved}");
    expect(player).toContain("disabled={saving || !data.phone_saved}");
    expect(player).toContain("<Switch");
    expect(player).toContain("onCheckedChange={(blocked) => { void change(!blocked); }}");
    expect(player).toContain("No extra opt-in is needed");
  });
});
