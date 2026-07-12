/**
 * Step 19 — Standings rank-up takeover.
 * Reuses CompletionScene with a tier-toned celebration when the current user's
 * team moves UP in the standings. One-shot (parent owns lastRank state).
 */
import { useEffect, useRef, useState } from "react";
import { Trophy } from "lucide-react";
import { CompletionScene, type CompletionTone } from "@/components/ui/ilwir/CompletionScene";
import type { DisplayTier } from "@/components/identity/AvatarTier";

const TIER_TONE: Record<DisplayTier, CompletionTone> = {
  free: "emerald",
  plus: "emerald",
  pro: "mixed",
  elite: "gold",
};

export function StandingsRankUp({
  fromRank,
  toRank,
  teamName,
  tier = "free",
  onDone,
}: {
  fromRank: number | null;
  toRank: number | null;
  teamName: string;
  tier?: DisplayTier;
  onDone?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const firedRef = useRef<string | null>(null);

  useEffect(() => {
    if (fromRank == null || toRank == null) return;
    if (toRank >= fromRank) return; // only celebrate moves UP
    const key = `${fromRank}->${toRank}`;
    if (firedRef.current === key) return;
    firedRef.current = key;
    setOpen(true);
  }, [fromRank, toRank]);

  return (
    <CompletionScene
      open={open}
      tone={TIER_TONE[tier]}
      eyebrow="Standings"
      title={`#${toRank ?? "—"} · Climbing`}
      subtitle={
        fromRank && toRank
          ? `${teamName} moved up ${fromRank - toRank} ${fromRank - toRank === 1 ? "spot" : "spots"}.`
          : teamName
      }
      icon={Trophy}
      autoCloseMs={2800}
      onDone={() => {
        setOpen(false);
        onDone?.();
      }}
    />
  );
}
