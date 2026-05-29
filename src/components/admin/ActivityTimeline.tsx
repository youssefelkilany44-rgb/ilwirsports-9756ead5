import { Link } from "@tanstack/react-router";
import {
  Activity,
  ArrowUpRight,
  CalendarDays,
  CreditCard,
  Flag,
  ShoppingBag,
  Store,
  UserPlus,
} from "lucide-react";
import type { AdminActivityItem } from "@/lib/admin.functions";

const KIND_ICON: Record<AdminActivityItem["kind"], any> = {
  order: ShoppingBag,
  payment: CreditCard,
  report: Flag,
  session: CalendarDays,
  user: UserPlus,
  store: Store,
};

const TONE_RING: Record<NonNullable<AdminActivityItem["tone"]>, string> = {
  default: "bg-emerald-500/10 text-emerald-200 ring-emerald-400/20",
  success: "bg-emerald-500/15 text-emerald-200 ring-emerald-400/30",
  warning: "bg-amber-500/10 text-amber-200 ring-amber-400/20",
  danger: "bg-rose-500/10 text-rose-200 ring-rose-400/20",
};

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.max(0, Math.floor(diff / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

export type ActivityTimelineProps = {
  /** Defensively typed: accept anything, render safely. */
  items: AdminActivityItem[] | null | undefined | unknown;
  loading?: boolean;
};

export function ActivityTimeline({ items, loading }: ActivityTimelineProps) {
  if (loading) {
    return (
      <div
        data-testid="activity-timeline-loading"
        className="mt-6 space-y-2"
      >
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="h-12 animate-pulse rounded-xl border border-emerald-900/30 bg-emerald-500/[0.02]"
          />
        ))}
      </div>
    );
  }

  // Defensive: tolerate null / undefined / non-array values without crashing.
  const safe: AdminActivityItem[] = Array.isArray(items)
    ? (items as AdminActivityItem[])
    : [];

  if (safe.length === 0) {
    return (
      <div
        data-testid="activity-timeline-empty"
        className="mt-6 grid h-32 place-items-center rounded-xl border border-dashed border-emerald-900/40 text-xs text-emerald-200/40"
      >
        <div className="flex flex-col items-center gap-2">
          <Activity className="h-4 w-4" />
          No recent activity yet.
        </div>
      </div>
    );
  }
  return (
    <ul
      data-testid="activity-timeline-list"
      className="mt-6 max-h-[28rem] divide-y divide-emerald-900/30 overflow-auto rounded-xl border border-emerald-900/40"
    >
      {safe.map((it) => {
        const Icon = KIND_ICON[it.kind] ?? Activity;
        const tone = TONE_RING[it.tone ?? "default"];
        const row = (
          <div className="flex items-center gap-3 px-3 py-2.5 transition hover:bg-emerald-500/[0.04]">
            <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ring-1 ${tone}`}>
              <Icon className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-emerald-50">{it.title}</p>
              {it.detail && (
                <p className="truncate text-[11px] text-emerald-200/50">{it.detail}</p>
              )}
            </div>
            <span className="shrink-0 text-[10px] uppercase tracking-widest text-emerald-200/40">
              {timeAgo(it.ts)}
            </span>
            {it.href && <ArrowUpRight className="h-3.5 w-3.5 text-emerald-300/60" />}
          </div>
        );
        return (
          <li key={it.id}>
            {it.href ? (
              <Link to={it.href as any} className="block">
                {row}
              </Link>
            ) : (
              row
            )}
          </li>
        );
      })}
    </ul>
  );
}
