/** Auth's supported user OAuth grant API. No raw auth-table mutations, token
 * storage, scheduled renewal, or service role in grant management. */
export type ActiveOAuthGrant = { client_id: string; granted_at: string | null };
type Transport = typeof fetch;

export function parseOAuthGrants(payload: unknown): ActiveOAuthGrant[] {
  if (!Array.isArray(payload)) throw new Error("OAuth grant status unavailable");
  const result = new Map<string, ActiveOAuthGrant>();
  for (const grant of payload) {
    const clientId = grant?.client?.id;
    if (typeof clientId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId)) {
      throw new Error("OAuth grant status unavailable");
    }
    result.set(clientId, { client_id: clientId, granted_at: typeof grant.granted_at === "string" ? grant.granted_at : null });
  }
  return [...result.values()];
}

export function createOAuthGrantApi(config: { issuer: string; apiKey: string; authorization: string }, transport: Transport = fetch) {
  if (!config.issuer || !config.apiKey || !/^Bearer \S+$/.test(config.authorization)) {
    throw new Error("OAuth grant status unavailable");
  }
  const url = new URL(config.issuer.replace(/\/+$/, "") + "/auth/v1/user/oauth/grants");
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("OAuth grant status unavailable");
  const headers = { apikey: config.apiKey, Authorization: config.authorization, Accept: "application/json" };
  return {
    async list(): Promise<ActiveOAuthGrant[]> {
      const response = await transport(url, { method: "GET", headers, redirect: "error", cache: "no-store" });
      if (!response.ok) throw new Error("OAuth grant status unavailable");
      return parseOAuthGrants(await response.json());
    },
    async revokeAll(): Promise<number> {
      const grants = await this.list();
      let revoked = 0;
      for (const grant of grants) {
        const target = new URL(url);
        target.searchParams.set("client_id", grant.client_id);
        const response = await transport(target, { method: "DELETE", headers, redirect: "error", cache: "no-store" });
        if (!response.ok) throw new Error("Some authorizations could not be revoked. Refresh status and retry.");
        revoked++;
      }
      return revoked;
    },
  };
}