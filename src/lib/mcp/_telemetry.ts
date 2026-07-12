/**
 * MCP telemetry + rate-limit wrapper.
 *
 * `wrapTool(tool)` returns a new tool whose handler:
 *   - enforces a per-user sliding-window rate limit (default 60/min)
 *   - times the handler
 *   - persists a row in `mcp_tool_calls` (service role, fire-and-forget)
 *   - returns a structured error result on rate-limit / uncaught throw
 *
 * The in-memory bucket is per Worker isolate; acceptable as first-line
 * abuse protection alongside the DB audit trail.
 */
import type { ToolDefinition, ToolContext } from "@lovable.dev/mcp-js";
import { createClient } from "@supabase/supabase-js";

const WINDOW_MS = 60_000;
const MAX_CALLS = 60; // per user per window
const buckets = new Map<string, number[]>();

function rateLimit(key: string): { limited: boolean; remaining: number } {
  const now = Date.now();
  const arr = (buckets.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (arr.length >= MAX_CALLS) {
    buckets.set(key, arr);
    return { limited: true, remaining: 0 };
  }
  arr.push(now);
  buckets.set(key, arr);
  return { limited: false, remaining: MAX_CALLS - arr.length };
}

function serviceRole() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

async function logCall(row: {
  user_id: string | null;
  tool: string;
  duration_ms: number;
  ok: boolean;
  error_code?: string | null;
  error_message?: string | null;
  rate_limited?: boolean;
}) {
  try {
    const sb = serviceRole();
    if (!sb) return;
    await sb.from("mcp_tool_calls").insert(row);
  } catch {
    /* never let telemetry break a request */
  }
}

export function wrapTool<T extends ToolDefinition<any, any>>(tool: T): T {
  const original = tool.handler as (input: any, ctx: ToolContext) => any;
  const wrappedHandler = async (input: any, ctx: ToolContext) => {
    const userId = ctx.isAuthenticated?.() ? (ctx.getUserId?.() ?? null) : null;
    const key = `${tool.name}:${userId ?? "anon"}`;
    const started = Date.now();

    const rl = rateLimit(key);
    if (rl.limited) {
      void logCall({
        user_id: userId,
        tool: tool.name,
        duration_ms: 0,
        ok: false,
        error_code: "rate_limited",
        error_message: `Rate limit exceeded (${MAX_CALLS}/min)`,
        rate_limited: true,
      });
      return {
        content: [
          {
            type: "text" as const,
            text: `[rate_limited] Too many calls to ${tool.name}. Try again shortly.`,
          },
        ],
        structuredContent: {
          error: {
            code: "rate_limited",
            message: "Rate limit exceeded",
            limit: MAX_CALLS,
            window_ms: WINDOW_MS,
          },
        },
        isError: true,
      };
    }

    try {
      const result = await original(input, ctx);
      const isError = !!(result && (result as any).isError);
      const code = isError
        ? ((result as any)?.structuredContent?.error?.code ?? "tool_error")
        : null;
      const msg = isError
        ? ((result as any)?.structuredContent?.error?.message ?? "Tool returned isError")
        : null;
      void logCall({
        user_id: userId,
        tool: tool.name,
        duration_ms: Date.now() - started,
        ok: !isError,
        error_code: code,
        error_message: msg,
      });
      return result;
    } catch (e: any) {
      const message = e?.message ?? String(e);
      void logCall({
        user_id: userId,
        tool: tool.name,
        duration_ms: Date.now() - started,
        ok: false,
        error_code: "uncaught",
        error_message: message.slice(0, 500),
      });
      return {
        content: [{ type: "text" as const, text: `[uncaught] ${tool.name} failed: ${message}` }],
        structuredContent: { error: { code: "uncaught", message } },
        isError: true,
      };
    }
  };
  return { ...tool, handler: wrappedHandler } as T;
}

export function wrapTools<T extends ToolDefinition<any, any>>(tools: T[]): T[] {
  return tools.map(wrapTool);
}
