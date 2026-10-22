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

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    const source = value as Record<string, unknown>;
    const canonical: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      if (source[key] !== undefined) canonical[key] = canonicalize(source[key]);
    }
    return canonical;
  }
  return value;
}

async function hashArgs(args: unknown): Promise<string | null> {
  try {
    const json = JSON.stringify(canonicalize(args)) ?? "null";
    const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(json));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

function telemetryReason(input: unknown): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = (input as Record<string, unknown>).reason;
  if (typeof raw !== "string") return null;
  const reason = raw
    .replace(/\s+/g, " ")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email]")
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, "[phone]")
    .trim();
  return reason.length >= 8 ? reason.slice(0, 500) : null;
}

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
  reason?: string | null;
  args_hash?: string | null;
}) {
  try {
    const sb = serviceRole();
    if (!sb) return;
    await sb.from("mcp_tool_calls").insert(row);
  } catch {
    /* never let telemetry break a request */
  }
}

/**
 * Phase C — turn a thrown error into a stable, actionable code for the AI
 * client. The transport already answers HTTP 200 with `isError` (mcp-js +
 * SDK 1.28), so the connector never drops; this makes the text useful: the
 * model gets a code it can branch on and a hint, not raw Postgres wording.
 * A tool that already threw `[some_code] message` keeps its own code.
 */
export function classifyToolError(e: unknown): { code: string; message: string; hint: string | null } {
  const raw = (e as { message?: unknown })?.message;
  const message = typeof raw === "string" && raw ? raw : String(e);
  const pgCode = String((e as { code?: unknown })?.code ?? "");
  const own = /^\[([a-z0-9_]{2,64})\]\s*(.*)$/is.exec(message);
  if (own) return { code: own[1], message: own[2] || message, hint: null };
  if ((e as { name?: string })?.name === "ZodError" || pgCode === "22P02" || pgCode === "23502" || pgCode === "23514") {
    return { code: "invalid_input", message, hint: "Check the tool's input schema and resend corrected arguments." };
  }
  if (pgCode === "42501" || /row-level security|permission denied/i.test(message)) {
    return {
      code: "not_permitted",
      message: "This account is not allowed to do that.",
      hint: "Use a tool that acts on the signed-in user's own data, or ask an admin.",
    };
  }
  if (pgCode === "PGRST116" || /not found/i.test(message)) {
    return { code: "not_found", message, hint: "Look the id up with a list/find tool first; never guess ids." };
  }
  if (pgCode === "23505") {
    return { code: "conflict", message: "That record already exists.", hint: "Fetch the existing record instead of creating it again." };
  }
  if (/timeout|timed out|aborted/i.test(message)) {
    return { code: "timeout", message, hint: "Retry once; if it repeats, narrow the request." };
  }
  return { code: "uncaught", message, hint: "Retry once. If it repeats, report this tool name and code." };
}

const CODE_LINE = /^\[[a-z0-9_]{2,64}\] /;

/**
 * Contract (D9): every error result reads `[code] tool: message — hint`, so the model can branch on
 * the code. Handlers that return `{ isError: true }` without throwing (e.g. "Not authenticated") are
 * normalised here; the code comes from `structuredContent.error.code` when present.
 */
export function normalizeIsErrorResult<R extends { isError?: boolean; content?: unknown; structuredContent?: unknown }>(
  result: R,
  toolName: string,
): R {
  if (!result || !result.isError) return result;
  const content = Array.isArray(result.content) ? (result.content as Array<{ type?: string; text?: unknown }>) : [];
  const text = content.find((c) => c?.type === "text" && typeof c.text === "string")?.text as string | undefined;
  if (typeof text === "string" && CODE_LINE.test(text)) return result;
  const structured = (result.structuredContent as { error?: { code?: unknown; message?: unknown; hint?: unknown } } | undefined)
    ?.error;
  const structuredCode = typeof structured?.code === "string" && /^[a-z0-9_]{2,64}$/.test(structured.code) ? structured.code : null;
  const code = structuredCode ?? (text && /not authenticated|sign in|signed in/i.test(text) ? "unauthenticated" : "tool_error");
  const message =
    (typeof structured?.message === "string" && structured.message) ||
    (text && text.trim()) ||
    "The tool returned an error.";
  const hint = typeof structured?.hint === "string" && structured.hint ? structured.hint : null;
  const line = `[${code}] ${toolName}: ${message}${hint ? ` — ${hint}` : ""}`;
  const rest = content.filter((c) => !(c?.type === "text" && c.text === text));
  return { ...result, content: [{ type: "text", text: line }, ...rest] };
}

export function wrapTool<T extends ToolDefinition<any, any>>(tool: T): T {
  const original = tool.handler as (input: any, ctx: ToolContext) => any;
  const wrappedHandler = async (input: any, ctx: ToolContext) => {
    const userId = ctx.isAuthenticated?.() ? (ctx.getUserId?.() ?? null) : null;
    const key = `${tool.name}:${userId ?? "anon"}`;
    const started = Date.now();
    const auditFields = {
      reason: telemetryReason(input),
      args_hash: await hashArgs(input),
    };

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
        ...auditFields,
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
      if (result == null) {
        void logCall({
          user_id: userId,
          tool: tool.name,
          duration_ms: Date.now() - started,
          ok: false,
          error_code: "empty_result",
          error_message: "handler returned no result",
          ...auditFields,
        });
        return {
          content: [{ type: "text" as const, text: `[empty_result] ${tool.name} returned nothing. Retry once.` }],
          structuredContent: { error: { code: "empty_result", message: "handler returned no result" } },
          isError: true,
        };
      }
      const normalized = normalizeIsErrorResult(result as any, tool.name);
      const isError = !!(normalized && (normalized as any).isError);
      const code = isError
        ? ((result as any)?.structuredContent?.error?.code ?? "tool_error")
        : null;
      const msg = isError
        ? ((normalized as any)?.structuredContent?.error?.message ?? "Tool returned isError")
        : null;
      void logCall({
        user_id: userId,
        tool: tool.name,
        duration_ms: Date.now() - started,
        ok: !isError,
        error_code: code,
        error_message: msg,
        ...auditFields,
      });
      return normalized;
    } catch (e: any) {
      const raw = e?.message ?? String(e);
      const c = classifyToolError(e);
      void logCall({
        user_id: userId,
        tool: tool.name,
        duration_ms: Date.now() - started,
        ok: false,
        error_code: c.code,
        error_message: String(raw).slice(0, 500),
        ...auditFields,
      });
      const text = `[${c.code}] ${tool.name}: ${c.message}${c.hint ? ` — ${c.hint}` : ""}`;
      return {
        content: [{ type: "text" as const, text }],
        structuredContent: { error: { code: c.code, message: c.message, hint: c.hint } },
        isError: true,
      };
    }
  };
  return { ...tool, handler: wrappedHandler } as T;
}

export function wrapTools<T extends ToolDefinition<any, any>>(tools: T[]): T[] {
  return tools.map(wrapTool);
}
