/**
 * Protocol-level contract for MCP tool errors (D9).
 *
 * The MCP SDK (1.28) validates `tools/call` arguments before the handler runs. A failure comes back as
 * an `isError` result whose text is `MCP error -32602: Input validation error: Invalid arguments for
 * tool <name>: <zod issues JSON>`. That text breaks the `[code] tool: message — hint` contract, so this
 * module rewrites that one shape into `[invalid_input]` text. Everything else passes through unchanged.
 *
 * Only finite POST answers are read. A GET SSE stream is returned as it is, so it never blocks.
 */

const VALIDATION_TEXT = /^MCP error -32602: Input validation error: Invalid arguments for tool ([a-z0-9_]{2,64}): ([\s\S]*)$/;
const CODE_LINE = /^\[[a-z0-9_]{2,64}\] /;
const HINT = "Check the tool's input schema and resend corrected arguments.";

type ZodIssueLike = { path?: unknown[]; message?: unknown };

/** Turn the SDK's zod issues (JSON or raw text) into a short "field: message; …" summary. */
export function summarizeValidationDetail(raw: string): string {
  try {
    const issues = JSON.parse(raw) as ZodIssueLike[];
    if (Array.isArray(issues) && issues.length > 0) {
      return issues
        .map((i) => {
          const path = Array.isArray(i.path) && i.path.length > 0 ? i.path.join(".") : "arguments";
          const message = typeof i.message === "string" ? i.message : "is invalid";
          return `${path}: ${message}`;
        })
        .join("; ");
    }
  } catch {
    /* fall through to the raw text */
  }
  return raw.replace(/\s+/g, " ").trim().slice(0, 300) || "arguments are invalid";
}

/** Rewrite one JSON-RPC message when it is an SDK input-validation tool result. Returns null if untouched. */
export function rewriteValidationMessage(message: unknown): unknown | null {
  const msg = message as { result?: { isError?: unknown; content?: Array<{ type?: string; text?: unknown }> } };
  const result = msg?.result;
  if (!result || result.isError !== true || !Array.isArray(result.content)) return null;
  const first = result.content[0];
  if (!first || first.type !== "text" || typeof first.text !== "string") return null;
  const match = VALIDATION_TEXT.exec(first.text);
  if (!match) return null;
  const [, tool, raw] = match;
  const detail = summarizeValidationDetail(raw);
  const text = `[invalid_input] ${tool}: ${detail} — ${HINT}`;
  if (CODE_LINE.test(text) === false) return null; // defensive: never emit an uncoded line
  return {
    ...(msg as object),
    result: {
      ...result,
      content: [{ type: "text", text }, ...result.content.slice(1)],
      structuredContent: { error: { code: "invalid_input", message: detail, hint: HINT } },
      isError: true,
    },
  };
}

/** Rewrite every message in one SSE event or JSON body. */
function rewriteBody(body: string, contentType: string): string | null {
  let changed = false;
  if (contentType.includes("text/event-stream")) {
    const out = body.split(/\n\n/).map((event) => {
      const lines = event.split("\n");
      return lines
        .map((line) => {
          if (!line.startsWith("data:")) return line;
          const json = line.slice(5).trim();
          try {
            const rewritten = rewriteValidationMessage(JSON.parse(json));
            if (!rewritten) return line;
            changed = true;
            return `data: ${JSON.stringify(rewritten)}`;
          } catch {
            return line;
          }
        })
        .join("\n");
    });
    return changed ? out.join("\n\n") : null;
  }
  if (contentType.includes("application/json")) {
    try {
      const parsed = JSON.parse(body) as unknown;
      const list = Array.isArray(parsed) ? parsed : [parsed];
      const rewritten = list.map((m) => {
        const r = rewriteValidationMessage(m);
        if (r) changed = true;
        return r ?? m;
      });
      return changed ? JSON.stringify(Array.isArray(parsed) ? rewritten : rewritten[0]) : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Wrap the protocol handler's answer. Only POST answers are buffered; anything else (GET SSE streams,
 * 401 challenges, 405s) is returned untouched.
 */
export async function normalizeMcpToolErrorResponse(request: Request, response: Response): Promise<Response> {
  if (request.method !== "POST") return response;
  const contentType = response.headers.get("Content-Type") ?? "";
  if (!contentType.includes("text/event-stream") && !contentType.includes("application/json")) return response;
  const body = await response.text();
  const rewritten = rewriteBody(body, contentType);
  const headers = new Headers(response.headers);
  headers.delete("Content-Length");
  return new Response(rewritten ?? body, { status: response.status, statusText: response.statusText, headers });
}
