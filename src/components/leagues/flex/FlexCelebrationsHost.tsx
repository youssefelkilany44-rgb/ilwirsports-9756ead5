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
import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
import { CompletionScene, type CompletionTone } from "@/components/ui/ilwir/CompletionScene";
import { useFlexCelebrations } from "@/hooks/use-flex-celebrations";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { asDisplayTier, type DisplayTier } from "@/components/identity/AvatarTier";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

function toneForTier(tier: DisplayTier): CompletionTone {
  if (tier === "elite") return "violet";
  if (tier === "pro") return "gold";
  if (tier === "plus") return "mixed";
  return "emerald";
}

export function FlexCelebrationsHost() {
  const { user } = useAuth();
  const { event, dismiss } = useFlexCelebrations();
  const [tier, setTier] = useState<DisplayTier>("free");

  useEffect(() => {
    let alive = true;
    if (!user?.id) return;
    (async () => {
      const { data } = await supabase
        .from("profiles")
        .select("display_tier")
        .eq("id", user.id)
        .maybeSingle();
      if (alive && data) setTier(asDisplayTier(data.display_tier));
    })();
    return () => {
      alive = false;
    };
  }, [user?.id]);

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
