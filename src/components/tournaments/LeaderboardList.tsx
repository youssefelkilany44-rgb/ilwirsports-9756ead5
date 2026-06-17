import { Trophy } from "lucide-react";
import { AvatarTier, asDisplayTier } from "@/components/identity/AvatarTier";
import { useOpenPlayer } from "@/components/identity/PlayerIdentityProvider";

export type MvpEntry = {
  user_id: string;
  count: number;
  display_name: string;
  avatar_url: string | null;
  display_tier?: string | null;
};

export function LeaderboardList({ mvps }: { mvps: MvpEntry[] }) {
  const openPlayer = useOpenPlayer();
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
          <AvatarTier
            userId={m.user_id}
            avatarUrl={m.avatar_url}
            displayName={m.display_name}
            tier={asDisplayTier(m.display_tier)}
            size={36}
          />
          <button
            type="button"
            onClick={() => openPlayer(m.user_id)}
            className="flex-1 min-w-0 text-left"
          >
            <div className="text-sm font-medium truncate hover:text-emerald-glow transition">
              {m.display_name}
            </div>
          </button>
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
