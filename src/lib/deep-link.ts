/**
 * Deep-link resolution shared by the admin Deep-Link Testing Center,
 * the notification click handler, and the campaign composer URL preview.
 *
 * Single source of truth: every supported target type maps to a canonical
 * in-app route. Test it (see `deep-link.test.ts`) instead of duplicating
 * the table in the SW and the admin UI.
 */

export type DeepLinkTargetType =
  | "session"
  | "club"
  | "tournament"
  | "chat"
  | "deen"
  | "store"
  | "profile"
  | "notifications";

export type DeepLinkTarget = {
  type: DeepLinkTargetType;
  /** Slug, id or handle, depending on type. */
  id?: string | null;
};

export type ResolvedDeepLink = {
  /** Canonical app-relative path including leading slash. */
  path: string;
  /** Human label for admin UI. */
  label: string;
};

const REQUIRES_ID = new Set<DeepLinkTargetType>([
  "session",
  "club",
  "tournament",
  "profile",
]);

export function resolveDeepLink(target: DeepLinkTarget): ResolvedDeepLink {
  const { type, id } = target;

  if (REQUIRES_ID.has(type) && !id) {
    throw new Error(`Target type "${type}" requires an id`);
  }

  switch (type) {
    case "session":
      return { path: `/session/${id}`, label: `Session · ${id}` };
    case "club":
      return { path: `/club/${id}`, label: `Club · ${id}` };
    case "tournament":
      return { path: `/tournament/${id}`, label: `Tournament · ${id}` };
    case "chat":
      return {
        path: id ? `/chats?session=${encodeURIComponent(id)}` : "/chats",
        label: id ? `Chat · ${id}` : "Chats",
      };
    case "deen":
      return { path: "/deen", label: "Deen" };
    case "store":
      return {
        path: id ? `/store?product=${encodeURIComponent(id)}` : "/store",
        label: id ? `Store · ${id}` : "Store",
      };
    case "profile":
      return { path: `/u/${id}`, label: `Profile · @${id}` };
    case "notifications":
      return { path: "/notifications", label: "Notifications" };
  }
}

/** Decide whether the deep-link should open in-app or via window.location. */
export function isInstalledStandalone(): boolean {
  if (typeof window === "undefined") return false;
  // PWA standalone
  if (window.matchMedia?.("(display-mode: standalone)").matches) return true;
  // iOS Home-screen
  if ((window.navigator as { standalone?: boolean }).standalone === true) return true;
  // Capacitor / native shell
  const w = window as { Capacitor?: { isNativePlatform?: () => boolean } };
  if (w.Capacitor?.isNativePlatform?.()) return true;
  return false;
}

/** Whether `path` is same-origin and therefore safe to route in-app. */
export function isInternalPath(pathOrUrl: string): boolean {
  if (pathOrUrl.startsWith("/") && !pathOrUrl.startsWith("//")) return true;
  if (typeof window === "undefined") return false;
  try {
    const u = new URL(pathOrUrl, window.location.origin);
    return u.origin === window.location.origin;
  } catch {
    return false;
  }
}

export const ALL_DEEP_LINK_TYPES: DeepLinkTargetType[] = [
  "session",
  "club",
  "tournament",
  "chat",
  "deen",
  "store",
  "profile",
  "notifications",
];
