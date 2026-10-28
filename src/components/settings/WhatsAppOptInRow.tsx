/**
 * 026 T051 — WhatsApp session-link opt-in.
 *
 * The row reads and writes its own state, so mounting it in Settings changes
 * nothing else on that page. Three rules it enforces:
 *
 *   1. Off unless the player turns it on. An absent row means no consent, and
 *      the switch shows off — never a default-on guess.
 *   2. Unavailable until the phone number is verified. We will only message a
 *      number we know belongs to the player, so the switch is disabled and the
 *      row offers the verification step instead of a dead toggle.
 *   3. A failed write reverts the switch. The player never sees "on" for a
 *      preference the database did not store.
 *
 * Nothing here sends a message: the sender is gated server-side by
 * `whatsappReviewLinksEnabled()` and the connector, both off by default.
 */
import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/hooks/use-user-id";

type LoadState = "loading" | "ready" | "error";

export const WHATSAPP_OPT_IN_LABEL = "Send session links on WhatsApp";

export function WhatsAppOptInRow() {
  const userId = useUserId() ?? null;
  const [optedIn, setOptedIn] = useState(false);
  const [phoneVerified, setPhoneVerified] = useState(false);
  const [load, setLoad] = useState<LoadState>("loading");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const [pref, profile] = await Promise.all([
        supabase
          .from("whatsapp_preferences")
          .select("opted_in")
          .eq("user_id", userId)
          .maybeSingle(),
        supabase.from("profiles").select("phone_verified_at").eq("id", userId).maybeSingle(),
      ]);
      if (cancelled) return;
      if (pref.error || profile.error) {
        setLoad("error");
        return;
      }
      setOptedIn(!!(pref.data as { opted_in?: boolean } | null)?.opted_in);
      setPhoneVerified(
        !!(profile.data as { phone_verified_at?: string | null } | null)?.phone_verified_at,
      );
      setLoad("ready");
    })();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const onToggle = async (next: boolean) => {
    if (!userId || !phoneVerified) return;
    const prev = optedIn;
    setOptedIn(next);
    setSaving(true);
    const { error } = await supabase
      .from("whatsapp_preferences")
      .upsert({ user_id: userId, opted_in: next } as never, { onConflict: "user_id" });
    setSaving(false);
    if (error) {
      setOptedIn(prev);
      toast.error("Couldn't save your WhatsApp choice");
      return;
    }
    toast.success(next ? "WhatsApp links on" : "WhatsApp links off");
  };

  const hint =
    load === "loading"
      ? "Checking your phone number…"
      : load === "error"
        ? "We couldn't load this setting. Reopen this page to try again."
        : !phoneVerified
          ? "Verify your phone number first — we only message a number we know is yours."
          : "One review link after a session you attended, and nothing else. Off unless you turn it on.";

  return (
    <div className="flex items-start justify-between gap-3 px-5 py-4" data-testid="whatsapp-opt-in">
      <div className="flex-1">
        <p className="text-sm font-semibold text-pearl">{WHATSAPP_OPT_IN_LABEL}</p>
        <p className="mt-1 text-[11px] text-mist">{hint}</p>
        {load === "ready" && !phoneVerified ? (
          <a
            href="/onboarding?section=phone"
            className="mt-2 inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-background/40 px-3 text-[11px] font-semibold text-pearl transition-colors hover:border-emerald-core/60 focus-visible:ring-2 focus-visible:ring-pearl focus-visible:outline-none"
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-glow" aria-hidden />
            Verify your phone
          </a>
        ) : null}
      </div>
      <Switch
        checked={optedIn}
        onCheckedChange={(v) => void onToggle(v)}
        disabled={load !== "ready" || !phoneVerified || saving}
        aria-label={WHATSAPP_OPT_IN_LABEL}
      />
    </div>
  );
}
