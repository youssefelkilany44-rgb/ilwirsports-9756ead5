/**
 * MEM-5 + R163 — Luxury Host Quota & ILWIR+ Upgrade Card.
 *
 * Visible for Free hosts at 0/2, 1/2, and 2/2+ active sessions across /sessions/new,
 * /sessions/mine, and /profile. Clearly explains the 2-active-slot rolling cap and
 * 1-by-1 background recurring rollover while preserving dual-theme Light/Dark contrast.
 */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Crown, Repeat } from "lucide-react";
import { useAuthReady } from "@/hooks/use-user-id";
import { getHostLimitStatus } from "@/lib/membership-gates.functions";
import { useFeatureFlag } from "@/lib/feature-flags";

export function HostLimitNudge({ compact = false }: { compact?: boolean }) {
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

  if (!data || data.unlimited) return null;

  const active = Number(data.active ?? 0);
  const max = Number(data.max ?? 2);
  const pct = Math.min(100, Math.round((active / Math.max(1, max)) * 100));
  const overQuota = active > max;

  return (
    <div
      data-testid="host-limit-nudge"
      className={`mt-3 rounded-2xl border p-4 shadow-sm ${
        data.atLimit
          ? "border-[var(--banner-warning-border)] bg-[var(--banner-warning-bg)] text-[var(--banner-warning-fg)]"
          : "border-border bg-card text-foreground"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
            <Crown className="h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden />
            <span>
              {overQuota
                ? `${active} scheduled (${max} free active slots)`
                : `${active} of ${max} free active hosting slots used`}
            </span>
          </p>
          {!compact && (
            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed opacity-85">
              <Repeat className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
              <span>
                {overQuota
                  ? "Existing series occurrences stay active; new recurring auto-scheduling pauses until under 2 slots, or upgrade to ILWIR+ for unlimited hosting."
                  : "Free recurring series auto-schedule 1 game at a time after each game ends. ILWIR+ unlocks unlimited active sessions & full series scheduling."}
              </span>
            </p>
          )}
        </div>
        {flagOn ? (
          <Link
            to={"/membership" as never}
            className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-gold px-4 py-2 text-[11px] font-bold uppercase tracking-wider text-black transition hover:bg-gold/90"
          >
            Unlock Unlimited
          </Link>
        ) : (
          <span className="text-[10px] font-semibold uppercase tracking-wide opacity-70">
            ILWIR+ Coming soon
          </span>
        )}
      </div>
      <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-foreground/15">
        <div
          className={`h-full rounded-full transition-all ${
            data.atLimit ? "bg-amber-500" : "bg-emerald-500"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
