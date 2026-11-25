/**
 * "Is an AI assistant actually connected to my account?"
 *
 * There is no table of MCP grants to read — the honest signal we do have is
 * `mcp_tool_calls`, which records every tool an assistant ran on a user's
 * behalf. So this reports *observed activity*, never a claimed connection:
 * if ChatGPT or Claude has done something as this user, they are connected.
 *
 * `mcp_tool_calls` is admin-only under RLS (a user cannot read even their own
 * rows), so this has to go through the service role — scoped, always, to the
 * caller's own user_id. It returns counts and timestamps only: no other
 * user's data, and nothing about what was looked at.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type AssistantStatus = {
  /** An assistant has run at least one tool as this user. */
  connected: boolean;
  /** ISO timestamp of the most recent assistant action, if any. */
  lastUsedAt: string | null;
  /** ISO timestamp of the most recent *successful* action, if any. */
  lastOkAt: string | null;
  /**
   * Error code of the most recent call when it failed, else null. Only
   * `unauthenticated` means the assistant's sign-in was refused; other codes
   * describe a failed action, not a dead connection.
   */
  lastErrorCode: string | null;
  /** Successful tool calls in the last 30 days. */
  calls30d: number;
  /**
   * Set when we could not determine status (service role unavailable in this
   * environment, or the query failed). The UI must say "unknown", never
   * "not connected" — a missing key is not evidence of a missing connection.
   */
  unknown: boolean;
};

const UNKNOWN: AssistantStatus = {
  connected: false,
  lastUsedAt: null,
  lastOkAt: null,
  lastErrorCode: null,
  calls30d: 0,
  unknown: true,
};

function isTimestamp(value: unknown): value is string {
  return typeof value === "string" && value.length <= 64 && Number.isFinite(Date.parse(value));
}

function isLatestCall(
  value: unknown,
): value is { created_at: string; ok: boolean; error_code: string | null } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return (
    isTimestamp(row.created_at) &&
    typeof row.ok === "boolean" &&
    (row.error_code === null ||
      (typeof row.error_code === "string" && /^[a-z0-9_]{2,64}$/i.test(row.error_code)))
  );
}

function isSuccessfulCall(value: unknown): value is { created_at: string } {
  return (
    !!value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    isTimestamp((value as Record<string, unknown>).created_at)
  );
}

export const getMyAssistantStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AssistantStatus> => {
    // supabaseAdmin is a lazy Proxy that throws on first property access when
    // SUPABASE_SERVICE_ROLE_KEY is absent (preview omits it). Check the env
    // before touching it, and still guard the call itself.
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.SUPABASE_URL) {
      return UNKNOWN;
    }
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

      const [latestResult, lastOkResult, countResult] = await Promise.all([
        supabaseAdmin
          .from("mcp_tool_calls")
          .select("created_at, ok, error_code")
          .eq("user_id", context.userId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabaseAdmin
          .from("mcp_tool_calls")
          .select("created_at")
          .eq("user_id", context.userId)
          .eq("ok", true)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabaseAdmin
          .from("mcp_tool_calls")
          .select("id", { count: "exact", head: true })
          .eq("user_id", context.userId)
          .eq("ok", true)
          .gte("created_at", since),
      ]);

      // PostgREST normally resolves failures as { data, error }; catch alone
      // cannot distinguish an unavailable read from genuinely absent history.
      if (latestResult.error !== null || lastOkResult.error !== null || countResult.error !== null)
        return UNKNOWN;
      const latest: unknown = latestResult.data;
      const lastOk: unknown = lastOkResult.data;
      const count = countResult.count;
      if (
        (latest !== null && !isLatestCall(latest)) ||
        (lastOk !== null && !isSuccessfulCall(lastOk)) ||
        typeof count !== "number" ||
        !Number.isSafeInteger(count) ||
        count < 0
      )
        return UNKNOWN;

      return {
        connected: Boolean(latest?.created_at),
        lastUsedAt: latest?.created_at ?? null,
        lastOkAt: lastOk?.created_at ?? null,
        lastErrorCode: latest && latest.ok === false ? (latest.error_code ?? "tool_error") : null,
        calls30d: count,
        unknown: false,
      };
    } catch {
      return UNKNOWN;
    }
  });
