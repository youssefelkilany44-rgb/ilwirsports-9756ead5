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

export const MAIN_NAV_ITEMS = [
  { to: "/", label: "Home", icon: Home, exact: true, accent: "home" },
  { to: "/sessions", label: "Sessions", icon: Calendar, accent: "sessions" },
  { to: "/chats", label: "Chats", icon: MessageCircle, accent: "chats" },
  { to: "/clubs", label: "Clubs", icon: Shield, accent: "clubs" },
  { to: "/deen", label: "Deen", icon: BookOpen, accent: "deen" },
  { to: "/store", label: "Store", icon: ShoppingBag, accent: "store" },
  { to: "/profile", label: "Profile", icon: User, accent: "profile" },
] as const satisfies readonly MainNavItem[];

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
