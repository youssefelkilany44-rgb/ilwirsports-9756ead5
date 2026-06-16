/**
 * MEM-7 — Renewal lifecycle banner.
 *
 * - past_due → red banner with "Update payment" CTA (re-runs HitPay checkout)
 * - active + cancel_at_period_end=true and <14d to period_end → amber "Renews stops on …"
 * - active + period_end within 3d (and auto-renew on) → soft "Renews in N days · {price}"
 * - first activation: one-shot toast (reduced-motion gated via prefers-reduced-motion).
 *
 * Mounted once in __root.tsx. Fail-OPEN: renders null on any error.
 */
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useAuthReady } from "@/hooks/use-user-id";
import { getMyMembershipDetail } from "@/lib/membership-admin.functions";
import { startMembershipCheckout } from "@/lib/membership-billing.functions";
import { TIER_LABEL, type MembershipTier } from "@/lib/membership-perks";

const SEEN_KEY = "ilwir.mem.activation.seen.v1";

function daysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const diffMs = new Date(iso).getTime() - Date.now();
  return Math.ceil(diffMs / 86_400_000);
}

export function MembershipBanner() {
  const { user, isReady } = useAuthReady();
  const fetchFn = useServerFn(getMyMembershipDetail);
  const checkoutFn = useServerFn(startMembershipCheckout);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  const { data } = useQuery({
    queryKey: ["my-membership-detail", user?.id ?? null],
    queryFn: async () => {
      try {
        return await fetchFn();
      } catch {
        return null;
      }
    },
    enabled: isReady && !!user?.id,
    staleTime: 60_000,
  });

  // One-shot celebration on first time we see active row
  useEffect(() => {
    if (!data || data.status !== "active" || !data.tier) return;
    try {
      const seenRaw = localStorage.getItem(SEEN_KEY);
      const seen: Record<string, string> = seenRaw ? JSON.parse(seenRaw) : {};
      const key = `${data.id}`;
      if (seen[key]) return;
      seen[key] = new Date().toISOString();
      localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
      toast.success(`Welcome to ${TIER_LABEL[data.tier as MembershipTier]} 🎉`, {
        description: reduced
          ? "Your membership is active."
          : "Your features are unlocked across the app.",
        duration: 5000,
      });
    } catch {
      /* fail silently */
    }
  }, [data]);

  const banner = useMemo(() => {
    if (!data) return null;
    const tier = data.tier as MembershipTier | undefined;
    if (!tier || tier === "free") return null;
    const label = TIER_LABEL[tier];

    if (data.status === "past_due") {
      return {
        kind: "past_due" as const,
        text: `${label} renewal failed — update payment to keep your features.`,
        cta: "Update payment",
      };
    }
    const d = daysUntil(data.period_end);
    if (data.status === "active" && data.cancel_at_period_end && d !== null && d <= 14 && d >= 0) {
      return {
        kind: "ending" as const,
        text: `${label} ends in ${d} day${d === 1 ? "" : "s"}. Re-enable auto-renew anytime.`,
        cta: "Manage",
      };
    }
    if (data.status === "active" && !data.cancel_at_period_end && d !== null && d <= 3 && d >= 0) {
      return {
        kind: "renews" as const,
        text: `${label} renews in ${d} day${d === 1 ? "" : "s"}.`,
        cta: null,
      };
    }
    return null;
  }, [data]);

  if (!banner) return null;

  const tone =
    banner.kind === "past_due"
      ? "border-rose-400/40 bg-rose-500/10 text-rose-50"
      : banner.kind === "ending"
        ? "border-amber-400/40 bg-amber-500/10 text-amber-50"
        : "border-emerald-400/40 bg-emerald-500/10 text-emerald-50";

  const onCta = async () => {
    if (!banner.cta) return;
    if (banner.kind === "past_due" && data?.tier && data.tier !== "free") {
      setBusy(true);
      try {
        const r = await checkoutFn({
          data: { tier: data.tier as "plus" | "pro" | "elite", cycle: "monthly" },
        });
        if (!r?.url) throw new Error("Checkout couldn't start — please try again");
        window.location.href = r.url;
      } catch (e: any) {
        toast.error(e?.message ?? "Could not start checkout");
      } finally {
        setBusy(false);
      }
      return;
    }
    navigate({ to: "/membership/billing" as never });
  };

  return (
    <div
      className={`mx-3 mb-2 mt-2 flex items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-[12px] font-medium ${tone}`}
      role="status"
    >
      <span className="leading-snug">{banner.text}</span>
      {banner.cta ? (
        <button
          onClick={onCta}
          disabled={busy}
          className="shrink-0 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wide hover:bg-white/20 disabled:opacity-60"
        >
          {busy ? "…" : banner.cta}
        </button>
      ) : null}
    </div>
  );
}
