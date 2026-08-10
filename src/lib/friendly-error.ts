/**
 * friendlyError — map any raw server/DB/guard error to safe user-facing copy.
 *
 * Never render `error.message`, PGRST codes, or internal guard codes
 * (HOST_GUARD_FAILED, SESSION_NOT_FOUND, etc.) to end users. Keep the real
 * error in console.error / telemetry for debugging.
 */

export type FriendlyErrorKind =
  | "not_found"
  | "auth"
  | "profile"
  | "restricted"
  | "locked"
  | "generic";

export type FriendlyError = {
  kind: FriendlyErrorKind;
  title: string;
  description: string;
};

const NOT_FOUND_PATTERNS = [
  /session not found/i,
  /no longer available/i,
  /pgrst116/i,
  /not[_ ]?found/i,
];

const AUTH_PATTERNS = [
  /unauthorized/i,
  /\bjwt\b/i,
  /\btoken\b/i,
  /expired/i,
  /no authorization/i,
  /sign ?in/i,
];

function extractMessage(err: unknown): string {
  if (!err) return "";
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message ?? "";
  if (typeof err === "object") {
    const errorRecord = err as Record<string, unknown>;
    return String(errorRecord.message ?? errorRecord.error ?? "");
  }
  return String(err);
}

/**
 * Convert any error into safe, human copy for the session / manage surfaces.
 * The raw error should still be logged via console.error / telemetry by the
 * caller before invoking this helper.
 */
export function friendlyError(err: unknown, fallbackAction = "update the session"): FriendlyError {
  const msg = extractMessage(err);
  const errorRecord =
    typeof err === "object" && err !== null ? (err as Record<string, unknown>) : undefined;
  const code = errorRecord?.code ?? errorRecord?.error ?? "";

  if (
    code === "NOT_FOUND" ||
    code === "SESSION_NOT_FOUND" ||
    NOT_FOUND_PATTERNS.some((r) => r.test(msg))
  ) {
    return {
      kind: "not_found",
      title: "This session isn't available",
      description: "It may have been removed or is no longer available.",
    };
  }

  if (AUTH_PATTERNS.some((r) => r.test(msg))) {
    return {
      kind: "auth",
      title: "Please sign in again",
      description: "Your session has expired. Sign in to continue.",
    };
  }

  if (/set your category|add your number/i.test(msg)) {
    return {
      kind: "profile",
      title: "Finish your player profile",
      description: "Add the requested player detail, then return here to join.",
    };
  }

  if (/for men only|for women only|player restriction/i.test(msg)) {
    return {
      kind: "restricted",
      title: "This session has a player restriction",
      description: "Your sports identity does not match this session's audience.",
    };
  }

  if (/joins are locked/i.test(msg)) {
    return {
      kind: "locked",
      title: "Joining is closed",
      description: "The host has locked new joins for this session.",
    };
  }

  return {
    kind: "generic",
    title: `Couldn't ${fallbackAction}`,
    description: "Something went wrong. Please try again.",
  };
}

/** Convenience for toast: `Couldn't <action> — please try again.` */
export function friendlyToast(
  err: unknown,
  action = "update the session",
): { title: string; description: string } {
  const f = friendlyError(err, action);
  return { title: f.title, description: f.description };
}
