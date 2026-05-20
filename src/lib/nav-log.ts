/**
 * Scoped client-side navigation / auth logger.
 *
 * Always-on (no dev-flag), low-volume, prefixed so you can grep production
 * console output with `[nav]` to verify the post-login freeze is resolved.
 * No-op on the server. Best-effort, never throws.
 */
const PREFIX = "[nav]";

function ts(): string {
  try {
    return new Date().toISOString().slice(11, 23);
  } catch {
    return "";
  }
}

export function navLog(scope: string, message: string, data?: unknown): void {
  if (typeof console === "undefined") return;
  try {
    if (data !== undefined) {
      // eslint-disable-next-line no-console
      console.info(`${PREFIX} ${ts()} ${scope}: ${message}`, data);
    } else {
      // eslint-disable-next-line no-console
      console.info(`${PREFIX} ${ts()} ${scope}: ${message}`);
    }
  } catch {
    /* never let a log statement break the app */
  }
}
