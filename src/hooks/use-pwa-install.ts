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
const ENGAGED_KEY = "ilwir.pwa.engaged";

type Persist = {
  dismissedAt?: number;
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
  // iOS iPad reports as Mac with touch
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
  // Brave exposes navigator.brave
  if ((navigator as any).brave?.isBrave) return "brave";
  if (/CriOS|Chrome/i.test(ua) && !/Edg\//i.test(ua)) return "chrome";
  if (/Safari/i.test(ua) && /AppleWebKit/i.test(ua)) return "safari";
  if (/wv\)|; wv\)/i.test(ua)) return "webview";
  return "other";
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const mq = window.matchMedia?.("(display-mode: standalone)").matches;
  const iosStandalone = (window.navigator as any).standalone === true;
  return !!(mq || iosStandalone);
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

  // bump session counter once per page-load
  try {
    const n = Number(sessionStorage.getItem(SESSION_KEY) || "0");
    if (!sessionStorage.getItem("ilwir.pwa.session.tagged")) {
      const total = Number(localStorage.getItem(SESSION_KEY) || "0") + 1;
      localStorage.setItem(SESSION_KEY, String(total));
      sessionStorage.setItem("ilwir.pwa.session.tagged", "1");
      sessionStorage.setItem(SESSION_KEY, String(n + 1));
    }
  } catch {
    /* noop */
  }
}

async function logEvent(event: string, platform: Platform, browser: BrowserKind) {
  try {
    const { data: u } = await supabase.auth.getUser();
    await supabase.from("pwa_install_events").insert({
      event,
      platform,
      browser,
      user_id: u.user?.id ?? null,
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
  title: string;
  subtitle: string;
};

const DEFAULT_CFG: Config = {
  enabled: true,
  cooldown_days: 7,
  min_sessions: 2,
  max_reminders: 3,
  reminder_interval_hours: 24,
  title: "Install ILWIR SPORTS",
  subtitle: "Faster, full-screen, real app experience.",
};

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
    queryKey: ["pwa_install_config"],
    queryFn: async (): Promise<Config> => {
      const { data } = await supabase
        .from("pwa_install_config")
        .select(
          "enabled,cooldown_days,min_sessions,max_reminders,reminder_interval_hours,title,subtitle",
        )
        .maybeSingle();
      return { ...DEFAULT_CFG, ...(data ?? {}) };
    },
    staleTime: 60_000,
  });

  const config = cfg ?? DEFAULT_CFG;

  // Pull server-backed install status (cross-device sync)
  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const { data: u } = await supabase.auth.getUser();
        const uid = u.user?.id;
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

  // Push install status to server when we detect standalone or install event
  useEffect(() => {
    if (!installed || syncedRef.current) return;
    syncedRef.current = true;
    (async () => {
      try {
        const { data: u } = await supabase.auth.getUser();
        const uid = u.user?.id;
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
    window.addEventListener("ilwir:bip-ready", onReady);
    window.addEventListener("ilwir:installed", () => setOpen(false));
    return () => window.removeEventListener("ilwir:bip-ready", onReady);
  }, []);

  // Is this a mobile browser context at all?
  const isMobileBrowser = (platform === "ios" || platform === "android") && !isCap && !isPreview;

  // Browser actually capable of installing as PWA
  const browserSupported =
    (platform === "android" && ["chrome", "edge", "brave", "samsung", "opera"].includes(browser)) ||
    (platform === "ios" && browser === "safari");

  // Eligibility — pure check, no side effects
  const eligible = (() => {
    if (installed || !isMobileBrowser) return false;
    if (!config.enabled) return false;
    if (!browserSupported) return false;
    const p = readPersist();
    if (p.silenced) return false;
    if ((p.shownCount ?? 0) >= config.max_reminders) return false;
    if (p.dismissedAt) {
      const ms = config.cooldown_days * 86400_000;
      if (Date.now() - p.dismissedAt < ms) return false;
    }
    if (p.lastShownAt) {
      const ms = config.reminder_interval_hours * 3600_000;
      if (Date.now() - p.lastShownAt < ms) return false;
    }
    const sessions = Number(localStorage.getItem(SESSION_KEY) || "0");
    if (sessions < config.min_sessions) return false;
    return true;
  })();

  // Unsupported fallback eligibility: mobile browser, not installed, campaign enabled,
  // but the browser cannot install — show the explainer ONCE per cooldown window.
  const unsupportedEligible =
    !installed &&
    isMobileBrowser &&
    config.enabled &&
    !browserSupported &&
    !readPersist().silenced &&
    (() => {
      const p = readPersist();
      if (!p.dismissedAt) return true;
      return Date.now() - p.dismissedAt >= config.cooldown_days * 86400_000;
    })();

  const [unsupportedOpen, setUnsupportedOpen] = useState(false);

  // Mark user engagement (a click, scroll, etc.)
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

  // Auto-show after engagement + delay
  useEffect(() => {
    if (shownRef.current) return;
    const t = setTimeout(() => {
      const engaged = localStorage.getItem(ENGAGED_KEY) === "1";
      if (!engaged) return;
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
    }, 4500);
    return () => clearTimeout(t);
  }, [eligible, unsupportedEligible, platform, browser]);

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
          writePersist({ ...readPersist(), dismissedAt: Date.now() });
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
    writePersist({ ...readPersist(), dismissedAt: Date.now() });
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
