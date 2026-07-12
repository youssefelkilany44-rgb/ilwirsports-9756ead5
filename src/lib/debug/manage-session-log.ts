/**
 * manage-session-log
 *
 * Tiny in-memory ring buffer that records the sequence of manage-session
 * events on the client — lock mutations, realtime payloads on `sessions`,
 * and cache patches — so an admin can open the debug drawer inside the
 * session detail page and read exactly what happened, in order, when a
 * host reports "lock ejected me" or "chip didn't update".
 *
 * Not persisted. Not shipped anywhere. Cleared on hard refresh.
 * Safe for production: writes are cheap, reads are lazy, subscribers
 * are only wired inside the admin drawer.
 */

export type ManageSessionLogKind =
  | "lock:mutate"
  | "lock:success"
  | "lock:error"
  | "realtime:sessions"
  | "cache:patch"
  | "cache:invalidate"
  | "lock:retry-after-not-found"
  | "lock:auth-retry"
  | "hydration:mismatch";

export type ManageSessionLogEntry = {
  id: string;
  ts: number;
  sessionId: string;
  kind: ManageSessionLogKind;
  detail?: Record<string, unknown> | null;
};

const MAX = 200;
const buffer: ManageSessionLogEntry[] = [];
const listeners = new Set<() => void>();

function nextId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function logManageSession(
  sessionId: string,
  kind: ManageSessionLogKind,
  detail?: Record<string, unknown> | null,
) {
  buffer.push({ id: nextId(), ts: Date.now(), sessionId, kind, detail: detail ?? null });
  if (buffer.length > MAX) buffer.splice(0, buffer.length - MAX);
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      /* subscriber isolation */
    }
  }
}

export function getManageSessionLog(sessionId?: string): ManageSessionLogEntry[] {
  const arr = sessionId ? buffer.filter((e) => e.sessionId === sessionId) : buffer.slice();
  return arr.slice().reverse();
}

export function clearManageSessionLog(sessionId?: string) {
  if (!sessionId) {
    buffer.length = 0;
  } else {
    for (let i = buffer.length - 1; i >= 0; i--) {
      if (buffer[i].sessionId === sessionId) buffer.splice(i, 1);
    }
  }
  for (const cb of listeners) {
    try {
      cb();
    } catch {
      /* subscriber isolation */
    }
  }
}

export function subscribeManageSessionLog(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

let hydrationProbeInstalled = false;

/**
 * Dev-only guard for the sessions admin surface. React's hydration warning is
 * easy to miss in a noisy console, so mirror it with a scoped breadcrumb that
 * names the active session/admin containers without changing rendered HTML.
 */
export function installManageSessionHydrationProbe(source: string) {
  if (hydrationProbeInstalled) return;
  if (typeof window === "undefined") return;
  if (!import.meta.env.DEV) return;
  hydrationProbeInstalled = true;

  const originalError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const text = args
      .map((arg) => {
        if (typeof arg === "string") return arg;
        if (arg instanceof Error) return arg.message;
        try {
          return JSON.stringify(arg);
        } catch {
          return String(arg);
        }
      })
      .join(" ");

    const isHydrationWarning = /hydration|hydrated|server rendered HTML/i.test(text);
    const diffLines = text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => /^[-+]\s{2,}/.test(line));
    const isDevSourceOnlyMismatch =
      isHydrationWarning &&
      diffLines.length > 0 &&
      diffLines.every(
        (line) => /^[-+]\s+data-tsd-source=/.test(line) || /^[-+]\s+data-?$/.test(line),
      );

    if (isDevSourceOnlyMismatch) {
      const route = window.location.pathname;
      if (route.startsWith("/sessions")) {
        console.warn("[sessions-admin-hydration] ignored dev source-location attr mismatch", {
          source,
          route,
        });
        return;
      }
    }

    originalError(...args);

    if (!isHydrationWarning) return;
    const route = window.location.pathname;
    if (!route.startsWith("/sessions")) return;

    const adminRoot = document.querySelector<HTMLElement>("[data-session-admin-ui]");
    const lockButton = document.querySelector<HTMLElement>("[data-session-lock-button]");
    const detailRoot = document.querySelector<HTMLElement>("[data-session-detail-root]");
    const location = lockButton
      ? "ManageSessionSheet lock button"
      : adminRoot
        ? "session admin UI"
        : detailRoot
          ? "session detail root"
          : "sessions route";

    const sessionId = adminRoot?.dataset.sessionId ?? detailRoot?.dataset.sessionId ?? "unknown";
    logManageSession(sessionId, "hydration:mismatch", {
      source,
      route,
      location,
      message: text.slice(0, 500),
    });
    console.warn("[sessions-admin-hydration] mismatch detected", {
      source,
      route,
      location,
      sessionId,
    });
  };
}
