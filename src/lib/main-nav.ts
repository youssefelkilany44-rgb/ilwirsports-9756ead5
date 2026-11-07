import {
  BookOpen,
  Calendar,
  Home,
  Timer,
  MessageCircle,
  Shield,
  ShoppingBag,
  User,
  type LucideIcon,
} from "lucide-react";

export type MainNavAccent = "home" | "arena" | "sessions" | "chats" | "clubs" | "deen" | "store" | "profile";

export type MainNavItem = {
  to: "/" | "/arena" | "/sessions" | "/chats" | "/clubs" | "/deen" | "/store" | "/profile";
  label: "Home" | "Arena" | "Sessions" | "Chats" | "Clubs" | "Deen" | "Store" | "Profile";
  icon: LucideIcon;
  exact?: boolean;
  accent: MainNavAccent;
  ariaLabel?: string;
};

export const MAIN_NAV_TAB_COUNT = 8;
export const PRIMARY_NAV_MAX_COUNT = 5;

export const MAIN_NAV_ITEMS: readonly MainNavItem[] = [
  { to: "/", label: "Home", icon: Home, exact: true, accent: "home" },
  { to: "/arena", label: "Arena", icon: Timer, exact: true, accent: "arena", ariaLabel: "Open the free offline ILWIR Arena scoreboard" },
  { to: "/sessions", label: "Sessions", icon: Calendar, exact: false, accent: "sessions" },
  { to: "/chats", label: "Chats", icon: MessageCircle, exact: false, accent: "chats" },
  { to: "/clubs", label: "Clubs", icon: Shield, exact: false, accent: "clubs" },
  { to: "/deen", label: "Deen", icon: BookOpen, exact: false, accent: "deen" },
  { to: "/store", label: "Store", icon: ShoppingBag, exact: false, accent: "store" },
  { to: "/profile", label: "Profile", icon: User, exact: false, accent: "profile" },
];

// OWNER UPDATE 2026-11-07: Arena joins the original seven primary tabs, all accessible by a
// horizontal touch-target-safe scroll strip. Store and Deen remain primary, not behind More.
// ORIGINAL OWNER DECISION 2026-09-04: seven tabs were primary, Store among them.
//
// History, so nobody "fixes" this back. A measured audit at 375px found the seven-item
// bar rendering with inter-item gaps of 0, 0, -1, 0, 0, -1 — two pairs overlapping by a
// pixel, the rest touching. The response was to cut the bar to four primary items plus a
// More drawer (Apple caps an iPhone tab bar at five). The owner reversed that: Store is a
// revenue surface and does not belong behind a drawer, and neither does Deen.
//
// So the crowding is solved in the ROW, not by removing destinations. See the layout
// constraints in src/components/layout/BottomNav.tsx and the gate in
// src/test/bottom-nav-seven-tabs.test.ts, which asserts every gap is > 0 at 320, 375 and
// 414px. A gap of exactly zero passes a no-overflow check and still produces an ambiguous
// tap, so the assertion is on GAPS, never on overflow.
export const PRIMARY_NAV_ITEMS: readonly MainNavItem[] = MAIN_NAV_ITEMS;

// Kept as an empty tuple rather than deleted: BottomNav.tsx and its tests import it, and
// removing the export would break three call sites for no gain. An empty MORE list makes
// the More affordance render nothing, which is the intent.
export const MORE_NAV_ITEMS: readonly MainNavItem[] = [];

export function validateMainNavItems(items: readonly MainNavItem[] = MAIN_NAV_ITEMS) {
  const connectItems = items.filter(
    (item) =>
      item.to.toLowerCase().includes("connect") || item.label.toLowerCase().includes("connect"),
  );
  return {
    count: items.length,
    expectedCount: MAIN_NAV_TAB_COUNT,
    hasConnectTab: connectItems.length > 0,
    labels: items.map((item) => item.label),
    paths: items.map((item) => item.to),
  };
}
