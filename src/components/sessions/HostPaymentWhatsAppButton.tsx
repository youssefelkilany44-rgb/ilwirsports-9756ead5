/**
 * Host-only payment-console WhatsApp contact. Resolve permission on click;
 * never include private phone numbers in the payments list or cache.
 */
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, ExternalLink, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { getHostPlayerWhatsAppContact } from "@/lib/session-host-whatsapp.functions";
import { buildHostWhatsAppLink } from "@/lib/session-host-whatsapp-links";

export function HostPaymentWhatsAppButton({
  sessionId, participantUserId, playerName, sessionTitle, publicJoinSlug, onOpenThread,
}: {
  sessionId: string;
  participantUserId: string;
  playerName: string;
  sessionTitle: string;
  publicJoinSlug?: string | null;
  onOpenThread: () => void;
}) {
  const lookup = useServerFn(getHostPlayerWhatsAppContact);
  const [loading, setLoading] = useState(false);
  const [readyUrl, setReadyUrl] = useState<string | null>(null);
  const check = async () => {
    if (loading) return;
    setReadyUrl(null);
    setLoading(true);
    try {
      const result = await lookup({
        data: { session_id: sessionId, participant_user_id: participantUserId },
      });
      if (result.ok && "phone_e164" in result) {
        const link = buildHostWhatsAppLink(result.phone_e164, playerName, sessionTitle, sessionId, publicJoinSlug);
        if (!link) throw new Error("No valid WhatsApp number.");
        setReadyUrl(link);
        return;
      }
      if (result.reason === "not_opted_in") {
        toast.info("Player has not shared WhatsApp contact", {
          description: "Ask them in private Chat to turn on 'Allow this host to WhatsApp me' in the session.",
        });
      } else if (result.reason === "phone_unverified") {
        toast.info("Player's phone is not verified", { description: "Continue in the private session Chat." });
      } else {
        toast.info("WhatsApp contact unavailable", { description: "Continue in private session Chat." });
      }
      onOpenThread();
    } catch (error: any) {
      toast.error("Couldn't open WhatsApp contact", {
        description: error?.message ?? "Use the private session Chat for now.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => { void check(); }}
        disabled={loading}
        className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-400/10 px-3 text-[11px] font-bold uppercase tracking-[0.1em] text-emerald-200 transition hover:bg-emerald-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200 disabled:opacity-50"
        aria-label={"Contact " + playerName + " on WhatsApp"}
        title="Opens only when this player opted in for this session"
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MessageCircle className="h-4 w-4" aria-hidden />}
        WhatsApp
      </button>
      {readyUrl && (
        <div role="status" className="flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-[#0b241b] p-1">
          <a
            href={readyUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setReadyUrl(null)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-emerald-400 px-3 text-xs font-black text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <ExternalLink className="h-4 w-4" aria-hidden /> Open WhatsApp
          </a>
          <button type="button" onClick={() => setReadyUrl(null)} aria-label="Cancel WhatsApp contact" className="grid h-11 w-11 place-items-center rounded-lg text-emerald-100 focus-visible:ring-2 focus-visible:ring-emerald-200"><X className="h-4 w-4" aria-hidden /></button>
        </div>
      )}
    </div>
  );
}
