export type XpTotalRpcResult = {
  data: number | string | null;
  error: { message: string } | null;
};

export type XpTotalRpcClient = {
  rpc: (functionName: "get_my_total_xp") => PromiseLike<XpTotalRpcResult>;
};

/** Read the authenticated caller's exact scalar XP total from the server. */
export async function readMyTotalXp(client: XpTotalRpcClient): Promise<number> {
  const { data, error } = await client.rpc("get_my_total_xp");
  if (error) throw new Error(`Unable to read total XP: ${error.message}`);

  const total = Number(data ?? 0);
  if (!Number.isFinite(total)) throw new Error("Unable to read total XP: invalid aggregate");
  return total;
}
