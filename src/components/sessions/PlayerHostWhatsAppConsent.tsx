/**
 * Spec 034 — per-session, player-controlled disclosure to the session host.
 * Never reuse the platform's review-link WhatsApp opt-in as host consent.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, ShieldCheck, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import {
  getMyHostWhatsAppConsent,
  setMyHostWhatsAppConsent,
} from "@/lib/session-host-whatsapp.functions";

export function PlayerHostWhatsAppConsent({ sessionId }: { sessionId: string }) {
  const read = useServerFn(getMyHostWhatsAppConsent);
  const update = useServerFn(setMyHostWhatsAppConsent);
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const queryKey = ["session-host-whatsapp-consent", sessionId];
  const { data, isLoading, isError } = useQuery({
    queryKey,
    queryFn: () => read({ data: { session_id: sessionId } }),
    retry: false,
    staleTime: 20_000,
  });

  const change = async (next: boolean) => {
    if (saving || !data?.available || !data.eligible) return;
    setSaving(true);
    try {
      await update({ data: { session_id: sessionId, opted_in: next } });
      await qc.invalidateQueries({ queryKey });
      toast.success(next ? "Host WhatsApp contact enabled for this session" : "Host WhatsApp contact turned off");
    } catch (error: any) {
      toast.error(error?.message ?? "Couldn't save your contact preference");
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <div className="mt-3 rounded-xl border border-border/70 p-3 text-xs text-mist">Checking WhatsApp contact setting…</div>;
  if (isError || !data?.available) {
    return <p className="mt-3 text-xs text-mist" role="status">Host WhatsApp contact is unavailable for now. You can still use private session chat.</p>;
  }
  if (!data.eligible) return null;

  const enabled = data.opted_in === true;
  return (
    <section aria-label="Host WhatsApp contact consent" className="mt-3 rounded-2xl border border-emerald-core/30 bg-card/70 p-4">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-core/10 text-emerald-glow"><MessageCircle className="h-5 w-5" aria-hidden /></div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-pearl">Allow this host to WhatsApp me</h3>
          <p className="mt-1 text-xs leading-relaxed text-mist">
            Optional. When on, only the host of this session can open WhatsApp using your verified phone number for session coordination or payment questions. Your number is not shown on the lineup, other player profiles or public pages. Turn it off any time.
          </p>
          {!data.phone_verified && (
            <a href="/settings/phone" className="mt-2 inline-flex min-h-11 items-center gap-1 text-xs font-bold text-emerald-glow underline">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Verify your phone to enable
            </a>
          )}
        </div>
        <label className="inline-flex min-h-11 shrink-0 items-center gap-2">
          <span className="sr-only">Allow this session host to contact me on WhatsApp</span>
          <Switch
            checked={enabled}
            onCheckedChange={(next) => { void change(next); }}
            disabled={saving || (!data.phone_verified && !enabled)}
            aria-label="Allow this session host to contact me on WhatsApp"
          />
        </label>
      </div>
      <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-glow">
        <ShieldCheck className="h-4 w-4" aria-hidden />
        {enabled ? "Enabled only for this host · revoke any time" : "Off — your phone remains private"}
      </div>
    </section>
  );
}
