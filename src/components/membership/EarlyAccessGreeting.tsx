/**
 * EarlyAccessGreeting — one-shot, on-brand toast when a member first
 * opens the store via the early-access drop CTA from /membership/success.
 *
 * Reduced-motion safe (sonner respects), additive, fails silently.
 */
import { useEffect } from "react";
import { toast } from "sonner";
import { Unlock } from "lucide-react";
import { useMembership } from "@/hooks/use-membership";
import { useFeatureFlag } from "@/lib/feature-flags";
import { hasPerk } from "@/lib/membership-perks";
import { usePlaybookStore } from "@/lib/playbook-store";

export function EarlyAccessGreeting() {
  const { tier, isResolved, isError } = useMembership();
  const earlyAccessPromoEnabled = useFeatureFlag("store_early_access_promo").enabled;
  const celebrated = usePlaybookStore((s) => s.drops_celebrated);
  const setCelebrated = usePlaybookStore((s) => s.setDropsCelebrated);
  const markPlay = usePlaybookStore((s) => s.mark);

  useEffect(() => {
    if (!earlyAccessPromoEnabled || typeof window === "undefined") return;
    if (isError || !isResolved || !tier) return;
    if (celebrated) return;
    const flag = window.sessionStorage.getItem("ilwir.drops.celebrate");
    if (flag !== "1") return;
    window.sessionStorage.removeItem("ilwir.drops.celebrate");
    const has72 = hasPerk(tier, "store.earlyAccess72h");
    const has48 = hasPerk(tier, "store.earlyAccess48h");
    if (!has48 && !has72) return;
    const hours = has72 ? 72 : 48;
    setCelebrated();
    markPlay("store.early");
    toast.success(`You're in early 🔓`, {
      description: `${hours}h before everyone. Welcome to the drops.`,
      icon: <Unlock className="h-4 w-4 text-gold" />,
      duration: 4500,
    });
  }, [isResolved, isError, tier, celebrated, setCelebrated, markPlay, earlyAccessPromoEnabled]);

  return null;
}
