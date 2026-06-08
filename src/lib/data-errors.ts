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

/** Pattern-match a raw PostgREST / pg error and classify it. Also recognizes
 *  the user-friendly RAISE EXCEPTION strings thrown by our SECURITY DEFINER
 *  functions (host_*, join_session, redeem_session_invite, ...). */
function classify(rawMessage: string): DataErrorCode {
  const m = rawMessage.toLowerCase();
  if (m.includes("not authenticated")) return "UNAUTHENTICATED";
  if (m.includes("jwt") && m.includes("expired")) return "UNAUTHENTICATED";
  if (m.includes("permission denied")) return "PERMISSION_DENIED";
  if (m.includes("row-level security") || m.includes("violates row-level"))
    return "RLS_VIOLATION";
  // SECURITY DEFINER friendly throws — treat as permission denied so the UI
  // shows the "you don't have access" copy instead of a raw pg trace.
  if (
    m.includes("only host") ||
    m.includes("only the host") ||
    m.includes("admin access required") ||
    m.includes("host approval required") ||
    m.includes("not allowed") ||
    m.includes("not authorized") ||
    m.startsWith("invalid or expired")
  )
    return "PERMISSION_DENIED";
  return "UNKNOWN";
}

const FRIENDLY: Record<DataErrorCode, string> = {
  PERMISSION_DENIED:
    "You don't have permission to view this data. If you believe this is a mistake, sign out and back in or contact an admin.",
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
  const code = classify(String(raw));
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
} {
  const decoded = decodeDataError(err);
  if (decoded) {
    return {
      code: decoded.code,
      resource: decoded.resource,
      userMessage: FRIENDLY[decoded.code],
      rawMessage: decoded.message,
    };
  }
  const raw =
    (err as any)?.message ?? (typeof err === "string" ? err : "Unknown error");
  const code = classify(String(raw));
  return {
    code,
    resource: null,
    userMessage: FRIENDLY[code],
    rawMessage: String(raw),
  };
}

export function isPermissionDenied(err: unknown): boolean {
  return getFriendlyDataError(err).code === "PERMISSION_DENIED";
}
