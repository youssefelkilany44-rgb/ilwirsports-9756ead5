import {
  createFileRoute,
  Link,
  Outlet,
  isRedirect,
  redirect,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { getMyStorePerms } from "@/lib/store-admin.functions";
import { AuthBootGate } from "@/components/auth/AuthBootGate";
import { FullPageLoader } from "@/components/ui/loading";
import { supabase } from "@/integrations/supabase/client";
import { getStaffRole } from "@/lib/admin.functions";
import {
  getAdminNavPrefs,
  setPinnedAdminTabs,
  setDiagnosticsCollapsed,
} from "@/lib/admin-nav-prefs.functions";
import { requireAdminSession } from "@/lib/admin-guard";
import { getLastAppPath } from "@/lib/last-app-path";
import { traceRedirect } from "@/lib/redirect-trace";
import {
  Sheet,
  SheetContent,
  SheetTrigger,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { LayoutDashboard, Flag, Users, Megaphone, Star, ShoppingBag, Receipt, CreditCard, Building2, QrCode, Truck, LineChart, ShieldCheck, ToggleRight, LogOut, Menu, Search, Bell, Command as CommandIcon, Plus, Activity, TrendingDown, Image as ImageIcon, Smartphone, BarChart3, Pin, PinOff, ChevronDown, ScrollText, CalendarDays, UserPlus, PlugZap, Tv } from "lucide-react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { toast } from "sonner";
import { reportClientError } from "@/lib/error-reporter";
import { translate } from "@/lib/i18n";
import { useAdminI18n as useI18n } from "@/lib/admin-i18n";

// Supabase persists browser sessions in localStorage. SSR has no session to
// authorize, so let the browser run beforeLoad on initial navigation too.
export const Route = createFileRoute("/admin")({
  ssr: false,
  // Hovering a nav link must not spend a server call. With the router's
  // `defaultPreload: "intent"` this route was re-running the staff gate on
  // every hover and touch, so a single slow answer could park the match in
  // error before the user even clicked.
  preload: false,
  // A child navigation (store tab → store tab) reuses the loaded layout. The
  // gate is re-checked when this window expires, not on every click.
  staleTime: 5 * 60_000,
  pendingComponent: () => <FullPageLoader label="Loading admin" />,
  head: () => ({
    meta: [{ title: "Admin · ILWIR" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  beforeLoad: async ({ location }) => {
    // Admin auth surfaces must never be guarded — they ARE how a user signs in.
    // Guarding them here would cause a redirect loop (/admin/login → /admin/login).
    const ADMIN_PUBLIC = new Set([
      "/admin/login",
      "/admin/forgot-password",
      "/admin/reset-password",
    ]);
    if (ADMIN_PUBLIC.has(location.pathname)) return;

    // On the client, wait for Supabase to restore the session from storage
    // before checking — otherwise a fresh navigation right after OAuth
    // bounces to /admin/login, whose own effect re-navigates back to
    // /admin, producing a redirect loop.
    if (typeof window !== "undefined") {
      const { authBoot } = await import("@/lib/auth-boot");
      await authBoot.ready();
    }

    const { userId } = await requireAdminSession("admin.beforeLoad", location.pathname);

    try {
      // Spec 017 FR-017-12 (D-018) kept the cold-reload spinner honest, but an
      // 8 s cap with no cache turned one slow answer into a console-wide
      // "Admin unavailable". The gate now answers from a 10-minute cache, caps
      // at 15 s, retries a timeout once, and falls back to the last known
      // answer before it ever gives up.
      const { ensureStaffAccess } = await import("@/lib/admin-staff-gate");
      const isStaff = await ensureStaffAccess({ userId, check: () => getStaffRole() });
      if (!isStaff) {
        traceRedirect("admin.beforeLoad", "/", {
          pathname: location.pathname,
          reason: "not-staff",
        });
        throw redirect({ to: "/" as any, search: { notice: "admin-only" } as any });
      }
    } catch (e: any) {
      if (isRedirect(e)) throw e;
      console.error("[admin] staff check failed", e);
      throw new Error(e?.message ?? "Failed to verify admin access");
    }
  },
  component: AdminShellGated,
  errorComponent: ({ error: rawError, reset }) => { const error = rawError instanceof Error ? rawError : new Error(String(rawError));
    // D3-F5 / D4-F4 — a deliberate denial is not a crash. A store_manager IS
    // staff, so beforeLoad lets them in; the read behind the page then refuses
    // them, and this boundary used to render "Admin unavailable" for that —
    // which sends an operator hunting a broken service instead of asking for a
    // role. Anything that is not a denial keeps the panel below, so a real
    // outage is never dressed up as a permission problem.
    if (isAdminDenied(error)) {
      return (
        <div className="min-h-dvh flex items-center justify-center bg-background p-6">
          <div className="w-full max-w-md">
            <AdminAccessDeniedNotice surface="this admin surface" error={error} />
            <Link to={"/admin/login" as any} className="tap-44 mt-4 inline-block text-sm text-emerald-300 underline">
              Go to admin sign-in
            </Link>
          </div>
        </div>
      );
    }
    const isLoop = /redirect loop/i.test(error.message);
    return (
      <div className="min-h-dvh flex items-center justify-center bg-background text-foreground p-6">
        <div className="max-w-md text-center space-y-3">
          <h1 className="text-xl font-semibold">Admin unavailable</h1>
          {isLoop ? (
            <>
              <p className="text-sm text-muted-foreground">
                You're viewing the admin area without an admin session. The preview iframe doesn't
                share cookies with your main browser tab, so you need to sign in here as a staff
                user to access
                <code className="mx-1 rounded bg-emerald-950/60 px-1 py-0.5 text-muted-foreground">
                  /admin/*
                </code>
                pages (including SEO Findings).
              </p>
              <p className="text-xs text-muted-foreground">
                Tip: opening the preview in a new tab usually fixes third-party-cookie issues with
                Google sign-in.
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              {/timed out/i.test(error.message)
                ? "The console could not confirm your staff role in time. You are still signed in — try again, or reload the page."
                : error.message}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={reset}
              className="tap-44 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-4 py-2 text-sm font-medium text-emerald-200 hover:bg-emerald-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
            >
              Try again
            </button>
            <Link
              to={"/admin/login" as any}
              className="tap-44 inline-block text-sm text-emerald-300 underline"
            >
              Go to admin sign-in
            </Link>
          </div>
        </div>
      </div>
    );
  },
});

import { AdminBreadcrumb } from "@/components/admin/AdminBreadcrumb";
import { HitpayLiveBanner } from "@/components/admin/HitpayLiveBanner";
import { useAdminRealtimeCoordinator } from "@/lib/admin-realtime-invalidate";
import {
  AdminAccessDeniedNotice,
  isAdminDenied,
} from "@/components/admin/AdminAccessDeniedNotice";

const NAV_SECTIONS: {
  label: string;
  purpose: string;
  items: { to: string; label: string; icon: any; exact?: boolean }[];
}[] = [
  {
    label: "Overview",
    purpose: "The day at a glance, and the switches that change the app.",
    items: [
      { to: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
      { to: "/admin/analytics", label: "Analytics", icon: LineChart },
      { to: "/admin/funnel", label: "Join Funnel", icon: TrendingDown },
      { to: "/admin/features", label: "Feature Control", icon: ToggleRight },
    ],
  },
  {
    label: "Store",
    purpose: "Products, collections, offers, promo codes, orders and shipping.",
    items: [
      { to: "/admin/store", label: "Store", icon: ShoppingBag, exact: true },
      { to: "/admin/store/products", label: "Products", icon: ShoppingBag },
      { to: "/admin/store/collections", label: "Collections", icon: ShoppingBag },
      { to: "/admin/store/homepage", label: "Store Homepage", icon: ShoppingBag },
      { to: "/admin/store/offers", label: "Offers", icon: ShoppingBag },
      { to: "/admin/store/bundles", label: "Bundles", icon: ShoppingBag },
      { to: "/admin/store/boosts", label: "Power-ups", icon: ShoppingBag },
      { to: "/admin/promo-codes", label: "Promo Codes", icon: Receipt },
      { to: "/admin/store/wishlist", label: "Wishlist", icon: ShoppingBag },
      { to: "/admin/orders", label: "Orders", icon: Receipt },
      { to: "/admin/shipping", label: "Shipping", icon: Truck },
      { to: "/admin/store/analytics", label: "Store Analytics", icon: BarChart3 },
      { to: "/admin/store/health", label: "Store Health", icon: Activity },
      { to: "/admin/store/feed-diff", label: "Feed Diff", icon: Receipt },
      { to: "/admin/store/audit", label: "Store Audit", icon: Receipt },
      { to: "/admin/store/versions", label: "Store Versions", icon: Receipt },
      { to: "/admin/store/media", label: "Media Library", icon: ShoppingBag },
      { to: "/admin/store/settings", label: "Store Settings", icon: ShieldCheck },
    ],
  },
  {
    label: "Payments",
    purpose: "HitPay sandbox or live settings, payment health, payouts and webhook deliveries.",
    items: [
      { to: "/admin/payments", label: "Payments & HitPay", icon: CreditCard },
      { to: "/admin/payments-health", label: "Payments Health", icon: Activity },
      { to: "/admin/payouts", label: "Payouts", icon: CreditCard },
      { to: "/admin/webhook-logs", label: "Webhook Logs", icon: ScrollText },
      { to: "/admin/sandbox-checklist", label: "Sandbox Checklist", icon: ShieldCheck },
    ],
  },
  {
    label: "Content",
    purpose: "Articles, article clusters, SEO findings and what search engines can index.",
    items: [
      { to: "/admin/articles", label: "Articles", icon: LineChart },
      { to: "/admin/article-agent", label: "AI Article Agent", icon: Activity },
      { to: "/admin/article-clusters", label: "Article Clusters", icon: LineChart },
      { to: "/admin/entity-backfill", label: "Entity Backfill", icon: LineChart },
      { to: "/admin/seo-insights", label: "SEO Insights", icon: LineChart },
      { to: "/admin/seo-findings", label: "SEO Findings", icon: LineChart },
      { to: "/admin/seo-audit", label: "SEO Audit", icon: LineChart },
      { to: "/admin/seo-scan", label: "SEO Scan", icon: LineChart },
      { to: "/admin/seo-hub-qa", label: "Hub QA", icon: LineChart },
      { to: "/admin/seo-dispatch", label: "SEO Dispatch", icon: LineChart },
    ],
  },
  {
    label: "Community",
    purpose: "Sessions, competitions, clubs, venues, reviews and the reports moderators act on.",
    items: [
      { to: "/admin/sessions", label: "Sessions", icon: CalendarDays },
      { to: "/admin/competitions", label: "Competitions", icon: Star },
      { to: "/admin/competitions/new", label: "New Competition", icon: Plus },
      { to: "/admin/match-viewing", label: "Match Viewing", icon: Tv },
      { to: "/admin/competitions-queue", label: "Competitions Queue", icon: Star },
      { to: "/admin/leagues", label: "Leagues", icon: Star },
      { to: "/admin/flex-disputes", label: "Flex Disputes", icon: Flag },
      { to: "/admin/organizers", label: "Organizers", icon: Users },
      { to: "/admin/clubs", label: "Clubs", icon: Building2 },
      { to: "/admin/venues", label: "Venues", icon: Building2 },
      { to: "/admin/venue-signals", label: "Venue Signals", icon: Building2 },
      { to: "/admin/venue-coverage", label: "Venue Coverage", icon: Building2 },
      { to: "/admin/venue-coverage-reports", label: "Coverage Reports", icon: BarChart3 },
      { to: "/admin/mosque-metrics", label: "Mosque Metrics", icon: BarChart3 },
      { to: "/admin/reviews", label: "Reviews", icon: Star },
      { to: "/admin/reports", label: "Reports", icon: Flag },
      { to: "/admin/attendance-anomalies", label: "Attendance Anomalies", icon: Flag },
      { to: "/admin/mvp", label: "MVP Audit", icon: Star },
      { to: "/admin/announcements", label: "Announcements", icon: Megaphone },
    ],
  },
  {
    label: "Members",
    purpose: "People, roles, sign-ups, invites, memberships and member support.",
    items: [
      { to: "/admin/users", label: "Users", icon: Users },
      { to: "/admin/signups", label: "Signups", icon: UserPlus },
      { to: "/admin/roles", label: "Roles", icon: ShieldCheck },
      { to: "/admin/memberships", label: "Memberships", icon: CreditCard },
      { to: "/admin/support", label: "Support", icon: Bell },
      { to: "/admin/reputation-verify", label: "Reputation Verify", icon: ShieldCheck },
      { to: "/admin/invite-tokens", label: "Invite Tokens", icon: ShieldCheck },
      { to: "/admin/invite-analytics", label: "Invite Analytics", icon: BarChart3 },
    ],
  },
  {
    label: "Growth",
    purpose: "Push and email campaigns, delivery health, installs and sponsors.",
    items: [
      { to: "/admin/notifications", label: "Push Notifications", icon: Bell },
      { to: "/admin/notifications/campaigns", label: "Campaign Center", icon: Megaphone },
      { to: "/admin/notifications/campaigns/status", label: "Campaign Status", icon: Megaphone },
      { to: "/admin/notifications/monitoring", label: "Delivery Monitoring", icon: BarChart3 },
      { to: "/admin/notifications/audit", label: "Notification Audit", icon: ScrollText },
      { to: "/admin/notifications/sw-failures", label: "Service Worker Failures", icon: Activity },
      { to: "/admin/notifications/deep-link-tester", label: "Deep-Link Tester", icon: Activity },
      { to: "/admin/session-edit-emails", label: "Session Edit Emails", icon: Bell },
      { to: "/admin/installs", label: "Install Analytics", icon: BarChart3 },
      { to: "/admin/qr", label: "Share & Promo QR Codes", icon: QrCode },
      { to: "/admin/sponsors", label: "Sponsors", icon: Building2 },

    ],
  },
  {
    label: "Ops",
    purpose: "Errors, performance, the audit trail, email health and app setup.",
    items: [
      { to: "/admin/perf", label: "Performance", icon: Activity },
      { to: "/admin/errors", label: "Client Errors", icon: Bell },
      { to: "/admin/connectors", label: "Connectors", icon: PlugZap },
      { to: "/admin/audit-log", label: "Audit Log", icon: ShieldCheck },
      { to: "/admin/security-findings", label: "Security Findings", icon: ShieldCheck },
      { to: "/admin/email-health", label: "Email Health", icon: Bell },
      { to: "/admin/pwa", label: "Install & Update", icon: Smartphone },
      { to: "/admin/branding", label: "App Identity", icon: ImageIcon },
      { to: "/admin/splash", label: "Splash Screen", icon: DiamondIcon },
    ],
  },
  {
    label: "Developer",
    purpose: "Diagnostics and audits for debugging. Collapsed by default.",
    items: [
      { to: "/admin/push-diagnostics", label: "Push Diagnostics", icon: Bell },
      { to: "/admin/diagnostics", label: "Admin Diagnostics", icon: ShieldCheck },
      { to: "/admin/operations-coverage", label: "Operations Coverage", icon: ShieldCheck },
      { to: "/admin/ai-calls", label: "AI Calls", icon: Activity },
      { to: "/admin/store/mcp-control", label: "Store MCP Control", icon: ShieldCheck },
      { to: "/admin/store/mcp-audit", label: "Store MCP Audit", icon: ShieldCheck },
      { to: "/admin/email-domains", label: "Email Domains", icon: Bell },
      { to: "/admin/auth-emails", label: "Auth Emails", icon: Bell },
      { to: "/admin/auth-email-diagnostics", label: "Auth Email Diagnostics", icon: Bell },
      { to: "/admin/play-page-audit", label: "Play Page Audit", icon: ShieldCheck },
      { to: "/admin/import-verify", label: "Import Verify", icon: LineChart },
      { to: "/admin/import-audit", label: "Import Audit", icon: Receipt },
      { to: "/admin/permissions-test", label: "Permissions Test", icon: ShieldCheck },
      { to: "/admin/authorization-outcomes", label: "Authorization Outcomes", icon: ShieldCheck },
      { to: "/admin/permission-denied-analytics", label: "Permission Denied Analytics", icon: BarChart3 },
      { to: "/admin/onboarding-diagnostics", label: "Onboarding & Grants", icon: ShieldCheck },
      { to: "/admin/personal-motivation-errors", label: "Motivation Errors", icon: Bell },
      { to: "/admin/xp-audit", label: "XP Audit", icon: ShieldCheck },
      { to: "/admin/dm-security", label: "DM Security", icon: ShieldCheck },
      { to: "/admin/debug", label: "Debug Panel", icon: ShieldCheck },
    ],
  },
];

/**
 * Admin routes deliberately kept out of the menu, each with its reason. The coverage test
 * (src/test/022-c3-a-admin-nav-coverage.test.ts) fails if a route is neither in NAV_SECTIONS nor
 * here, if an entry here has no route file, or if a reason is empty.
 */
const ADMIN_NAV_HIDDEN: Record<string, string> = {
  "/admin/login": "Sign-in gate. The admin shell sends signed-out visitors here.",
  "/admin/forgot-password": "Account recovery. Linked from the sign-in page.",
  "/admin/reset-password": "Account recovery. Opened from the reset email link.",
  "/admin/invite/$token": "Opened from an admin invite link, not from the menu.",
  "/admin/articles/$id": "Opened from a row on Articles.",
  "/admin/flex-disputes/$matchId": "Opened from a match row in the exceptions list on Competitions.",
  "/admin/leagues/$leagueId": "Opened from a row on Leagues.",
  "/admin/notifications/campaigns/$campaignId": "Opened from a campaign row on Delivery Monitoring.",
  "/admin/orders/$id": "Opened from a row on Orders.",
  "/admin/orders/$id/slip": "Packing slip for one order, opened from that order.",
  "/admin/audit": "Hard redirect kept for old bookmarks. It resolves to Audit Log.",
  "/admin/store/audit-events/$productId": "Opened from a product row on the Audit trail page.",
  "/admin/store/audit-trail": "Tab on the Store hub (open Store, then Audit trail).",
  "/admin/store/automation": "Tab on the Store hub (open Store, then Automation).",
  "/admin/store/brain": "Tab on the Store hub (open Store, then Brain).",
  "/admin/store/import": "Tab on the Store hub (open Store, then Import).",
  "/admin/store/jsonld-check": "Tab on the Store hub (open Store, then JSON-LD).",
  "/admin/store/pdp-check": "Tab on the Store hub (open Store, then PDP check).",
  "/admin/store/preview": "Storefront preview, opened from the store screens.",
  "/admin/store/preview/cart": "Storefront preview of the bag, opened from the store preview.",
  "/admin/store/preview/checkout": "Storefront preview of checkout, opened from the store preview.",
  "/admin/store/preview/order/$id": "Storefront preview of one order, opened from the store preview.",
  "/admin/store/preview/product/$slug": "Storefront preview of one product, opened from the store preview.",
  "/admin/support/$threadId": "Opened from a thread on Support.",
  "/admin/prayer-tz-debug": "Developer check of prayer time zones. Not a daily tool; engineers open it by URL.",
  "/admin/wishlist-alerts-preview": "Preview of the wishlist alert email. Engineers open it by URL.",
};


/**
 * Route → human label, reused by the breadcrumb so a crumb reads the same as
 * the sidebar entry it came from. Derived from NAV_SECTIONS rather than kept
 * as a second list, so adding an admin page cannot leave the crumb behind.
 */
const ADMIN_NAV_LABELS: Record<string, string> = Object.fromEntries(
  NAV_SECTIONS.flatMap((section) => section.items.map((item) => [item.to, item.label])),
);

function adminNavItemLabel(to: string, label: string, _t: (key: string) => string) {
  // Admin is English-only: ignore the visitor's app language.
  return to === "/admin/connectors" ? translate("en", "admin.connectors.nav") : label;
}

const DIAGNOSTICS_COLLAPSED_KEY = "admin:nav:diagnostics-collapsed";
const PINNED_TABS_KEY = "admin:nav:pinned-tabs";
const MAX_PINS = 8;

function readLocalPins(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(PINNED_TABS_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}
function writeLocalPins(next: string[]) {
  try {
    window.localStorage.setItem(PINNED_TABS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}
function readLocalDiagCollapsed(): boolean | null {
  if (typeof window === "undefined") return null;
  const v = window.localStorage.getItem(DIAGNOSTICS_COLLAPSED_KEY);
  if (v == null) return null;
  // "1" = collapsed (default), "0" = expanded
  return v === "1";
}
function writeLocalDiagCollapsed(collapsed: boolean) {
  try {
    window.localStorage.setItem(DIAGNOSTICS_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    /* ignore */
  }
}

/**
 * Pinned-tabs state. localStorage is the instant cache (so the row renders
 * before the network resolves); admin_preview_prefs is the source of truth
 * so pins follow the admin across devices.
 */
/**
 * Both sidebar preference hooks read the same admin_preview_prefs row on every
 * admin shell mount. Share the in-flight read so a mount fires one server call,
 * not two. The reference clears when the read settles, so the next mount
 * fetches fresh preferences. useEffect never runs during SSR, so this module
 * state is only ever populated per-browser, never shared across users.
 */
let navPrefsInflight: Promise<any> | null = null;
function readAdminNavPrefsOnce(getPrefsFn: (args: any) => Promise<any>): Promise<any> {
  if (!navPrefsInflight) {
    navPrefsInflight = getPrefsFn({}).finally(() => {
      navPrefsInflight = null;
    });
  }
  return navPrefsInflight;
}

export function usePinnedTabs() {
  const [pinned, setPinned] = useState<string[]>(() => readLocalPins());
  const hydratedRef = useRef(false);
  const getPrefsFn = useServerFn(getAdminNavPrefs);
  const setPinsFn = useServerFn(setPinnedAdminTabs);

  useEffect(() => {
    let cancelled = false;
    readAdminNavPrefsOnce(getPrefsFn)
      .then((res: any) => {
        if (cancelled) return;
        hydratedRef.current = true;
        const remote = (res?.pinned ?? []) as string[];
        setPinned(remote);
        writeLocalPins(remote);
      })
      .catch(() => {
        void reportClientError({
          source: "admin-nav-preferences",
          message: "Pinned navigation preferences could not be loaded; local preferences remain active.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [getPrefsFn]);

  const persist = (next: string[]) => {
    setPinned(next);
    writeLocalPins(next);
    setPinsFn({ data: { pinned: next } }).catch(() => {
      toast.error("Saved on this device. Preference sync failed; retry later.");
      void reportClientError({
        source: "admin-nav-preferences",
        message: "Pinned navigation preferences could not be synced.",
      });
    });
  };

  const toggle = (to: string) =>
    persist(
      pinned.includes(to) ? pinned.filter((p) => p !== to) : [...pinned, to].slice(0, MAX_PINS),
    );

  return { pinned, toggle, isPinned: (to: string) => pinned.includes(to) };
}

export function useDiagnosticsCollapsed() {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    const v = readLocalDiagCollapsed();
    return v == null ? true : v;
  });
  const getPrefsFn = useServerFn(getAdminNavPrefs);
  const setCollapsedFn = useServerFn(setDiagnosticsCollapsed);

  useEffect(() => {
    let cancelled = false;
    readAdminNavPrefsOnce(getPrefsFn)
      .then((res: any) => {
        if (cancelled) return;
        const remote = typeof res?.diagnosticsCollapsed === "boolean" ? res.diagnosticsCollapsed : true;
        setCollapsed(remote);
        writeLocalDiagCollapsed(remote);
      })
      .catch(() => {
        void reportClientError({
          source: "admin-diagnostics-preference",
          message: "Diagnostics display preference could not be loaded; the device setting remains active.",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [getPrefsFn]);

  const set = (next: boolean) => {
    setCollapsed(next);
    writeLocalDiagCollapsed(next);
    setCollapsedFn({ data: { collapsed: next } }).catch(() => {
      toast.error("Saved on this device. Preference sync failed; retry later.");
      void reportClientError({
        source: "admin-diagnostics-preference",
        message: "Diagnostics display preference could not be synced.",
      });
    });
  };

  return { collapsed, set, toggle: () => set(!collapsed) };
}

const QUICK_ACTIONS: { label: string; to: string; icon: any; shortcut?: string }[] = [
  { label: "New product", to: "/admin/store/products", icon: Plus },
  { label: "New announcement", to: "/admin/announcements", icon: Megaphone },
  { label: "New sponsor", to: "/admin/sponsors", icon: Building2 },
  { label: "Review reports", to: "/admin/reports", icon: Flag },
];

function SidebarBody({ onNavigate, onLogout }: { onNavigate?: () => void; onLogout: () => void }) {
  const [query, setQuery] = useState("");
  const { t } = useI18n();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { pinned, toggle: togglePin, isPinned } = usePinnedTabs();
  const { collapsed: diagCollapsed, toggle: toggleDiag } = useDiagnosticsCollapsed();
  const diagOpen = !diagCollapsed;

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    const sections = NAV_SECTIONS;
    if (!q) return sections.filter((section) => section.items.length > 0);
    return sections.map((s) => ({
      ...s,
      items: s.items.filter(
        (i) =>
          i.label.toLowerCase().includes(q) ||
          adminNavItemLabel(i.to, i.label, t).toLowerCase().includes(q) ||
          i.to.toLowerCase().includes(q) ||
          s.label.toLowerCase().includes(q),
      ),
    })).filter((s) => s.items.length > 0);
  }, [q, t]);

  const allItems = useMemo(() => NAV_SECTIONS.flatMap((s) => s.items), []);
  const pinnedItems = pinned
    .map((to) => allItems.find((i) => i.to === to))
    .filter((x): x is (typeof allItems)[number] => Boolean(x));

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 px-5 pb-4 pt-5">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-emerald-400/30 to-emerald-700/20 ring-1 ring-emerald-400/30">
          <span className="font-display text-sm font-black text-muted-foreground">IL</span>
        </div>
        <div className="min-w-0">
          <p className="font-display text-sm font-bold tracking-wide text-foreground">
            ILWIR Admin
          </p>
          <p className="text-[10px] uppercase tracking-[0.18em] text-muted-foreground">Operations</p>
        </div>
      </div>

      <div className="px-3 pb-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search admin…"
          aria-label="Search admin sections"
          className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-emerald-400/50 focus:outline-none"
        />
      </div>

      {pinnedItems.length > 0 && !q && (
        <div className="px-3 pb-3">
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Pinned
          </p>
          <div className="flex flex-wrap gap-1.5 px-1">
            {pinnedItems.map((n) => (
              <Link
                key={n.to}
                to={n.to as any}
                onClick={onNavigate}
                activeOptions={{ exact: !!n.exact }}
                className="group inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground/70 hover:border-emerald-400/30 hover:text-foreground"
                activeProps={{
                  className: "border-emerald-400/40 bg-emerald-500/15 text-foreground",
                }}
              >
                <n.icon className="h-3 w-3" />
                <span className="truncate max-w-[100px]">{adminNavItemLabel(n.to, n.label, t)}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4">
        {filtered.length === 0 && (
          <p className="px-3 py-6 text-center text-xs text-muted-foreground">
            No matches for "{query}".
          </p>
        )}
        {filtered.map((section) => {
          const isDiag = section.label === "Developer";
          const hasActiveRoute = section.items.some(
            (item) => pathname === item.to || pathname.startsWith(`${item.to}/`),
          );
          const showItems = !isDiag || diagOpen || hasActiveRoute || !!q;
          return (
            <div key={section.label}>
              {isDiag ? (
                <button
                  type="button"
                  onClick={toggleDiag}
                  className="flex w-full items-center justify-between px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground hover:text-muted-foreground"
                  aria-expanded={showItems}
                >
                  <span>{section.label}</span>
                  <ChevronDown
                    className={`h-3 w-3 transition-transform ${showItems ? "rotate-180" : ""}`}
                  />
                </button>
              ) : (
                <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                  {section.label}
                </p>
              )}
              {showItems && section.purpose && (
                <p className="px-3 -mt-1 pb-2 text-[11px] leading-snug text-muted-foreground/80">{section.purpose}</p>
              )}
              {showItems && (
                <div className="flex flex-col gap-0.5">
                  {section.items.map((n) => {
                    const pinnedNow = isPinned(n.to);
                    const label = adminNavItemLabel(n.to, n.label, t);
                    return (
                      <div key={n.to} className="group/row relative flex items-center">
                        <Link
                          to={n.to as any}
                          onClick={onNavigate}
                          activeOptions={{ exact: !!n.exact }}
                          className="group relative flex flex-1 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-foreground/60 transition-colors hover:bg-emerald-500/5 hover:text-foreground"
                          activeProps={{
                            className:
                              "bg-emerald-500/10 text-foreground ring-1 ring-inset ring-emerald-400/20 shadow-[inset_2px_0_0_0_rgb(52,211,153)]",
                          }}
                        >
                          <n.icon className="h-4 w-4 text-emerald-300/70 transition group-hover:text-muted-foreground" />
                          <span className="truncate">{label}</span>
                        </Link>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            togglePin(n.to);
                          }}
                          aria-label={
                            n.to === "/admin/connectors"
                              ? pinnedNow
                                ? t("admin.connectors.unpin", { label })
                                : t("admin.connectors.pin", { label })
                              : pinnedNow
                                ? `Unpin ${n.label}`
                                : `Pin ${n.label}`
                          }
                          title={
                            n.to === "/admin/connectors"
                              ? pinnedNow
                                ? t("admin.connectors.unpinTitle")
                                : t("admin.connectors.pinTitle")
                              : pinnedNow
                                ? "Unpin from top"
                                : "Pin to top"
                          }
                          className={`mr-1 grid h-6 w-6 place-items-center rounded text-muted-foreground transition hover:bg-emerald-500/10 hover:text-muted-foreground ${
                            pinnedNow
                              ? "text-emerald-300"
                              : "opacity-0 group-hover/row:opacity-100 focus:opacity-100"
                          }`}
                        >
                          {pinnedNow ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-border px-3 py-3 space-y-1">
        <button
          type="button"
          data-testid="admin-sidebar-back-to-app"
          aria-label="Back to app — return to your last visited page"
          onClick={() => {
            const dest = getLastAppPath();
            onNavigate?.();
            window.location.assign(dest);
          }}
          className="flex w-full min-h-11 items-center gap-3 rounded-lg px-3 py-3 text-sm text-muted-foreground/80 transition hover:bg-emerald-500/10 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70"
        >
          <LayoutDashboard className="h-4 w-4" aria-hidden /> Back to app
        </button>
        <button
          type="button"
          aria-label="Sign out of admin"
          onClick={onLogout}
          className="flex w-full min-h-11 items-center gap-3 rounded-lg px-3 py-3 text-sm text-muted-foreground transition hover:bg-rose-500/10 hover:text-rose-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400/70"
        >
          <LogOut className="h-4 w-4" aria-hidden /> Sign out
        </button>
      </div>
    </div>
  );
}

function AdminShell() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useAdminRealtimeCoordinator();

  // Close mobile sheet on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  // Keyboard shortcut for command palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const allNavItems = useMemo(
    () => NAV_SECTIONS.flatMap((s) => s.items.map((i) => ({ ...i, section: s.label }))),
    [],
  );

  async function logout() {
    await supabase.auth.signOut();
    navigate({ to: "/admin/login" as any });
  }

  function go(to: string) {
    setPaletteOpen(false);
    navigate({ to: to as any });
  }

  return (
    <div
      data-protected-shell="admin"
      data-tab-accent="admin"
      className="admin-shell min-h-dvh bg-background text-foreground [background-image:radial-gradient(60rem_40rem_at_-10%_-10%,rgba(16,185,129,0.06),transparent_60%),radial-gradient(50rem_30rem_at_110%_10%,rgba(16,185,129,0.04),transparent_60%)]"
    >
      <div className="flex">
        {/* Desktop sidebar */}
        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-border bg-card backdrop-blur-xl md:flex md:flex-col">
          <SidebarBody onLogout={logout} />
        </aside>

        <div className="flex min-h-dvh min-w-0 flex-1 flex-col">
          {/* Top header */}
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-xl md:px-6">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <button
                  className="grid min-h-11 min-w-11 place-items-center rounded-lg border border-border bg-card text-muted-foreground transition hover:bg-emerald-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 md:hidden"
                  aria-label="Open admin navigation menu"
                  aria-haspopup="dialog"
                  aria-expanded={mobileOpen}
                >
                  <Menu className="h-4 w-4" />
                </button>
              </SheetTrigger>
              <SheetContent
                side="left"
                className="w-72 overflow-y-auto border-border bg-background p-0 text-foreground"
              >
                <VisuallyHidden>
                  <SheetTitle>Admin navigation</SheetTitle>
                  <SheetDescription>Browse admin sections and quick actions</SheetDescription>
                </VisuallyHidden>
                <SidebarBody onLogout={logout} onNavigate={() => setMobileOpen(false)} />
              </SheetContent>
            </Sheet>

            {/* Up one level inside admin — the sidebar and "App" both jump you
                somewhere else; this is the only control that walks the admin
                hierarchy back toward the dashboard. */}
            <AdminBreadcrumb
              pathname={pathname}
              labels={{ ...ADMIN_NAV_LABELS, "/admin/connectors": t("admin.connectors.nav") }}
            />

            {/* Global Back-to-app toggle — always visible in admin shell */}
            <button
              type="button"
              data-testid="admin-back-to-app"
              onClick={() => navigate({ to: getLastAppPath() as any })}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-muted-foreground transition hover:bg-emerald-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              aria-label="Back to app — return to your last visited page"
              title="Back to app"
            >
              <LayoutDashboard className="h-4 w-4" aria-hidden />
              <span>App</span>
            </button>

            {/* Command palette trigger */}
            <button
              onClick={() => setPaletteOpen(true)}
              className="group relative flex min-h-11 max-w-md flex-1 items-center gap-2 rounded-lg border border-border bg-card px-3 text-left text-sm text-muted-foreground transition hover:border-emerald-core/30 hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/70 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              aria-label="Open command palette"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className="truncate">Search or jump to…</span>
              <kbd className="pointer-events-none ml-auto hidden items-center gap-1 rounded border border-border bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground sm:inline-flex">
                <CommandIcon className="h-3 w-3" />K
              </kbd>
            </button>

            <div className="ml-auto flex items-center gap-2">
              <Link
                to="/admin/notifications/campaigns"
                aria-label="Open notification center"
                title="Notification center"
                className="relative grid min-h-11 min-w-11 place-items-center rounded-lg border border-border bg-card text-muted-foreground transition hover:bg-emerald-core/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow/70 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Bell className="h-4 w-4" />
              </Link>
              <div className="hidden h-9 items-center gap-2 rounded-lg border border-border bg-card px-2.5 sm:flex">
                <div className="grid h-6 w-6 place-items-center rounded-full bg-emerald-500/20 text-[11px] font-bold text-muted-foreground">
                  A
                </div>
                <span className="text-xs text-muted-foreground">Staff</span>
              </div>
            </div>
          </header>

          <HitpayLiveBanner />
          <main className="min-w-0 flex-1 animate-fade-in overflow-x-hidden">
            <ReportingErrorBoundary
              source="admin-outlet"
              fallback={({ error, reset }) => (
                <div
                  role="alert"
                  data-testid="admin-outlet-error-fallback"
                  className="mx-auto my-10 max-w-lg rounded-2xl border border-amber-400/35 bg-card p-6 text-foreground shadow-lg"
                >
                  <h2 className="font-display text-lg font-bold">This admin panel hit an error</h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {error?.message || "An unexpected error occurred while loading this page."}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={reset}
                      className="min-h-11 rounded-full bg-emerald-500 px-4 text-xs font-semibold text-black hover:bg-emerald-400"
                    >
                      Try again
                    </button>
                    <Link
                      to="/admin"
                      className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-xs font-semibold text-foreground hover:border-emerald-400/50"
                    >
                      Back to Admin Dashboard
                    </Link>
                  </div>
                </div>
              )}
            >
              <Outlet />
            </ReportingErrorBoundary>
          </main>
        </div>
      </div>

      {/* Command palette */}
      <CommandDialog open={paletteOpen} onOpenChange={setPaletteOpen}>
        <CommandInput placeholder="Type a command or search…" />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          {NAV_SECTIONS.map((section) => (
            <CommandGroup key={section.label} heading={section.label}>
              {section.items.map((n) => (
                <CommandItem
                  key={n.to}
                  value={`${n.label} ${section.label}`}
                  onSelect={() => go(n.to)}
                >
                  <n.icon className="h-4 w-4 text-emerald-300/80" />
                  <span>{adminNavItemLabel(n.to, n.label, t)}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
          <CommandSeparator />
          <CommandGroup heading="Quick actions">
            {QUICK_ACTIONS.map((a) => (
              <CommandItem key={a.label} value={a.label} onSelect={() => go(a.to)}>
                <a.icon className="h-4 w-4 text-emerald-300/80" />
                <span>{a.label}</span>
              </CommandItem>
            ))}
            <CommandItem
              value="Sign out"
              onSelect={() => {
                setPaletteOpen(false);
                logout();
              }}
            >
              <LogOut className="h-4 w-4 text-rose-300" />
              <span>Sign out</span>
              <CommandShortcut>⇧⌘Q</CommandShortcut>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </div>
  );
}

function AdminShellGated() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  if (
    pathname === "/admin/login" ||
    pathname === "/admin/forgot-password" ||
    pathname === "/admin/reset-password"
  ) {
    return <Outlet />;
  }
  return (
    <AuthBootGate label="Loading admin">
      <AdminShell />
    </AuthBootGate>
  );
}
