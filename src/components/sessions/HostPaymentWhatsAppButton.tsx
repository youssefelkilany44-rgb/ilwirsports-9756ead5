/**
 * Host-only payment-console WhatsApp contact. Resolve saved phone on click;
 * never include private phone numbers in the payments list or cache.
 */
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Loader2 } from "lucide-react";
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
  const check = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const result = await lookup({
        data: { session_id: sessionId, participant_user_id: participantUserId },
      });
      if (result.ok && "phone_e164" in result) {
        const link = buildHostWhatsAppLink(result.phone_e164, playerName, sessionTitle, sessionId, publicJoinSlug);
        if (!link) throw new Error("No valid WhatsApp number.");
        // One tap, one permission check, then a direct WhatsApp universal link.
        // Navigating the current tab avoids browser popup blockers after the
        // async server check and never sends the draft automatically.
        window.location.assign(link);
        return;
      }
      if (result.reason === "contact_disabled") {
        toast.info("Player has disabled direct WhatsApp contact", {
          description: "Continue in the private session Chat.",
        });
      } else if (result.reason === "phone_missing") {
        toast.info("No usable saved phone number", { description: "Ask the player to save their number in their profile, or use private Chat." });
      } else {
        toast.info("WhatsApp contact unavailable", { description: "Continue in private session Chat." });
      }
      onOpenThread();
    } catch (error: any) {
      toast.error("Couldn't open WhatsApp contact", {
        description: error?.message ?? "Use the private session Chat for now.",
      });
      onOpenThread();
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
        title="Open WhatsApp using this player's saved number for session coordination"
      >
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MessageCircle className="h-4 w-4" aria-hidden />}
        WhatsApp
      </button>

    </div>
  );
}
