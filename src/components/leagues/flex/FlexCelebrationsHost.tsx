/**
 * FlexCelebrationsHost (4a)
 *
 * Mounted once at the app shell. Subscribes to `useFlexCelebrations` and
 * renders a tier-toned `CompletionScene` takeover for:
 *   - "First win — you're on the board"
 *   - "Rating milestone reached" (1600 / 1700 / 1800 / 1900 / 2000)
 *
 * Reduced-motion users get the same scene but `CompletionScene` internally
 * gates its animation, so no extra branching here.
 */
import { Trophy } from "lucide-react";
import { CompletionScene, type CompletionTone } from "@/components/ui/ilwir/CompletionScene";
import { useFlexCelebrations } from "@/hooks/use-flex-celebrations";
import { asDisplayTier, type DisplayTier } from "@/components/identity/AvatarTier";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useMembership } from "@/hooks/use-membership";

function toneForTier(tier: DisplayTier | null): CompletionTone {
  if (tier === "elite") return "violet";
  if (tier === "pro") return "gold";
  if (tier === "plus") return "mixed";
  return "emerald";
}

export function FlexCelebrationsHost() {
  const { event, dismiss } = useFlexCelebrations();
  const membership = useMembership();
  const tier = membership.isResolved ? asDisplayTier(membership.tier) : null;

  if (!event) return null;
  const tone = toneForTier(tier);

  if (event.kind === "rating_milestone") {
    return (
      <CompletionScene
        open
        tone={tone}
        eyebrow="Rating milestone"
        title={`${event.milestone} rating`}
        subtitle={`You crossed ${event.milestone}. Keep stacking results.`}
        icon={DiamondIcon}
        autoCloseMs={4200}
        onDone={dismiss}
      />
    );
  }

  return (
    <CompletionScene
      open
      tone={tone}
      eyebrow="First win"
      title="You're on the board"
      subtitle="First confirmed win of the season. Rating live."
      icon={Trophy}
      autoCloseMs={4200}
      onDone={dismiss}
    />
  );
}
