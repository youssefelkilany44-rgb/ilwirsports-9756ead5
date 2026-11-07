/**
 * Saved phone enables host contact for session coordination without an extra
 * opt-in step. A player may explicitly disable it for this session any time.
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
      toast.success(next ? "Host WhatsApp contact available" : "Direct host WhatsApp contact disabled");
    } catch (error: any) {
      toast.error(error?.message ?? "Couldn't save your contact preference");
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <div className="mt-3 rounded-xl border border-border/70 p-3 text-xs text-mist">Checking host contact preference…</div>;
  if (isError || !data?.available) {
    return <p className="mt-3 text-xs text-mist" role="status">Host contact preference is unavailable for now. You can still use private session chat.</p>;
  }
  if (!data.eligible) return null;

  const enabled = data.opted_in === true;
  return (
    <section aria-label="Session host WhatsApp contact preference" className="mt-3 rounded-2xl border border-emerald-core/30 bg-card/70 p-4">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-core/10 text-emerald-glow"><MessageCircle className="h-5 w-5" aria-hidden /></div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-pearl">WhatsApp contact from your session host</h3>
          <p className="mt-1 text-xs leading-relaxed text-mist">
            When a valid phone number is saved in your profile, this session's host can open a WhatsApp chat to coordinate the match or discuss payment. No extra opt-in is needed. Other players cannot see your number, and you can disable direct host contact below.
          </p>
          {!data.phone_saved && (
            <a href="/settings/phone" className="mt-2 inline-flex min-h-11 items-center gap-1 text-xs font-bold text-emerald-glow underline">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Add a phone number
            </a>
          )}
        </div>
        <label className="inline-flex min-h-11 shrink-0 items-center gap-2">
          <span className="sr-only">Disable WhatsApp contact from this session host</span>
          <Switch
            checked={!enabled && data.phone_saved}
            onCheckedChange={(blocked) => { void change(!blocked); }}
            disabled={saving || !data.phone_saved}
            aria-label="Disable WhatsApp contact from this session host"
          />
        </label>
      </div>
      <div className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-glow">
        <ShieldCheck className="h-4 w-4" aria-hidden />
        {!data.phone_saved ? "Add a number in your profile to allow host contact" : enabled ? "Saved phone available only to the session host · switch on above to disable" : "Direct host WhatsApp contact disabled for this session"}
      </div>
    </section>
  );
}
