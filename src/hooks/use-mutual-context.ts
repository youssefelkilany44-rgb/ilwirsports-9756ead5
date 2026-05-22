/**
 * useMutualContext — TanStack Query wrapper over getMutualContextBatch.
 * Stable cache key (sorted ids) so re-renders don't refetch.
 */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getMutualContextBatch,
  type MutualContextMap,
} from "@/lib/mutual-context.functions";

export function useMutualContext(userIds: Array<string | null | undefined>) {
  const fetchBatch = useServerFn(getMutualContextBatch);
  const ids = useMemo(
    () =>
      Array.from(
        new Set(userIds.filter((x): x is string => typeof x === "string" && x.length > 0)),
      ).sort(),
    [userIds],
  );
  const key = ids.join(",");
  return useQuery<MutualContextMap>({
    queryKey: ["mutual-context", key],
    enabled: ids.length > 0,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    queryFn: () => fetchBatch({ data: { userIds: ids } }),
  });
}
