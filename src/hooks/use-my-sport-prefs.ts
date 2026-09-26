import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useUserId } from "@/hooks/use-user-id";
import { getMySportPrefs } from "@/lib/sport-prefs.functions";
import { readSportPreferences, sportPrefsKey } from "@/lib/sport-prefs-scope";

export function useMySportPrefs(enabled = true) {
  const actor = useUserId() ?? null;
  const fetchPrefs = useServerFn(getMySportPrefs);
  return useQuery({
    queryKey: sportPrefsKey(actor),
    queryFn: () => readSportPreferences(actor, () => fetchPrefs({ data: {} as any })),
    enabled: enabled && !!actor,
    staleTime: 60_000,
    gcTime: 30 * 60_000,
    placeholderData: undefined,
    refetchOnMount: true,
    retry: false,
    throwOnError: false,
  });
}
