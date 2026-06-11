/**
 * Shared utilities for translating raw PostgREST / Supabase errors into
 * friendly errors the UI can render without producing a blank screen.
 *
 * Safe to import from both server functions (to throw) and client code
 * (to inspect a caught error from `useQuery` / `useServerFn`).
 */

export type DataErrorCode =
  | "PERMISSION_DENIED"
  | "NOT_FOUND"
  | "RLS_VIOLATION"
  | "UNAUTHENTICATED"
  | "UNKNOWN";

/** UI intent hints for permission-denied sub-cases. The renderer can pick
 *  a tailored CTA (e.g. show a "Join club" button) based on the intent. */
export type DataErrorIntent =
  | "login"
  | "join-club"
  | "host-only"
  | "contact-support"
  | "back";

const PREFIX = "[DataError]";

export interface DataErrorShape {
  code: DataErrorCode;
  resource: string;
  message: string;
}

/** Encode a structured DataError into an Error.message string that survives
 *  the TanStack server-fn JSON envelope. */
function encode(shape: DataErrorShape): string {
  return `${PREFIX} ${shape.code}:${shape.resource} :: ${shape.message}`;
}

/** Decode an Error / string back into a DataErrorShape. Returns null when the
 *  error is not a known DataError. */
export function decodeDataError(err: unknown): DataErrorShape | null {
  const raw = typeof err === "string" ? err : (err as any)?.message;
  if (typeof raw !== "string" || !raw.startsWith(PREFIX)) return null;
  const body = raw.slice(PREFIX.length).trim();
  const match = body.match(/^([A-Z_]+):([^\s:]+)\s*::\s*(.*)$/);
  if (!match) return null;
  return {
    code: match[1] as DataErrorCode,
    resource: match[2],
    message: match[3],
  };
}

/** Extract a Postgres SQLSTATE code from a raw supabase/pg error object. */
function pgCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const c = (err as any).code;
  return typeof c === "string" ? c : null;
}

/** Pattern-match a raw PostgREST / pg error and classify it. Also recognizes
 *  the user-friendly RAISE EXCEPTION strings thrown by our SECURITY DEFINER
 *  functions (host_*, join_session, redeem_session_invite, ...). */
function classify(rawMessage: string, sqlstate?: string | null): DataErrorCode {
  const m = rawMessage.toLowerCase();
  // Auth must be checked BEFORE the generic 42501/permission-denied branch:
  // SECURITY DEFINER functions often raise "User must be authenticated" with
  // sqlstate 42501, but we want a login redirect, not a generic denial.
  if (
    m.includes("not authenticated") ||
    m.includes("must be authenticated") ||
    (m.includes("jwt") && m.includes("expired"))
  )
    return "UNAUTHENTICATED";
  if (sqlstate === "42501") return "PERMISSION_DENIED";
  if (m.includes("permission denied")) return "PERMISSION_DENIED";
  if (m.includes("row-level security") || m.includes("violates row-level"))
    return "RLS_VIOLATION";
  // SECURITY DEFINER friendly throws — treat as permission denied so the UI
  // shows the "you don't have access" copy instead of a raw pg trace.
  if (
    m.includes("only host") ||
    m.includes("only the host") ||
    m.includes("only the session host") ||
    m.includes("must be a member") ||
    m.includes("admin access required") ||
    m.includes("host approval required") ||
    m.includes("not allowed") ||
    m.includes("not authorized") ||
    m.startsWith("invalid or expired")
  )
    return "PERMISSION_DENIED";
  return "UNKNOWN";
}

