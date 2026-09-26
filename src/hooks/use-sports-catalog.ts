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
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    retry: false,
    placeholderData: undefined,
    throwOnError: localErrors ? false : (_error, query) => query.state.data === undefined,
    meta: { errorHandledLocally: localErrors },
  });
}
