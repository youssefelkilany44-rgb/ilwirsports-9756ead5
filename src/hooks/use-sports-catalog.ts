import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getSportsCatalog } from "@/lib/sport-prefs.functions";
import { parsePublicSports, selectAllowedSports, SPORTS_CATALOG_KEY, SPORTS_CATALOG_STALE_MS } from "@/lib/sports-catalog";

export function useSportsCatalog({ enabled = true, allowedOnly = false, localErrors = false } = {}) {
  const fetchCatalog = useServerFn(getSportsCatalog);
  return useQuery({
    queryKey: SPORTS_CATALOG_KEY,
    queryFn: async () => parsePublicSports((await fetchCatalog({ data: {} as any })).sports),
    select: allowedOnly ? selectAllowedSports : undefined,
    enabled,
    staleTime: SPORTS_CATALOG_STALE_MS,
    gcTime: 30 * 60_000,
    refetchOnMount: true,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    retry: false,
    placeholderData: undefined,
    // A sport-filter chip list is never worth a full-screen crash: Sessions,
    // Map, Create and Clubs must stay usable (empty filter + retry on focus)
    // even if the catalogue read fails. Callers already default to [] and
    // recover on the next (stale) mount or explicit refetch.
    throwOnError: false,
    meta: { errorHandledLocally: localErrors },
  });
}
