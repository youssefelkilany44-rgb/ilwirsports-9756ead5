import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { getPersonalMotivation } from "@/lib/personal-motivation.functions";

export type MotivationSurface =
  | "profile" | "store" | "rewards" | "sessions"
  | "home" | "clubs" | "deen" | "chats" | "tournaments";

/**
 * AI-driven personal motivation line for any surface in the ILWIR ecosystem.
 * Cached for 30 minutes per (user, surface) so navigation doesn't re-fire AI.
 */
export function usePersonalMotivation(surface: MotivationSurface) {
  const { user } = useAuth();
  const fn = useServerFn(getPersonalMotivation);
  return useQuery({
    queryKey: ["personal-motivation", user?.id, surface],
    enabled: !!user,
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    // One safe silent retry on failure — the server already falls back to a
    // hand-written line, so the user never sees an error state.
    retry: 1,
    retryDelay: 600,
    refetchOnWindowFocus: false,
    queryFn: () => fn({ data: { surface } }),
  });
}
