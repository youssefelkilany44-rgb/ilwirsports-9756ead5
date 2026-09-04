/**
 * MEM-5 — Inline host-limit nudge for /sessions/new.
 *
 * Shows a soft banner when the current user is at the FREE host limit
 * (server still fail-CLOSED re-checks on createSession). Members with
 * host.unlimited see nothing. Unavailable membership status renders nothing
 * rather than claiming the viewer is on Free.
 */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Crown } from "lucide-react";
import { useAuthReady } from "@/hooks/use-user-id";
import { getHostLimitStatus } from "@/lib/membership-gates.functions";
import { useFeatureFlag } from "@/lib/feature-flags";

export function HostLimitNudge() {
  const { user, isReady } = useAuthReady();
  const fetchFn = useServerFn(getHostLimitStatus);
  const memFlag = useFeatureFlag("memberships");
  const flagOn = (memFlag as any)?.enabled ?? false;

  const { data } = useQuery({
    queryKey: ["host-limit-status", user?.id ?? null],
    queryFn: async () => {
      try {
        return await fetchFn();
      } catch {
        return null;
      }
    },
    enabled: isReady && !!user?.id,
    staleTime: 30_000,
  });

  if (!data || data.unlimited || !data.atLimit) return null;

  return (
    <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-[12px] font-medium text-amber-50">
      <span className="leading-snug">
        <Crown className="mr-1 inline h-3.5 w-3.5" />
        You have {data.active} of {data.max} free hosted sessions.{" "}
        <strong>ILWIR+ hosts unlimited.</strong>
      </span>
      {flagOn ? (
        <Link
          to={"/membership" as never}
          className="shrink-0 rounded-full bg-gold px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-onyx hover:bg-gold/90"
        >
          Upgrade
        </Link>
      ) : (
        <span className="text-[10px] uppercase tracking-wide opacity-70">Coming soon</span>
      )}
    </div>
  );
}
