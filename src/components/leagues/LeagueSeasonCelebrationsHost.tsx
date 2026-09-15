/**
 * LeagueSeasonCelebrationsHost (Part 2D frontend)
 *
 * Mounted once at the app shell. Polls `league_season_celebrations` for the
 * signed-in user and renders a tier-toned `CompletionScene` takeover for:
 *   - kind="champion"        → "Champions of the season"
 *   - kind="promotion"       → "Promoted to the next division"
 *   - kind="season_complete" → "Season complete"
 *
 * Each row is consumed once per browser via localStorage so a single
 * celebration never re-fires across refreshes. Reduced-motion users get the
 * same scene; `CompletionScene` gates its animation internally.
 */
import { useEffect, useState } from "react";
import { Trophy, Medal } from "lucide-react";
import { CompletionScene, type CompletionTone } from "@/components/ui/ilwir/CompletionScene";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { asDisplayTier, type DisplayTier } from "@/components/identity/AvatarTier";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { useMembership } from "@/hooks/use-membership";

type Kind = "season_complete" | "champion" | "promotion";
type Row = {
  id: string;
  season_id: string;
  league_id: string;
  kind: Kind;
  payload: Record<string, unknown> | null;
};

const SEEN_KEY = "ilwir:league-season-celebrations:seen";

function loadSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as string[];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveSeen(seen: Set<string>) {
  try {
    // keep last 200 entries to bound storage
    const arr = Array.from(seen).slice(-200);
    localStorage.setItem(SEEN_KEY, JSON.stringify(arr));
  } catch {
    /* noop */
  }
}

function toneForTier(tier: DisplayTier | null): CompletionTone {
  if (tier === "elite") return "violet";
  if (tier === "pro") return "gold";
  if (tier === "plus") return "mixed";
  return "emerald";
}

export function LeagueSeasonCelebrationsHost() {
  const { user } = useAuth();
  const membership = useMembership();
  const tier = membership.isResolved ? asDisplayTier(membership.tier) : null;
  const [current, setCurrent] = useState<Row | null>(null);

  // Poll for unseen celebrations.
  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    // Season celebrations fire at most a handful of times per season, so a
    // 12s poll per signed-in user was pure backend load (~115k calls). Poll
    // slowly, and never while the tab is in the background.
    const POLL_MS = 300_000;
    const IDLE_MS = 60_000;

    async function tick() {
      if (!alive || current) {
        timer = setTimeout(tick, POLL_MS);
        return;
      }
      if (typeof document !== "undefined" && document.hidden) {
        timer = setTimeout(tick, IDLE_MS);
        return;
      }
      const { data, error } = await supabase
        .from("league_season_celebrations")
        .select("id, season_id, league_id, kind, payload")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: true })
        .limit(20);
      if (!alive) return;
      if (error) {
        // Permission-denied means the table's grant/RLS isn't deployed — a
        // persistent config issue, not a transient blip. Stop polling entirely
        // so every signed-in user doesn't hammer the backend every 12s (this
        // was firing ~93 failed calls per 20 min). Resumes next session once
        // the policy is live. Transient errors just back off and retry.
        const denied =
          (error as { code?: string }).code === "42501" ||
          /permission denied/i.test(error.message ?? "");
        if (denied) return;
        timer = setTimeout(tick, POLL_MS);
        return;
      }
      const seen = loadSeen();
      const next = (data ?? []).find((r) => !seen.has(r.id)) as Row | undefined;
      if (next) setCurrent(next);
      timer = setTimeout(tick, POLL_MS);
    }

    tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [user?.id, current]);

  if (!current) return null;
  const tone = toneForTier(tier);

  const dismiss = () => {
    const seen = loadSeen();
    seen.add(current.id);
    saveSeen(seen);
    setCurrent(null);
  };

  if (current.kind === "champion") {
    return (
      <CompletionScene
        open
        tone={tone}
        eyebrow="Season champions"
        title="You won the season"
        subtitle="Top of the table when the whistle blew. Honours unlocked."
        icon={Trophy}
        autoCloseMs={4600}
        onDone={dismiss}
      />
    );
  }

  if (current.kind === "promotion") {
    return (
      <CompletionScene
        open
        tone={tone}
        eyebrow="Promoted"
        title="Moving up a division"
        subtitle="Earned on results. New season, sterner tests."
        icon={Medal}
        autoCloseMs={4200}
        onDone={dismiss}
      />
    );
  }

  return (
    <CompletionScene
      open
      tone={tone}
      eyebrow="Season complete"
      title="That's a wrap"
      subtitle="Season finished. Honours and stats are in your profile."
      icon={DiamondIcon}
      autoCloseMs={3800}
      onDone={dismiss}
    />
  );
}
