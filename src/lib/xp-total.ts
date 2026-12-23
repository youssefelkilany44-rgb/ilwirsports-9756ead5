export type XpTotalRpcResult = {
  data: number | string | null;
  error: { message: string } | null;
};

export type XpTotalRpcClient = {
  rpc: (functionName: "get_my_total_xp" | "get_my_honours_total") => PromiseLike<XpTotalRpcResult>;
};

async function readScalar(
  client: XpTotalRpcClient,
  functionName: "get_my_total_xp" | "get_my_honours_total",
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
