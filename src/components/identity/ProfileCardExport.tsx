/**
 * ProfileCardExport — entry button that opens the premium PNG card export
 * sheet. Replaces the old SVG-fetch flow (SVG previews failed on WhatsApp
 * and most native shares).
 *
 * Call sites today only render this for the viewer's own profile
 * (gated on `profile.mutual.is_self`), so we resolve the target userId
 * from the auth context. The sheet itself can render any user, but
 * full radar/streak data is self-only by RLS.
 */
import { useState } from "react";
import { Share2 } from "lucide-react";
import { useUserId } from "@/hooks/use-user-id";
import { PlayerCardExportSheet } from "@/components/identity/PlayerCardExportSheet";
import { usePlaybookStore } from "@/lib/playbook-store";

type Props = {
  handle: string;
  displayName: string;
  /** Optional explicit userId — falls back to the signed-in viewer. */
  userId?: string;
};

export function ProfileCardExport({ handle, displayName, userId }: Props) {
  const viewerId = useUserId();
  const targetId = userId ?? viewerId;
  const [open, setOpen] = useState(false);
  const markPlay = usePlaybookStore((s) => s.mark);

  if (!targetId) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          markPlay("card.share");
          setOpen(true);
        }}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-gold/40 bg-gradient-to-r from-gold/15 to-gold/5 px-3 py-2.5 font-display text-[11px] font-bold uppercase tracking-[0.2em] text-gold transition active:scale-[0.98]"
      >
        <Share2 className="h-3.5 w-3.5" />
        Share Player Card
      </button>
      <PlayerCardExportSheet
        open={open}
        onOpenChange={setOpen}
        userId={targetId}
        handle={handle}
        displayName={displayName}
      />
    </>
  );
}
