/**
 * Deferred deep-link stash.
 *
 * If a user opens a premium link (e.g. /invite/A7K9QX-V8M3K2) without
 * being signed in, we park the intent in localStorage with a short TTL
 * and replay it after the next successful auth event. Keeps the user on
 * the cinematic landing instead of dumping them on a generic /login.
 */

const KEY = "ilwir.deeplink.v1";
const TTL_MS = 30 * 60 * 1000; // 30 minutes

export type DeepLinkIntent =
  | { kind: "invite"; token: string; href: string }
  | { kind: "session"; slug: string; href: string }
  | { kind: "join"; slug: string; href: string }
  | { kind: "club"; slug: string; href: string }
  | { kind: "generic"; href: string };

interface Stored {
  intent: DeepLinkIntent;
  storedAt: number;
}

function safeStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function stashDeepLink(intent: DeepLinkIntent): void {
  const s = safeStorage();
  if (!s) return;
  try {
    s.setItem(KEY, JSON.stringify({ intent, storedAt: Date.now() } satisfies Stored));
  } catch {
    /* quota / private mode — silently drop */
  }
}

export function peekDeepLink(): DeepLinkIntent | null {
  const s = safeStorage();
  if (!s) return null;
  try {
    const raw = s.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Stored;
    if (!parsed?.intent || typeof parsed.storedAt !== "number") {
      s.removeItem(KEY);
      return null;
    }
    if (Date.now() - parsed.storedAt > TTL_MS) {
      s.removeItem(KEY);
      return null;
    }
    return parsed.intent;
  } catch {
    return null;
  }
}

export function consumeDeepLink(): DeepLinkIntent | null {
  const intent = peekDeepLink();
  const s = safeStorage();
  if (s) {
    try {
      s.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }
  return intent;
}

export function clearDeepLink(): void {
  const s = safeStorage();
  if (!s) return;
  try {
    s.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
