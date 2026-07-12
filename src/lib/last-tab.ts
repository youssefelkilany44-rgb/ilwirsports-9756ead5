// Tracks the most recently visited tab that was NOT a locked-feature screen,
// so the LockedExperience can offer a "Back to {tab}" control that restores
// the user's exact originating bottom-tab context.

import type { FeatureKey } from "@/lib/feature-flags";

export type TabRef = { path: string; label: string };

const KEY = "ilwir.lastEnabledTab";

// Map a pathname to the bottom-tab it belongs to.
const TABS: { match: (p: string) => boolean; path: string; label: string; feature?: FeatureKey }[] =
  [
    { match: (p) => p === "/", path: "/", label: "Home", feature: "home" },
    {
      match: (p) => p === "/sessions" || p.startsWith("/sessions/"),
      path: "/sessions",
      label: "Sessions",
      feature: "sessions",
    },
    {
      match: (p) => p === "/chats" || p.startsWith("/chats/"),
      path: "/chats",
      label: "Chats",
      feature: "chats",
    },
    {
      match: (p) => p === "/clubs" || p.startsWith("/clubs/"),
      path: "/clubs",
      label: "Clubs",
      feature: "clubs",
    },
    { match: (p) => p === "/deen" || p.startsWith("/deen/"), path: "/deen", label: "Deen" },
    {
      match: (p) =>
        p === "/store" ||
        p.startsWith("/store/") ||
        p.startsWith("/cart") ||
        p.startsWith("/checkout"),
      path: "/store",
      label: "Store",
      feature: "store",
    },
    {
      match: (p) => p === "/profile" || p.startsWith("/profile/") || p.startsWith("/orders"),
      path: "/profile",
      label: "Profile",
    },
    {
      match: (p) => p === "/tournaments" || p.startsWith("/tournaments/"),
      path: "/tournaments",
      label: "Tournaments",
      feature: "tournaments",
    },
  ];

export function tabForPath(pathname: string) {
  return TABS.find((t) => t.match(pathname));
}

export function rememberTab(pathname: string, flagsEnabled: Partial<Record<FeatureKey, boolean>>) {
  if (typeof window === "undefined") return;
  const tab = tabForPath(pathname);
  if (!tab) return;
  // Only remember tabs that are currently enabled (or have no feature gate)
  if (tab.feature && flagsEnabled[tab.feature] === false) return;
  try {
    sessionStorage.setItem(
      KEY,
      JSON.stringify({ path: tab.path, label: tab.label } satisfies TabRef),
    );
  } catch {
    /* ignore */
  }
}

export function getLastTab(excludeFeature?: FeatureKey): TabRef | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TabRef;
    if (excludeFeature) {
      const t = tabForPath(parsed.path);
      if (t?.feature === excludeFeature) return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
