/**
 * /me/organizing — community organizer's own competitions across all
 * review statuses. Visible only to users with can_organize, admin, or
 * club ownership; the server fn returns an empty list otherwise.
 */
import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Trophy, Swords, ExternalLink, Clock, CheckCircle2, XCircle } from "lucide-react";
import { listMyOrganizing } from "@/lib/organizer.functions";
import { getOrganizerEarnings } from "@/lib/payouts.functions";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/_authenticated/me/organizing")({
  head: () => ({
    meta: [{ title: "My Organizing — ILWIR" }, { name: "robots", content: "noindex" }],
  }),
  component: MyOrganizing,
});

type TabKey = "pending_review" | "approved" | "rejected";

const TABS: { key: TabKey; label: string; icon: typeof Clock }[] = [
  { key: "pending_review", label: "Pending", icon: Clock },
  { key: "approved", label: "Approved", icon: CheckCircle2 },
  { key: "rejected", label: "Rejected", icon: XCircle },
];

function MyOrganizing() {
  const [tab, setTab] = useState<TabKey>("pending_review");
  const listFn = useServerFn(listMyOrganizing);
  const earningsFn = useServerFn(getOrganizerEarnings);
  const { data, isLoading } = useQuery({
    queryKey: ["me-organizing", tab],
    queryFn: () => listFn({ data: { status: tab } }),
  });
  const { data: earnings } = useQuery({
    queryKey: ["me-organizing-earnings"],
    queryFn: () => earningsFn({ data: {} }),
  });

  const items = (data?.items ?? []) as any[];

  // Next payout date: next Sunday for Pro+, 1st of next month for Free
  const nextPayoutDate = (() => {
    const d = new Date();
    const day = d.getUTCDay();
    const daysToSun = (7 - day) % 7 || 7;
    const next = new Date(d);
    next.setUTCDate(d.getUTCDate() + daysToSun);
    return next.toISOString().slice(0, 10);
  })();

  return (
    <main className="mx-auto max-w-3xl pb-6">
      <div className="sticky top-0 z-20 flex items-center gap-2 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/profile" />
        <h1 className="font-display text-sm font-bold text-pearl">My Organizing</h1>
      </div>
      <div className="px-4 pt-6">
        <header className="mb-5">
          <p className="text-[10px] uppercase tracking-[0.28em] text-emerald-glow">My Organizing</p>
          <h1 className="font-display text-2xl font-bold text-pearl mt-1">Your competitions</h1>
        </header>

        {earnings && (earnings.lifetime_net > 0 || earnings.pending_payout_cents > 0) && (
          <div className="mb-4 rounded-2xl border border-border bg-card/40 p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Lifetime net
                </div>
                <div className="text-2xl font-bold text-pearl">
                  RM {(earnings.lifetime_net / 100).toFixed(2)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Pending payout
                </div>
                <div className="text-lg font-semibold text-pearl">
                  RM {(earnings.pending_payout_cents / 100).toFixed(2)}
                </div>
                <div className="text-[10px] text-muted-foreground">Next: {nextPayoutDate}</div>
              </div>
            </div>
            <Link
              to="/me/organizing/payouts"
              className="mt-2 inline-block text-xs text-emerald-glow underline"
            >
              View all payouts →
            </Link>
          </div>
        )}

        <div className="flex gap-1.5 mb-4 rounded-full border border-border bg-card/40 p-1 w-fit">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-medium transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-pearl"
                }`}
              >
                <Icon className="size-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        {isLoading ? (
          <div className="grid gap-3">
            {[0, 1].map((i) => (
              <div key={i} className="h-20 rounded-2xl border border-border bg-card/60" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border/70 bg-card/40 p-6 text-center text-sm text-muted-foreground">
            No competitions in this state.
          </div>
        ) : (
          <ul className="grid gap-2.5">
            {items.map((r) => {
              const isLeague = r._type === "league";
              const Icon = isLeague ? Trophy : Swords;
              const consoleHref = isLeague
                ? `/leagues/${r.id}/console`
                : `/tournaments/${r.id}/manage`;
              return (
                <li
                  key={`${r._type}:${r.id}`}
                  className="rounded-2xl border border-border bg-card/70 p-3.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                        <Icon className="size-3" />
                        <span>{isLeague ? "League" : "Tournament"}</span>
                        {r.sport && (
                          <>
                            <span>·</span>
                            <span>{r.sport}</span>
                          </>
                        )}
                        <span>·</span>
                        <span>{new Date(r.created_at).toLocaleDateString()}</span>
                      </div>
                      <h3 className="font-display text-base font-bold text-pearl mt-0.5 truncate">
                        {r.name}
                      </h3>
                      {tab === "rejected" && r.review_note && (
                        <p className="text-[12px] text-red-300/80 mt-1">{r.review_note}</p>
                      )}
                    </div>
                    <Link
                      to={consoleHref as any}
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline shrink-0"
                    >
                      Open <ExternalLink className="size-3.5" />
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
