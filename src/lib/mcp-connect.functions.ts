import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type McpConnectionStatus = {
  connected: boolean;
  consents: number;
  lastToolCallAt: string | null;
  activeClients: Array<{ client_id: string; granted_at: string | null }>;
};

const CONNECTION_UNAVAILABLE = "MCP connection status is unavailable. Try checking again later.";

function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && value.length <= 64 && Number.isFinite(Date.parse(value));
}

function isConsent(
  value: unknown,
): value is { client_id: string; granted_at: string | null; revoked_at: null } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.client_id === "string" &&
    /^[a-z0-9._~-]{1,256}$/i.test(row.client_id) &&
    (row.granted_at === null || isTimestamp(row.granted_at)) &&
    row.revoked_at === null
  );
}

function isRecentCall(value: unknown): value is { created_at: string } {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    isTimestamp((value as Record<string, unknown>).created_at)
  );
}

export const getMcpConnectionStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<McpConnectionStatus> => {
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.SUPABASE_URL)
      throw new Error(CONNECTION_UNAVAILABLE);
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const uid = context.userId;

      // auth schema is not in generated Database types; cast to a permissive shape.
      const adminAny = supabaseAdmin as unknown as {
        schema: (s: string) => {
          from: (t: string) => {
            select: (c: string) => {
              eq: (
                c: string,
                v: unknown,
              ) => {
                is: (
                  c: string,
                  v: unknown,
                ) => Promise<{ data: Array<Record<string, unknown>> | null; error: unknown }>;
              };
            };
            update: (v: Record<string, unknown>) => {
              eq: (
                c: string,
                v: unknown,
              ) => {
                is: (
                  c: string,
                  v: unknown,
                ) => {
                  select: (c: string) => Promise<{
                    data: Array<{ id: string }> | null;
                    error: { message: string } | null;
                  }>;
                };
              };
            };
          };
        };
      };

      const { data: consents, error: consentError } = await adminAny
        .schema("auth")
        .from("oauth_consents")
        .select("client_id, granted_at, revoked_at")
        .eq("user_id", uid)
        .is("revoked_at", null);

      const { data: recent, error: activityError } = await supabaseAdmin
        .from("mcp_tool_calls")
        .select("created_at")
        .eq("user_id", uid)
        .order("created_at", { ascending: false })
        .limit(1);

      if (
        consentError !== null ||
        activityError !== null ||
        !Array.isArray(consents) ||
        !consents.every(isConsent) ||
        !Array.isArray(recent) ||
        recent.length > 1 ||
        !recent.every(isRecentCall)
      ) {
        throw new Error(CONNECTION_UNAVAILABLE);
      }

      const activeClients = consents.map((c) => ({
        client_id: c.client_id,
        granted_at: c.granted_at,
      }));

      return {
        connected: activeClients.length > 0,
        consents: activeClients.length,
        lastToolCallAt: recent?.[0]?.created_at ?? null,
        activeClients,
      };
    } catch {
      throw new Error(CONNECTION_UNAVAILABLE);
    }
  });

export const disconnectMcp = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ revoked: number }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uid = context.userId;

    const adminAny = supabaseAdmin as unknown as {
      schema: (s: string) => {
        from: (t: string) => {
          update: (v: Record<string, unknown>) => {
            eq: (
              c: string,
              v: unknown,
            ) => {
              is: (
                c: string,
                v: unknown,
              ) => {
                select: (c: string) => Promise<{
                  data: Array<{ id: string }> | null;
                  error: { message: string } | null;
                }>;
              };
            };
          };
        };
      };
    };

    const { data, error } = await adminAny
      .schema("auth")
      .from("oauth_consents")
      .update({ revoked_at: new Date().toISOString() })
      .eq("user_id", uid)
      .is("revoked_at", null)
      .select("id");

    if (error) throw new Error(error.message);
    return { revoked: data?.length ?? 0 };
  });
