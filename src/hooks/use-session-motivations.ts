import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { generateSessionMotivations } from "@/lib/session-motivation.functions";

export type MotivationSession = {
  id: string;
  title?: string | null;
  sport?: string | null;
  start_at?: string | null;
  capacity?: number | null;
  joined?: number | null;
  is_host?: boolean | null;
  status?: string | null;
};

/**
 * Fetch AI-personalized motivational labels for a batch of sessions.
 * Cached aggressively per stable id-set so cards don't re-trigger AI on every nav.
 */
export function useSessionMotivations(sessions: MotivationSession[]) {
  const fn = useServerFn(generateSessionMotivations);
  const ids = sessions.map((s) => s.id).sort().join("|");
  return useQuery({
    queryKey: ["session-motivations", ids],
    enabled: sessions.length > 0,
    staleTime: 60 * 60 * 1000,
    gcTime: 2 * 60 * 60 * 1000,
    queryFn: async () => {
      try {
        return await fn({ data: { sessions } });
      } catch {
        return { labels: {} as Record<string, string> };
      }
    },
  });
}
