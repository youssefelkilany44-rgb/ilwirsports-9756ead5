import {
  BookOpen,
  Calendar,
  Home,
  MessageCircle,
  Shield,
  ShoppingBag,
  User,
  type LucideIcon,
} from "lucide-react";

export type MainNavAccent = "home" | "sessions" | "chats" | "clubs" | "deen" | "store" | "profile";

export type MainNavItem = {
  to: "/" | "/sessions" | "/chats" | "/clubs" | "/deen" | "/store" | "/profile";
  label: "Home" | "Sessions" | "Chats" | "Clubs" | "Deen" | "Store" | "Profile";
  icon: LucideIcon;
  exact?: boolean;
  accent: MainNavAccent;
  ariaLabel?: string;
};

export const MAIN_NAV_TAB_COUNT = 7;
export const PRIMARY_NAV_MAX_COUNT = 5;

export const MAIN_NAV_ITEMS: readonly MainNavItem[] = [
  { to: "/", label: "Home", icon: Home, exact: true, accent: "home" },
  { to: "/sessions", label: "Sessions", icon: Calendar, exact: false, accent: "sessions" },
  { to: "/chats", label: "Chats", icon: MessageCircle, exact: false, accent: "chats" },
  { to: "/clubs", label: "Clubs", icon: Shield, exact: false, accent: "clubs" },
  { to: "/deen", label: "Deen", icon: BookOpen, exact: false, accent: "deen" },
  { to: "/store", label: "Store", icon: ShoppingBag, exact: false, accent: "store" },
  { to: "/profile", label: "Profile", icon: User, exact: false, accent: "profile" },
];

export const PRIMARY_NAV_ITEMS: readonly MainNavItem[] = MAIN_NAV_ITEMS.slice(0, 4); // Home, Sessions, Chats, Clubs
export const MORE_NAV_ITEMS: readonly MainNavItem[] = MAIN_NAV_ITEMS.slice(4); // Deen, Store, Profile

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
