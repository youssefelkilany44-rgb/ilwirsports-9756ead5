import { Trophy } from "lucide-react";

export type MvpEntry = {
  user_id: string;
  count: number;
  display_name: string;
  avatar_url: string | null;
};

export function LeaderboardList({ mvps }: { mvps: MvpEntry[] }) {
  if (!mvps.length) {
    return (
      <p className="text-sm text-muted-foreground">
        No MVPs yet. Finalize matches and vote to crown players.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <div className="text-xs uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1.5">
        <Trophy className="size-4 text-primary" /> MVP leaderboard
      </div>
      {mvps.map((m, i) => (
        <div
          key={m.user_id}
          className="rounded-xl border border-border bg-card/60 p-3 flex items-center gap-3"
        >
          <div className="w-6 text-center text-sm tabular-nums text-muted-foreground">
            {i + 1}
          </div>
          <div className="size-9 rounded-full bg-muted overflow-hidden flex items-center justify-center">
            {m.avatar_url ? (
              <img src={m.avatar_url} alt={m.display_name} className="size-full object-cover" />
            ) : (
              <span className="text-xs text-muted-foreground">
                {m.display_name.slice(0, 1).toUpperCase()}
              </span>
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium truncate">{m.display_name}</div>
          </div>
          <div className="text-sm tabular-nums">
            <span className="font-semibold text-primary">{m.count}</span>
            <span className="text-muted-foreground ml-1">
              {m.count === 1 ? "MVP" : "MVPs"}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
