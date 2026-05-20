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
    retry: false,
    refetchOnWindowFocus: false,
    // Swallow ALL errors (including thrown Response objects from auth middleware
    // during the brief window before the bearer token is attached). Returning
    // null keeps the UI silent — the component already renders nothing when
    // there's no message, so the user never sees an error or blank screen.
    queryFn: async () => {
      try {
        return await fn({ data: { surface } });
      } catch (err) {
        if (typeof console !== "undefined") {
          console.warn("[personal-motivation] suppressed error:", err);
        }
        return null;
      }
    },
  });
}
