import { useEffect, useState, useCallback, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type Platform = "ios" | "android" | "desktop" | "other";
export type BrowserKind =
  | "safari"
  | "chrome"
  | "edge"
  | "brave"
  | "samsung"
  | "firefox"
  | "opera"
  | "webview"
  | "other";

const LS_KEY = "ilwir.pwa.install.v1";
const SESSION_KEY = "ilwir.pwa.session.count";
const PAGE_VIEW_KEY = "ilwir.pwa.pageview.count";
const ENGAGED_KEY = "ilwir.pwa.engaged";

// Progressive cooldown ladder: 1st dismissal → 24h, 2nd → 3d, 3rd → 7d, 4th+ → 30d.
const COOLDOWN_LADDER_MS = [24 * 3600_000, 3 * 86400_000, 7 * 86400_000, 30 * 86400_000];

type Persist = {
  dismissedAt?: number;
  dismissCount?: number;
  silenced?: boolean;
  installed?: boolean;
  shownCount?: number;
  lastShownAt?: number;
};

function readPersist(): Persist {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || "{}");
  } catch {
    return {};
  }
}
function writePersist(p: Persist) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(p));
  } catch {
    /* noop */
  }
}

export function detectPlatform(): Platform {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent || "";
  const iOS =
    /iPhone|iPad|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && (navigator as any).maxTouchPoints > 1);
  if (iOS) return "ios";
  if (/Android/i.test(ua)) return "android";
  if (/Mobi|Tablet/i.test(ua)) return "other";
  return "desktop";
}

export function detectBrowser(): BrowserKind {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  if (/SamsungBrowser/i.test(ua)) return "samsung";
  if (/Edg\//i.test(ua)) return "edge";
  if (/OPR\/|Opera/i.test(ua)) return "opera";
  if (/FxiOS|Firefox/i.test(ua)) return "firefox";
  if ((navigator as any).brave?.isBrave) return "brave";
  if (/CriOS|Chrome/i.test(ua) && !/Edg\//i.test(ua)) return "chrome";
  if (/Safari/i.test(ua) && /AppleWebKit/i.test(ua)) return "safari";
  if (/wv\)|; wv\)/i.test(ua)) return "webview";
  return "other";
}

export function isInstalledPWA(): boolean {
  if (typeof window === "undefined") return false;
  const mq = window.matchMedia?.("(display-mode: standalone)")?.matches;
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean })?.standalone === true;
  return Boolean(mq || iosStandalone);
}

export const isStandalone = isInstalledPWA;

export function openInstallPrompt() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("ilwir:open-install"));
  }
}

function isCapacitor(): boolean {
  if (typeof window === "undefined") return false;
  return !!(window as any).Capacitor?.isNativePlatform?.();
}

function isLovablePreview(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return (
    h.includes("lovable.app") ||
    h.includes("lovableproject.com") ||
    h.includes("id-preview--") ||
    (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })()
  );
}

type BIP = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let cachedPrompt: BIP | null = null;

export function getCachedInstallPrompt(): BIP | null {
  return cachedPrompt;
}
export function clearCachedInstallPrompt() {
  cachedPrompt = null;
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e: Event) => {
    e.preventDefault();
    cachedPrompt = e as BIP;
    window.dispatchEvent(new CustomEvent("ilwir:bip-ready"));
  });
  window.addEventListener("appinstalled", () => {
    const p = readPersist();
    writePersist({ ...p, installed: true });
    window.dispatchEvent(new CustomEvent("ilwir:installed"));
  });

  // bump session + page view counters once per page-load
  try {
    if (!sessionStorage.getItem("ilwir.pwa.session.tagged")) {
      const total = Number(localStorage.getItem(SESSION_KEY) || "0") + 1;
      localStorage.setItem(SESSION_KEY, String(total));
      sessionStorage.setItem("ilwir.pwa.session.tagged", "1");
    }
    const pv = Number(localStorage.getItem(PAGE_VIEW_KEY) || "0") + 1;
    localStorage.setItem(PAGE_VIEW_KEY, String(pv));
  } catch {
    /* noop */
  }
}

async function logEvent(event: string, platform: Platform, browser: BrowserKind) {
  try {
    const { currentUserId } = await import("@/lib/current-user");
    const uid = await currentUserId();
    await supabase.from("pwa_install_events").insert({
      event,
      platform,
      browser,
      user_id: uid,
    });
  } catch {
    /* noop */
  }
}

type Config = {
  enabled: boolean;
  cooldown_days: number;
  min_sessions: number;
  max_reminders: number;
  reminder_interval_hours: number;
  delay_seconds: number;
  min_page_views: number;
  every_visit: boolean;
  platform_filter: "all" | "mobile" | "ios" | "android";
  aggressive_mode: boolean;
  title: string;
  subtitle: string;
  update_prompt_enabled: boolean;
  update_check_interval_seconds: number;
  update_title: string;
  update_subtitle: string;
};

