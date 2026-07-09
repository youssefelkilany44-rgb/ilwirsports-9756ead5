/**
 * Map MCP tool error codes / navigation failures to short, actionable,
 * user-facing copy. Never surface raw error messages or codes in UI —
 * pass errors through `mcpErrorMessage` first.
 *
 * The paired codes come from `_telemetry.ts` (`rate_limited`, `uncaught`),
 * `_admin.ts` (`unauthenticated`, `forbidden`, `not_admin`), and generic
 * tool `errorResult(..., code)` returns.
 */

export type McpErrorLike =
  | string
  | { code?: string; message?: string }
  | { structuredContent?: { error?: { code?: string; message?: string } } }
  | null
  | undefined;

const MAP: Record<string, { title: string; description: string }> = {
  rate_limited: {
    title: "Too many requests",
    description: "You're calling this tool too often. Wait a minute and try again.",
  },
  unauthenticated: {
    title: "Please sign in",
    description: "This action needs an active session. Sign in and retry.",
  },
  forbidden: {
    title: "Not allowed",
    description: "Your account can't run this action.",
  },
  not_admin: {
    title: "Admins only",
    description: "This tool is restricted to admin accounts.",
  },
  uncaught: {
    title: "Something went wrong",
    description: "The tool failed unexpectedly. Please try again.",
  },
  navigation_blocked: {
    title: "Navigation blocked",
    description: "Your browser blocked opening that link. Copy the address or allow pop-ups.",
  },
  navigation_failed: {
    title: "Couldn't open link",
    description: "We couldn't open that page. Check your connection and try again.",
  },
};

function extract(err: McpErrorLike): { code?: string; message?: string } {
  if (!err) return {};
  if (typeof err === "string") return { message: err };
  const anyErr = err as any;
  const inner = anyErr?.structuredContent?.error;
  return {
    code: inner?.code ?? anyErr?.code,
    message: inner?.message ?? anyErr?.message,
  };
}

export function mcpErrorMessage(err: McpErrorLike, fallbackAction = "run this action") {
  const { code } = extract(err);
  if (code && MAP[code]) return MAP[code];
  return {
    title: `Couldn't ${fallbackAction}`,
    description: "Something went wrong. Please try again.",
  };
}

/** Convenience for navigation-open failures (window.open === null, blocked, etc.). */
export function navigationErrorMessage(kind: "blocked" | "failed" = "failed") {
  return MAP[kind === "blocked" ? "navigation_blocked" : "navigation_failed"];
}
