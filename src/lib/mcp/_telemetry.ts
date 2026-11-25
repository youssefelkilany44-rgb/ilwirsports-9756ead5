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
import { registerOmniRuntimeTools } from "./domains/registry";
import { createClient } from "@supabase/supabase-js";
import { getRequestDiagnosticId } from "@/lib/worker-request-context.server";

const WINDOW_MS = 60_000;
const MAX_CALLS = 60; // per user per window
// Bounds how long the transport waits for any one tool. ToolContext has no cancellation signal,
// so a timed-out handler may still finish; clients are told to check state before retrying.
export const MCP_TOOL_DEADLINE_MS = 25_000;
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

/**
 * m6: args_hash is an HMAC-SHA256 under a server key (the same service secret the
 * confirm tokens use). A plain SHA-256 of small argument sets can be reversed by
 * guessing (ids, short reasons), so the key must be secret. No key, no hash.
 */
async function hashArgs(args: unknown): Promise<string | null> {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (!secret) return null;
  try {
    const json = JSON.stringify(canonicalize(args)) ?? "null";
    const key = await globalThis.crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const sig = await globalThis.crypto.subtle.sign("HMAC", key, new TextEncoder().encode(json));
    return Array.from(new Uint8Array(sig), (byte) => byte.toString(16).padStart(2, "0")).join("");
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

type TelemetryWriteFailure = "not_configured" | "insert_error" | "invalid_receipt" | "exception";

/** Diagnostics only: never log the row, arguments, actor, credentials, driver
 * error or arbitrary receipt. A failed audit write is not a failed tool call.
 * Logging must itself remain best effort so it cannot replace the tool result.
 */
function reportTelemetryWriteFailure(
  failure: TelemetryWriteFailure,
  requestId: string | null,
): void {
  try {
    console.warn("[ilwir-mcp] telemetry_write_failed", {
      stage: "mcp_tool_calls_insert",
      failure,
      ...(requestId && OPAQUE_TRACE_ID.test(requestId)
        ? { request_id: requestId.toLowerCase() }
        : {}),
    });
  } catch {
    /* a diagnostic sink failure cannot change business behavior */
  }
}

async function logCall(
  row: {
    user_id: string | null;
    tool: string;
    duration_ms: number;
    ok: boolean;
    error_code?: string | null;
    error_message?: string | null;
    rate_limited?: boolean;
    reason?: string | null;
    args_hash?: string | null;
  },
  requestId: string | null,
) {
  try {
    const sb = serviceRole();
    if (!sb) {
      reportTelemetryWriteFailure("not_configured", requestId);
      return;
    }
    const result: unknown = await sb.from("mcp_tool_calls").insert(row);
    if (!result || typeof result !== "object" || Array.isArray(result)) {
      reportTelemetryWriteFailure("invalid_receipt", requestId);
      return;
    }
    const error = (result as { error?: unknown }).error;
    if (error === null) return;
    reportTelemetryWriteFailure(
      error && typeof error === "object" ? "insert_error" : "invalid_receipt",
      requestId,
    );
  } catch {
    reportTelemetryWriteFailure("exception", requestId);
  }
}

/**
 * m6: persist the audit row before the response resolves when the runtime gives
 * no waitUntil; otherwise hand it to waitUntil so the reply is not delayed.
 * logCall never throws, so awaiting it cannot break a tool call.
 */
async function persistCall(
  ctx: ToolContext | undefined,
  row: Parameters<typeof logCall>[0],
  requestId: string | null,
): Promise<void> {
  const pending = logCall(row, requestId);
  const waitUntil = (ctx as unknown as { waitUntil?: (p: Promise<unknown>) => void } | undefined)
    ?.waitUntil;
  if (typeof waitUntil === "function") {
    try {
      waitUntil.call(ctx, pending);
      return;
    } catch {
      /* fall through to awaiting */
    }
  }
  await pending;
}

export type SafeToolError = { code: string; message: string; hint: string };

/** Shared error-only contract for a mutation whose effects cannot be verified.
 * Only the literal outcome and an opaque UUID correlation value survive from
 * the handler. Text and recovery advice are fixed here, never handler supplied.
 * This is deliberately independent of any payment or other domain module.
 */
export type UnverifiedToolError = SafeToolError & {
  outcome: "unverified";
  trace_id: string | null;
};
const OPAQUE_TRACE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UNVERIFIED_MESSAGE =
  "The operation may already have taken effect. Its outcome could not be verified.";
const UNVERIFIED_HINT =
  "Verify the current state and authoritative receipt before any retry. Do not repeat the mutation while its outcome is unknown.";

const GENERIC_HINT =
  "Check the current state before retrying. Contact support if the problem persists.";
const SAFE_MESSAGES: Record<string, string> = {
  unauthenticated: "Sign in again to use this tool.",
  not_permitted: "This account is not allowed to do that.",
  forbidden: "This action is not allowed.",
  not_found: "The requested record was not found.",
  invalid_input: "The input could not be accepted.",
  conflict: "The request conflicts with existing data.",
  backend_unavailable: "The data service could not complete the request.",
  timeout: "The request exceeded its time limit; the operation may still finish.",
};
const SAFE_HINTS: Record<string, string> = {
  unauthenticated: "Sign in again, then retry the tool.",
  not_permitted: "Use an allowed tool or ask an administrator.",
  forbidden: "Use a tool that is allowed for your role.",
  not_found: "Use a list or find tool to locate the record; do not guess ids.",
  invalid_input: "Check the tool's input schema and resend corrected arguments.",
  conflict: "Fetch the existing record or request a fresh preview before retrying.",
  backend_unavailable: GENERIC_HINT,
  timeout: "Check its status before retrying; the operation may have completed.",
};

const DATABASE_ERROR_POLICIES: Record<string, SafeToolError> = {
  "42501": {
    code: "not_permitted",
    message: SAFE_MESSAGES.not_permitted,
    hint: SAFE_HINTS.not_permitted,
  },
  "22P02": {
    code: "invalid_input",
    message: SAFE_MESSAGES.invalid_input,
    hint: SAFE_HINTS.invalid_input,
  },
  "22003": {
    code: "invalid_input",
    message: SAFE_MESSAGES.invalid_input,
    hint: SAFE_HINTS.invalid_input,
  },
  "23502": {
    code: "invalid_input",
    message: SAFE_MESSAGES.invalid_input,
    hint: SAFE_HINTS.invalid_input,
  },
  "23514": {
    code: "invalid_input",
    message: SAFE_MESSAGES.invalid_input,
    hint: SAFE_HINTS.invalid_input,
  },
  "PGRST116": {
    code: "not_found",
    message: SAFE_MESSAGES.not_found,
    hint: SAFE_HINTS.not_found,
  },
  "PGRST202": {
    code: "backend_unavailable",
    message: SAFE_MESSAGES.backend_unavailable,
    hint: SAFE_HINTS.backend_unavailable,
  },
  "23505": {
    code: "conflict",
    message: SAFE_MESSAGES.conflict,
    hint: SAFE_HINTS.conflict,
  },
  "57014": {
    code: "timeout",
    message: SAFE_MESSAGES.timeout,
    hint: SAFE_HINTS.timeout,
  },
};

/** Classify database failures from the code alone; never forward a driver message. */
export function safeDatabaseError(sqlstate: unknown, fallbackCode = "database_error"): SafeToolError {
  const normalized = typeof sqlstate === "string" ? sqlstate.trim().toUpperCase() : "";
  const known = DATABASE_ERROR_POLICIES[normalized];
  if (known) return known;
  const code = /^[a-z0-9_]{2,64}$/.test(fallbackCode) ? fallbackCode : "database_error";
  return {
    code,
    message: "The database request could not be completed.",
    hint: GENERIC_HINT,
  };
}

const INFRASTRUCTURE_CODE = /(?:^|_)(?:failed|error|unavailable|uncaught|unexpected)$/;
const SAFE_FAILURE_REFUSAL_CODES = new Set(["catalog_truth_failed"]);
const UNSAFE_MESSAGE = /(?:\b(?:sqlstate|postgres(?:ql)?|postgrest|supabase|database|relation|constraint|column|schema cache|row[- ]level security|permission denied|duplicate key|violates|syntax error|query failed)\b|\bpgrst\d+\b|\bservice[_ -]?role\b|\bapi[_ -]?key\b|\b(?:secret|password|bearer|authorization|access[_ -]?token|refresh[_ -]?token)\b|\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|\b[0-9a-f]{8}-[0-9a-f-]{27,}\b|(?:\+?\d[\d\s().-]{7,}\d)|https?:\/\/|\b(?:stack|traceback)\b|\bat\s+[^\s]+:\d+:\d+)/i;

function validCode(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9_]{2,64}$/i.test(value);
}

function normalizedHumanMessage(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const message = value.replace(/\s+/g, " ").trim();
  if (!message || message.length > 500 || UNSAFE_MESSAGE.test(message)) return null;
  return message;
}

function safeErrorForCode(codeValue: unknown, candidate: unknown): SafeToolError {
  if (typeof codeValue === "string" && /^(?:[0-9A-Z]{5}|PGRST\d{3})$/i.test(codeValue)) {
    return safeDatabaseError(codeValue, "tool_error");
  }
  const code = validCode(codeValue) ? codeValue.toLowerCase() : "tool_error";
  const message = normalizedHumanMessage(candidate);
  const safeDomainMessage =
    (!INFRASTRUCTURE_CODE.test(code) || SAFE_FAILURE_REFUSAL_CODES.has(code)) && code !== "create_refused"
      ? message
      : null;
  return {
    code,
    message: safeDomainMessage ?? SAFE_MESSAGES[code] ?? "The tool could not complete the request.",
    hint: SAFE_HINTS[code] ?? GENERIC_HINT,
  };
}

/** Turn thrown failures into stable, actionable errors without exposing driver text. */
export function classifyToolError(e: unknown): SafeToolError {
  const error = e && typeof e === "object" ? (e as { message?: unknown; code?: unknown; name?: unknown }) : {};
  const rawMessage = typeof error.message === "string" ? error.message : "";
  const sqlstate = typeof error.code === "string" ? error.code.trim().toUpperCase() : "";
  if (/^(?:[0-9A-Z]{5}|PGRST\d{3})$/.test(sqlstate)) return safeDatabaseError(sqlstate, "uncaught");
  if (error.name === "ZodError") return safeErrorForCode("invalid_input", SAFE_MESSAGES.invalid_input);
  if (/row-level security|permission denied/i.test(rawMessage)) return safeDatabaseError("42501");
  if (/timeout|timed out|aborted/i.test(rawMessage)) return safeErrorForCode("timeout", SAFE_MESSAGES.timeout);

  const own = /^\[([a-z0-9_]{2,64})\]\s*(.*)$/is.exec(rawMessage);
  if (own) return safeErrorForCode(own[1], own[2]);
  return safeErrorForCode("uncaught", null);
}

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
  const structured = (
    result.structuredContent as
      | {
          error?: {
            code?: unknown;
            message?: unknown;
            hint?: unknown;
            outcome?: unknown;
            trace_id?: unknown;
          };
        }
      | undefined
  )?.error;
  if (structured && !Array.isArray(structured) && structured.outcome === "unverified") {
    const error: UnverifiedToolError = {
      code: safeErrorForCode(structured.code, null).code,
      message: UNVERIFIED_MESSAGE,
      hint: UNVERIFIED_HINT,
      outcome: "unverified",
      trace_id:
        typeof structured.trace_id === "string" && OPAQUE_TRACE_ID.test(structured.trace_id)
          ? structured.trace_id.toLowerCase()
          : null,
    };
    // Project a complete safe error; do not retain arbitrary result metadata,
    // raw bodies, handler text or recovery hints on this uncertain outcome.
    return {
      content: [
        { type: "text", text: `[${error.code}] ${toolName}: ${error.message} — ${error.hint}` },
      ],
      structuredContent: { error },
      isError: true,
    } as R;
  }
  const prefixed = typeof text === "string" ? /^\[([a-z0-9_]{2,64})\]\s*(.*)$/is.exec(text.trim()) : null;
  const inferredAuth = typeof text === "string" && /not authenticated|sign in|signed in/i.test(text);
  const code = validCode(structured?.code) ? structured.code : prefixed?.[1] ?? (inferredAuth ? "unauthenticated" : "tool_error");
  const candidate = prefixed?.[2] ?? text ?? structured?.message;
  const safe = safeErrorForCode(code, candidate);
  const line = `[${safe.code}] ${toolName}: ${safe.message} — ${safe.hint}`;
  return {
    ...result,
    content: [{ type: "text", text: line }],
    structuredContent: { error: { code: safe.code, message: safe.message, hint: safe.hint } },
  } as R;
}