const DEFAULT_CFG: Config = {
  enabled: true,
  cooldown_days: 7,
  min_sessions: 2,
  max_reminders: 3,
  reminder_interval_hours: 24,
  delay_seconds: 4,
  min_page_views: 1,
  every_visit: false,
  platform_filter: "mobile",
  aggressive_mode: false,
  title: "Install ILWIR SPORTS",
  subtitle: "Experience the fastest, most immersive version of ILWIR SPORTS.",
  update_prompt_enabled: true,
  update_check_interval_seconds: 900,
  update_title: "New ILWIR SPORTS Experience Available",
  update_subtitle: "Refresh to get the latest premium features and performance.",
};

// One shared read for the whole pwa_install_config row. The install prompt
// and the update prompt used to fetch the same single-row table under two
// query keys, costing a duplicate round trip on every app boot.
export const PWA_INSTALL_CONFIG_QUERY_KEY = ["pwa_install_config"] as const;

export async function fetchPwaInstallConfig(): Promise<Config> {
  const { data } = await supabase
    .from("pwa_install_config")
    .select(
      "enabled,cooldown_days,min_sessions,max_reminders,reminder_interval_hours,delay_seconds,min_page_views,every_visit,platform_filter,aggressive_mode,title,subtitle,update_prompt_enabled,update_check_interval_seconds,update_title,update_subtitle",
    )
    .maybeSingle();
  return { ...DEFAULT_CFG, ...((data ?? {}) as Partial<Config>) };
}

function platformAllowed(filter: Config["platform_filter"], platform: Platform): boolean {
  switch (filter) {
    case "all":
      return true;
    case "mobile":
      return platform === "ios" || platform === "android";
    case "ios":
      return platform === "ios";
    case "android":
      return platform === "android";
    default:
      return true;
  }
}

