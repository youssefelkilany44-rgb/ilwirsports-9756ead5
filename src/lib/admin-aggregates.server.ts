// 021 T029 / FR-015 — typed call wrapper for the exact admin aggregate RPCs. The generated Supabase
// types do not list these functions, so the call is typed here instead of hand-editing types.ts.
// Callers pass the verified admin as `p_actor`; the database re-checks it with has_role.

export type AdminAggregateClient = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

export async function callAdminAggregate<T>(
  client: AdminAggregateClient,
  fn: string,
  args: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new Error(error.message);
  if (data === null || data === undefined) throw new Error(`${fn} returned no data`);
  return data as T;
}
