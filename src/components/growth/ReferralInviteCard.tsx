import { Check, Copy, Share2, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { buildReferralInviteUrl } from "@/lib/referral-link";

type Props = {
  userId: string;
  displayName: string;
};

export function ReferralInviteCard({ userId, displayName }: Props) {
  const [copied, setCopied] = useState(false);
  const referralUrl = buildReferralInviteUrl(userId);

  if (!referralUrl) return null;

  const url: string = referralUrl;

  const message = `Join me on ILWIR SPORTS. Create your player profile and we will build the squad together.`;

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Invite link copied");
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      toast.error("Couldn't copy the invite link. Try sharing instead.");
    }
  }

  async function shareInvite() {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Join ILWIR SPORTS", text: message, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copyInvite();
  }

  return (
    <section className="mx-5 mt-4 overflow-hidden rounded-2xl border border-gold/35 bg-[linear-gradient(135deg,color-mix(in_oklab,var(--gold)_13%,transparent),color-mix(in_oklab,var(--emerald-core)_14%,transparent))] p-4 shadow-[0_16px_36px_color-mix(in_oklab,var(--gold)_10%,transparent)]">
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-gold/40 bg-gold/15 text-gold">
          <Users className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[11px] font-bold uppercase tracking-[0.2em] text-gold">
            Invite your squad
          </p>
          <h2 className="mt-1 text-[16px] font-semibold text-pearl">Bring a teammate to ILWIR</h2>
          <p className="mt-1 text-[12px] leading-5 text-mist">
            Share your personal link. A new player can create their account from it.
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void shareInvite()}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-core px-4 text-[12px] font-bold text-onyx transition hover:bg-emerald-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          aria-label={`Share ${displayName}'s ILWIR invite link`}
        >
          <Share2 className="h-4 w-4" aria-hidden="true" />
          Share invite
        </button>
        <button
          type="button"
          onClick={() => void copyInvite()}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card/70 px-4 text-[12px] font-semibold text-pearl transition hover:border-gold/45 hover:text-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          aria-label="Copy your ILWIR invite link"
        >
          {copied ? (
            <Check className="h-4 w-4 text-emerald-glow" aria-hidden="true" />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )}
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
    </section>
  );
}