export function usePwaInstall() {
  const platform = detectPlatform();
  const browser = detectBrowser();
  const standalone = isStandalone();
  const [serverInstalled, setServerInstalled] = useState(false);
  const installed = standalone || readPersist().installed === true || serverInstalled;
  const isCap = isCapacitor();
  const isPreview = isLovablePreview();

  const [bipReady, setBipReady] = useState<boolean>(!!cachedPrompt);
  const [open, setOpen] = useState(false);
  const shownRef = useRef(false);
  const syncedRef = useRef(false);

  const { data: cfg } = useQuery({
    queryKey: PWA_INSTALL_CONFIG_QUERY_KEY,
    queryFn: fetchPwaInstallConfig,
    staleTime: 60_000,
  });

  const config = cfg ?? DEFAULT_CFG;

  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const { currentUserId } = await import("@/lib/current-user");
        const uid = await currentUserId();
        if (!uid) return;
        const { data } = await supabase
          .from("pwa_user_install")
          .select("installed")
          .eq("user_id", uid)
          .maybeSingle();
        if (cancel) return;
        if (data?.installed) {
          setServerInstalled(true);
          const p = readPersist();
          if (!p.installed) writePersist({ ...p, installed: true });
        }
      } catch {
        /* noop */
      }
    })();
    return () => {
      cancel = true;
    };
  }, []);

  useEffect(() => {
    if (!installed || syncedRef.current) return;
    syncedRef.current = true;
    (async () => {
      try {
        const { currentUserId } = await import("@/lib/current-user");
        const uid = await currentUserId();
        if (!uid) return;
        await supabase.from("pwa_user_install").upsert(
          {
            user_id: uid,
            installed: true,
            installed_at: new Date().toISOString(),
            platform,
            browser,
            last_seen_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id" },
        );
      } catch {
        /* noop */
      }
    })();
  }, [installed, platform, browser]);

  useEffect(() => {
    const onReady = () => setBipReady(true);
    const onOpen = () => setOpen(true);
    window.addEventListener("ilwir:bip-ready", onReady);
    window.addEventListener("ilwir:open-install", onOpen);
    window.addEventListener("ilwir:installed", () => setOpen(false));
    return () => {
      window.removeEventListener("ilwir:bip-ready", onReady);
      window.removeEventListener("ilwir:open-install", onOpen);
    };
  }, []);

  // Suppress all prompts when we know the app is installed in any form
  // (Capacitor native, Android standalone PWA, iOS A2HS standalone, server flag).
  const isMobileBrowser = (platform === "ios" || platform === "android") && !isCap && !isPreview;

  const browserSupported =
    (platform === "android" && ["chrome", "edge", "brave", "samsung", "opera"].includes(browser)) ||
    (platform === "ios" && browser === "safari");

  // Progressive cooldown: pick from ladder based on dismissCount.
  // Aggressive mode collapses cooldown to 0 (still respects "silenced").
  function effectiveCooldownMs(p: Persist): number {
    if (config.aggressive_mode) return 0;
    const n = Math.max(0, (p.dismissCount ?? 0) - 1);
    const idx = Math.min(n, COOLDOWN_LADDER_MS.length - 1);
    return COOLDOWN_LADDER_MS[idx];
  }

  const eligible = (() => {
    if (installed || isCap || isPreview) return false;
    if (!config.enabled) return false;
    if (!platformAllowed(config.platform_filter, platform)) return false;
    if (!browserSupported) return false;
    const p = readPersist();
    if (p.silenced) return false;
    // every_visit overrides max_reminders + reminder_interval
    if (!config.every_visit && !config.aggressive_mode) {
      if ((p.shownCount ?? 0) >= config.max_reminders) return false;
      if (p.lastShownAt) {
        const ms = config.reminder_interval_hours * 3600_000;
        if (Date.now() - p.lastShownAt < ms) return false;
      }
    }
    if (p.dismissedAt) {
      const ms = effectiveCooldownMs(p);
      if (Date.now() - p.dismissedAt < ms) return false;
    }
    const sessions = Number(localStorage.getItem(SESSION_KEY) || "0");
    if (sessions < config.min_sessions) return false;
    const pageViews = Number(localStorage.getItem(PAGE_VIEW_KEY) || "0");
    if (pageViews < config.min_page_views) return false;
    return true;
  })();

  const unsupportedEligible =
    !installed &&
    !isCap &&
    !isPreview &&
    isMobileBrowser &&
    config.enabled &&
    platformAllowed(config.platform_filter, platform) &&
    !browserSupported &&
    !readPersist().silenced &&
    (() => {
      const p = readPersist();
      if (!p.dismissedAt) return true;
      return Date.now() - p.dismissedAt >= effectiveCooldownMs(p);
    })();

  const [unsupportedOpen, setUnsupportedOpen] = useState(false);

  useEffect(() => {
    const mark = () => {
      try {
        localStorage.setItem(ENGAGED_KEY, "1");
      } catch {
        /* noop */
      }
    };
    window.addEventListener("pointerdown", mark, { once: true, passive: true });
    window.addEventListener("scroll", mark, { once: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", mark);
      window.removeEventListener("scroll", mark);
    };
  }, []);

  // Delay before showing, configurable. 0 = show immediately (skip engagement gate).
  useEffect(() => {
    if (shownRef.current) return;
    const delayMs = Math.max(0, config.delay_seconds) * 1000;
    const t = setTimeout(() => {
      const engaged = localStorage.getItem(ENGAGED_KEY) === "1";
      // Require engagement unless admin opted to show immediately.
      if (config.delay_seconds > 0 && !engaged) return;
      if (eligible) {
        shownRef.current = true;
        const p = readPersist();
        writePersist({
          ...p,
          shownCount: (p.shownCount ?? 0) + 1,
          lastShownAt: Date.now(),
        });
        setOpen(true);
        logEvent("shown", platform, browser);
      } else if (unsupportedEligible) {
        shownRef.current = true;
        setUnsupportedOpen(true);
        logEvent("unsupported_shown", platform, browser);
      }
    }, delayMs);
    return () => clearTimeout(t);
  }, [eligible, unsupportedEligible, platform, browser, config.delay_seconds]);

  const acceptInstall = useCallback(async () => {
    await logEvent("install_started", platform, browser);
    if (platform === "android" && cachedPrompt) {
      try {
        await cachedPrompt.prompt();
        const { outcome } = await cachedPrompt.userChoice;
        cachedPrompt = null;
        setBipReady(false);
        await logEvent(outcome === "accepted" ? "accepted" : "dismissed", platform, browser);
        if (outcome === "accepted") {
          writePersist({ ...readPersist(), installed: true });
        } else {
          const p = readPersist();
          writePersist({
            ...p,
            dismissedAt: Date.now(),
            dismissCount: (p.dismissCount ?? 0) + 1,
          });
        }
      } catch {
        /* noop */
      }
    } else {
      await logEvent("accepted", platform, browser);
    }
    setOpen(false);
  }, [platform, browser]);

  const maybeLater = useCallback(async () => {
    const p = readPersist();
    writePersist({
      ...p,
      dismissedAt: Date.now(),
      dismissCount: (p.dismissCount ?? 0) + 1,
    });
    await logEvent("maybe_later", platform, browser);
    setOpen(false);
    setUnsupportedOpen(false);
  }, [platform, browser]);

  const neverShow = useCallback(async () => {
    writePersist({ ...readPersist(), silenced: true });
    await logEvent("never", platform, browser);
    setOpen(false);
    setUnsupportedOpen(false);
  }, [platform, browser]);

  return {
    open,
    setOpen,
    unsupportedOpen,
    setUnsupportedOpen,
    platform,
    browser,
    standalone,
    installed,
    eligible,
    browserSupported,
    isMobileBrowser,
    bipReady,
    config,
    acceptInstall,
    maybeLater,
    neverShow,
  };
}
