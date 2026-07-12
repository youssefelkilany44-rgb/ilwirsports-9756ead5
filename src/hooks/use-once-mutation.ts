/**
 * useOnceMutation — wrap a TanStack `useMutation` so duplicate triggers (rapid
 * double-taps on create / join / upload buttons) are absorbed by a global
 * in-flight lock keyed by a stable string, while the first tap still fires
 * synchronously.
 *
 *   const m = useOnceMutation({
 *     key: `join:${sessionId}`,
 *     mutationFn: () => joinSession(sessionId),
 *     onSuccess: () => qc.invalidateQueries({ queryKey: ["session", sessionId] }),
 *   });
 *   <button onClick={() => m.mutate()} disabled={m.isPending} />
 *
 * - First call: runs immediately, marks the key as in-flight globally.
 * - Subsequent calls with the same key while still pending: dropped (no-op).
 * - Lock auto-releases when the mutation settles (success or error) so real
 *   retries work normally.
 *
 * The lock is module-global, so the same `key` is shared across components —
 * a create-session FAB + a duplicate primary CTA on the form can't both fire.
 */
import {
  useMutation,
  type UseMutationOptions,
  type UseMutationResult,
} from "@tanstack/react-query";
import * as React from "react";

const inflight = new Set<string>();

export function useOnceMutation<TData, TError, TVariables, TContext>(
  options: UseMutationOptions<TData, TError, TVariables, TContext> & { key: string },
): UseMutationResult<TData, TError, TVariables, TContext> {
  const { key, mutationFn, onSettled, ...rest } = options;

  const wrappedFn = React.useCallback(
    async (vars: TVariables) => {
      if (!mutationFn) throw new Error("useOnceMutation: mutationFn required");
      return (mutationFn as (v: TVariables) => Promise<TData>)(vars);
    },
    [mutationFn],
  );

  const m = useMutation<TData, TError, TVariables, TContext>({
    ...rest,
    mutationFn: wrappedFn,
    onSettled: (data, err, vars, ctx) => {
      inflight.delete(key);
      (
        onSettled as
          | ((
              d: TData | undefined,
              e: TError | null,
              v: TVariables,
              c: TContext | undefined,
            ) => unknown)
          | undefined
      )?.(data, err, vars, ctx);
    },
  });

  const originalMutate = m.mutate;
  const originalMutateAsync = m.mutateAsync;

  m.mutate = ((vars: TVariables, opts?: Parameters<typeof originalMutate>[1]) => {
    if (inflight.has(key)) return;
    inflight.add(key);
    return originalMutate(vars, opts);
  }) as typeof m.mutate;

  m.mutateAsync = ((vars: TVariables, opts?: Parameters<typeof originalMutateAsync>[1]) => {
    if (inflight.has(key)) {
      return Promise.reject(new Error("Already in flight"));
    }
    inflight.add(key);
    return originalMutateAsync(vars, opts);
  }) as typeof m.mutateAsync;

  return m;
}