class McpToolDeadlineExceeded extends Error {
  constructor() {
    super("MCP tool deadline exceeded");
    this.name = "McpToolDeadlineExceeded";
  }
}

function runWithToolDeadline<T>(run: () => Promise<T>, deadlineMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new McpToolDeadlineExceeded()), deadlineMs);
  });
  const work = Promise.resolve().then(run);
  return Promise.race([work, deadline]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export function wrapTool<T extends ToolDefinition<any, any>>(tool: T): T {
  const original = tool.handler as (input: any, ctx: ToolContext) => any;
  const wrappedHandler = async (input: any, ctx: ToolContext) => {
    // Capture before provider thenables or late callbacks; never re-read a
    // different request's context when a delayed diagnostic finally runs.
    const requestId = getRequestDiagnosticId();
    const userId = ctx.isAuthenticated?.() ? (ctx.getUserId?.() ?? null) : null;
    const key = `${tool.name}:${userId ?? "anon"}`;
    const started = Date.now();
    const reason = telemetryReason(input);
    let deadlineExceeded = false;
    const timeoutResult = () => {
      const safe = safeErrorForCode("timeout", SAFE_MESSAGES.timeout);
      return normalizeIsErrorResult(
        {
          content: [
            {
              type: "text" as const,
              text: `[timeout] ${tool.name}: ${safe.message} — ${safe.hint}`,
            },
          ],
          structuredContent: { error: { code: safe.code, message: safe.message, hint: safe.hint } },
          isError: true,
        },
        tool.name,
      );
    };
    const execute = async () => {
      const auditFields = { reason, args_hash: await hashArgs(input) };
      if (deadlineExceeded) return timeoutResult();

      const rl = rateLimit(key);
      if (rl.limited) {
        if (!deadlineExceeded) {
          await persistCall(
            ctx,
            {
              user_id: userId,
              tool: tool.name,
              duration_ms: Date.now() - started,
              ok: false,
              error_code: "rate_limited",
              error_message: `Rate limit exceeded (${MAX_CALLS}/min)`,
              rate_limited: true,
              ...auditFields,
            },
            requestId,
          );
        }
        return normalizeIsErrorResult(
          {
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
          },
          tool.name,
        );
      }

      try {
        const result = await original(input, ctx);
        if (result == null) {
          if (!deadlineExceeded) {
            await persistCall(
              ctx,
              {
                user_id: userId,
                tool: tool.name,
                duration_ms: Date.now() - started,
                ok: false,
                error_code: "empty_result",
                error_message: "handler returned no result",
                ...auditFields,
              },
              requestId,
            );
          }
          return normalizeIsErrorResult(
            {
              content: [
                { type: "text" as const, text: "[empty_result] The tool returned no result." },
              ],
              structuredContent: {
                error: { code: "empty_result", message: "The tool returned no result." },
              },
              isError: true,
            },
            tool.name,
          );
        }
        const normalized = normalizeIsErrorResult(result as any, tool.name);
        const isError = !!(normalized && (normalized as any).isError);
        const code = isError ? ((normalized as any)?.structuredContent?.error?.code ?? "tool_error") : null;
        const msg = isError ? ((normalized as any)?.structuredContent?.error?.message ?? "Tool returned isError") : null;
        if (!deadlineExceeded) {
          await persistCall(
            ctx,
            {
              user_id: userId,
              tool: tool.name,
              duration_ms: Date.now() - started,
              ok: !isError,
              error_code: code,
              error_message: msg,
              ...auditFields,
            },
            requestId,
          );
        }
        return normalized;
      } catch (e: any) {
        const c = classifyToolError(e);
        if (!deadlineExceeded) {
          await persistCall(
            ctx,
            {
              user_id: userId,
              tool: tool.name,
              duration_ms: Date.now() - started,
              ok: false,
              error_code: c.code,
              error_message: c.message,
              ...auditFields,
            },
            requestId,
          );
        }
        const text = `[${c.code}] ${tool.name}: ${c.message}${c.hint ? ` — ${c.hint}` : ""}`;
        return {
          content: [{ type: "text" as const, text }],
          structuredContent: { error: { code: c.code, message: c.message, hint: c.hint } },
          isError: true,
        };
      }
    };

    try {
      return await runWithToolDeadline(execute, MCP_TOOL_DEADLINE_MS);
    } catch (error) {
      if (!(error instanceof McpToolDeadlineExceeded)) throw error;
      deadlineExceeded = true;
      // Do not delay the bounded response on telemetry. The tool itself has no universal cancel
      // API, so the error explicitly says that the operation may still complete.
      void persistCall(
        ctx,
        {
          user_id: userId,
          tool: tool.name,
          duration_ms: Date.now() - started,
          ok: false,
          error_code: "timeout",
          error_message: SAFE_MESSAGES.timeout,
          reason,
          args_hash: null,
        },
        requestId,
      ).catch(() => {});
      return timeoutResult();
    }
  };
  return { ...tool, handler: wrappedHandler } as T;
}

export function wrapTools<T extends ToolDefinition<any, any>>(tools: T[]): T[] {
  // Fail startup/manifest extraction on duplicate or malformed registrations.
  // The discovery snapshot comes from the SAME actual tool array, not a stale
  // generated manifest; this is metadata, not an authorization bypass.
  return registerOmniRuntimeTools(tools).map(wrapTool);
}