/** Pick a more specific intent + copy for permission-denied sub-cases. */
function detailFor(code: DataErrorCode, rawMessage: string): {
  heading: string;
  userMessage: string;
  intent: DataErrorIntent;
  actionLabel: string;
} {
  const m = rawMessage.toLowerCase();
  if (code === "UNAUTHENTICATED") {
    return {
      heading: "Sign in required",
      userMessage: "Please sign in to continue.",
      intent: "login",
      actionLabel: "Sign in",
    };
  }
  if (code === "PERMISSION_DENIED") {
    if (m.includes("must be a member") || m.includes("join this club")) {
      return {
        heading: "Members only",
        userMessage: "Join this club to access this content.",
        intent: "join-club",
        actionLabel: "Join club",
      };
    }
    if (
      m.includes("only host") ||
      m.includes("only the host") ||
      m.includes("only the session host")
    ) {
      return {
        heading: "Host only",
        userMessage: "Only the session host can do this.",
        intent: "host-only",
        actionLabel: "Go back",
      };
    }
    return {
      heading: "Access Denied",
      userMessage:
        "You don't have access to this. If you think this is a mistake, contact support.",
      intent: "contact-support",
      actionLabel: "Contact Support",
    };
  }
  if (code === "RLS_VIOLATION") {
    return {
      heading: "Action not allowed",
      userMessage:
        "You can't perform this action with your current role. Contact an admin if you need access.",
      intent: "contact-support",
      actionLabel: "Contact Support",
    };
  }
  if (code === "NOT_FOUND") {
    return {
      heading: "Not found",
      userMessage: "That data could not be found.",
      intent: "back",
      actionLabel: "Go back",
    };
  }
  return {
    heading: "Something went wrong",
    userMessage: "We hit a snag loading this. Please try again in a moment.",
    intent: "back",
    actionLabel: "Go back",
  };
}

// Back-compat: simple message lookup used by older callers and tests.
const FRIENDLY: Record<DataErrorCode, string> = {
  PERMISSION_DENIED:
    "You don't have access to this. If you think this is a mistake, contact support.",
  NOT_FOUND: "That data could not be found.",
  RLS_VIOLATION:
    "You can't perform this action with your current role. Contact an admin if you need access.",
  UNAUTHENTICATED: "Your session has expired. Please sign in again.",
  UNKNOWN: "We hit a snag loading this. Please try again in a moment.",
};

/** Throw a friendly error from a server function. Pass the supabase error
 *  (or any thrown value) plus the human-readable resource name. */
export function throwFriendlyDataError(resource: string, err: unknown): never {
  const raw =
    (err as any)?.message ??
    (typeof err === "string" ? err : "") ??
    "Unknown error";
  const code = classify(String(raw), pgCode(err));
  throw new Error(encode({ code, resource, message: String(raw) }));
}

/** Convenience: throw if err is truthy, otherwise return. */
export function ensureNoDataError(resource: string, err: unknown): void {
  if (err) throwFriendlyDataError(resource, err);
}

/** Client helper — produce a user-facing message + machine code for any
 *  error caught from a server-fn / useQuery. */
export function getFriendlyDataError(err: unknown): {
  code: DataErrorCode;
  resource: string | null;
  userMessage: string;
  rawMessage: string;
  heading: string;
  intent: DataErrorIntent;
  actionLabel: string;
} {
  const decoded = decodeDataError(err);
  const code = decoded ? decoded.code : classify(
    String((err as any)?.message ?? (typeof err === "string" ? err : "Unknown error")),
    pgCode(err),
  );
  const rawMessage = decoded
    ? decoded.message
    : String((err as any)?.message ?? (typeof err === "string" ? err : "Unknown error"));
  const detail = detailFor(code, rawMessage);
  return {
    code,
    resource: decoded?.resource ?? null,
    userMessage: detail.userMessage,
    rawMessage,
    heading: detail.heading,
    intent: detail.intent,
    actionLabel: detail.actionLabel,
  };
}

export function isPermissionDenied(err: unknown): boolean {
  return getFriendlyDataError(err).code === "PERMISSION_DENIED";
}

/** Back-compat export for callers that just want the canonical short string. */
export function friendlyMessageFor(code: DataErrorCode): string {
  return FRIENDLY[code];
}
