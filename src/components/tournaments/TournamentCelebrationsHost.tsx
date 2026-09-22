/**
 * TournamentCelebrationsHost (Part 2B frontend)
 *
 * Mounted once at the app shell. Polls `tournament_celebrations` for the
 * signed-in user and fires a gold `CompletionScene` takeover when they are
 * the declared champion of a tournament. Each row is consumed once per
 * browser via localStorage so the celebration never re-fires across
 * refreshes. Reduced-motion users get the same scene; CompletionScene
 * gates its animation internally.
 */
import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
import { CompletionScene } from "@/components/ui/ilwir/CompletionScene";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/current-user";

type Row = {
  tournament_id: string;
  winner_user_id: string;
  fired_at: string;
};

const SEEN_KEY = "ilwir:tournament-celebrations:seen";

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
    const arr = Array.from(seen).slice(-200);
    localStorage.setItem(SEEN_KEY, JSON.stringify(arr));
  } catch {
    /* noop */
  }
}

export function TournamentCelebrationsHost() {
  const { user } = useAuth();
  const [current, setCurrent] = useState<Row | null>(null);
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    // Trophy takeovers are rare events; a 15s poll per signed-in user was
    // ~93k backend calls for almost no hits. Poll slowly and pause when the
    // tab is hidden.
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
      // Guard against stale `user` after refresh_token_not_found: skip the
      // query entirely when there is no live session, otherwise the Data API
      // 401s and cascades into a reportClientError 401.
      const liveSession = await currentSession();
      if (!liveSession) {
        timer = setTimeout(tick, IDLE_MS);
        return;
      }
      const { data, error } = await supabase
        .from("tournament_celebrations")
        .select("tournament_id, winner_user_id, fired_at")
        .eq("winner_user_id", user!.id)
        .order("fired_at", { ascending: true })
        .limit(20);
      if (!alive) return;
      if (error) {
        // Permission-denied means the table's grant/RLS isn't deployed — a
        // persistent config issue, not a transient blip. Stop polling
        // entirely so every signed-in user doesn't hammer the backend
        // forever; resumes next session once the policy is live. (Same guard
        // as LeagueSeasonCelebrationsHost.) Silent otherwise — auth-lapse
        // 401s are expected on sign-out / token refresh.
        const denied =
          (error as { code?: string }).code === "42501" ||
          /permission denied/i.test(error.message ?? "");
        if (denied) return;
        timer = setTimeout(tick, POLL_MS);
        return;
      }
      const seen = loadSeen();
      const next = (data ?? []).find((r) => !seen.has(r.tournament_id)) as Row | undefined;
      if (next) {
        const { data: t } = await supabase
          .from("tournaments")
          .select("name")
          .eq("id", next.tournament_id)
          .maybeSingle();
        if (!alive) return;
        setName((t as any)?.name ?? null);
        setCurrent(next);
      }
      timer = setTimeout(tick, POLL_MS);
    }

    tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [user?.id, current]);

  if (!current) return null;

  const dismiss = () => {
    const seen = loadSeen();
    seen.add(current.tournament_id);
    saveSeen(seen);
    setCurrent(null);
  };

  return (
    <CompletionScene
      open
      tone="gold"
      eyebrow="Tournament champion"
      title={name ? `Champion · ${name}` : "Tournament champion"}
      subtitle="Trophy lifted. Honours unlocked on your profile."
      icon={Trophy}
      autoCloseMs={4800}
      onDone={dismiss}
    />
  );
}
