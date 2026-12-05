/**
 * QuickKickoffCard — live host kickoff readiness card.
 *
 * Spec 028 T068 (FR-028-043):
 * "X of Y checked in · Kickoff in Z mins" (live counts/time),
 * progress ring, [{t("sd.kickoff.launchArena")}] + [{t("sd.kickoff.scanQr")}].
 */
import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { QrCode, Zap, Clock } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export type QuickKickoffCardProps = {
  sessionId: string;
  checkedInCount?: number;
  totalJoinedCount?: number;
  startAt?: string | null;
  status?: string | null;
};

export function QuickKickoffCard({
  sessionId,
  checkedInCount = 0,
  totalJoinedCount = 0,
  startAt,
  status,
}: QuickKickoffCardProps) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());

  // Re-tick every minute for fresh kickoff countdown
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const total = Math.max(0, totalJoinedCount);
  const checkedIn = Math.min(total, Math.max(0, checkedInCount));
  const pct = total > 0 ? Math.round((checkedIn / total) * 100) : 0;

  // Compute countdown to kickoff
  let kickoffLabel = "";
  if (startAt) {
    const startMs = new Date(startAt).getTime();
    const diffMs = startMs - now;
    if (diffMs > 0) {
      const mins = Math.max(1, Math.round(diffMs / 60_000));
      kickoffLabel = `Kickoff in ${mins} ${mins === 1 ? "min" : "mins"}`;
    } else if (status === "live") {
      kickoffLabel = "Live now";
    } else {
      kickoffLabel = "Kickoff passed";
    }
  } else {
    kickoffLabel = "Kickoff soon";
  }

  // SVG Progress Ring calculations
  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (pct / 100) * circumference;

  return (
    <div
      data-quick-kickoff-card
      className="relative overflow-hidden rounded-3xl border border-emerald-core/40 bg-gradient-to-br from-onyx via-onyx/90 to-black p-5 shadow-emerald-soft"
    >
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-emerald-glow animate-pulse motion-reduce:animate-none" />
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
              {t("sd.kickoff.title")}
            </p>
          </div>
          <h3 className="mt-1 font-display text-base font-bold text-pearl">
            {checkedIn} of {total} checked in · {kickoffLabel}
          </h3>
          <p className="mt-0.5 text-xs text-mist">
            {t("sd.kickoff.subtitle")}
          </p>
        </div>

        {/* Progress Ring */}
        <div className="relative flex shrink-0 items-center justify-center">
          <svg className="h-16 w-16 -rotate-90 transform" viewBox="0 0 60 60">
            <circle
              cx="30"
              cy="30"
              r={radius}
              stroke="currentColor"
              strokeWidth="5"
              className="text-white/10"
              fill="transparent"
            />
            <circle
              cx="30"
              cy="30"
              r={radius}
              stroke="currentColor"
              strokeWidth="5"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
              className="text-emerald-glow transition-all duration-700 ease-out"
              fill="transparent"
            />
          </svg>
          <div className="absolute inset-0 flex items-center justify-center font-mono text-[11px] font-bold text-pearl">
            {pct}%
          </div>
        </div>
      </div>

      {/* Action buttons: [{t("sd.kickoff.launchArena")}] [{t("sd.kickoff.scanQr")}] */}
      <div className="mt-4 flex flex-wrap gap-2.5">
        <Link
          to="/sessions/$sessionId/arena"
          params={{ sessionId }}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-core to-emerald-glow px-4 py-2.5 font-display text-xs font-bold uppercase tracking-[0.16em] text-onyx shadow-emerald-soft transition hover:scale-[1.01] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
        >
          <Zap className="h-4 w-4 fill-onyx" />
          {t("sd.kickoff.launchArena")}
        </Link>
        <Link
          to="/sessions/$sessionId/scan"
          params={{ sessionId }}
          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-2xl border border-emerald-glow/40 bg-white/[0.04] px-4 py-2.5 font-display text-xs font-bold uppercase tracking-[0.16em] text-pearl transition hover:bg-white/[0.08] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <QrCode className="h-4 w-4 text-emerald-glow" />
          {t("sd.kickoff.scanQr")}
        </Link>
      </div>
    </div>
  );
}
