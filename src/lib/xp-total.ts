export type XpTotalRpcResult = {
  data: number | string | null;
  error: { message: string } | null;
};

export type XpTotalRpcName = "get_my_total_xp" | "get_my_honours_total";

// The generated Database types (src/integrations/supabase/types.ts) are a snapshot and do
// not list get_my_honours_total yet, while the migration that creates it is live. Typing the
// rpc name as `any` lets the real Supabase client satisfy this structural view; the exported
// helpers below still only call the two names in XpTotalRpcName.
export type XpTotalRpcClient = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rpc: (functionName: any) => PromiseLike<XpTotalRpcResult>;
};

async function readScalar(
  client: XpTotalRpcClient,
  functionName: XpTotalRpcName,
  label: string,
): Promise<number> {
  const { data, error } = await client.rpc(functionName);
  if (error) throw new Error(`Unable to read ${label}: ${error.message}`);

  const total = Number(data ?? 0);
  if (!Number.isFinite(total)) throw new Error(`Unable to read ${label}: invalid aggregate`);
  return total;
}

/** Read the authenticated caller's exact scalar XP total from the server. */
export async function readMyTotalXp(client: XpTotalRpcClient): Promise<number> {
  return readScalar(client, "get_my_total_xp", "total XP");
}

/** Read the authenticated caller's exact scalar honours total from the server. */
export async function readMyHonoursTotal(client: XpTotalRpcClient): Promise<number> {
  return readScalar(client, "get_my_honours_total", "honours");
}
