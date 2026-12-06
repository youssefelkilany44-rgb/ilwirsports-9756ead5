import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  PWA_INSTALL_CONFIG_QUERY_KEY,
  fetchPwaInstallConfig,
} from "@/hooks/use-pwa-install";

/**
 * Lightweight "new build available" detector that works WITHOUT a service
 * worker. We periodically fetch `/` with cache-busting, extract the hashed
 * entry script path (e.g. `/assets/index-D-2Bzgqf.js`) and compare it
 * against the one we recorded on first poll. When it changes, the user is
 * still on the old bundle and we surface a refresh prompt.
 *
 * Skipped inside Lovable preview iframes and Capacitor native shells.
 */

type UpdateCfg = {
  update_prompt_enabled: boolean;
  update_check_interval_seconds: number;
  update_title: string;
  update_subtitle: string;
};

const DEFAULT_UPDATE_CFG: UpdateCfg = {
  update_prompt_enabled: true,
  update_check_interval_seconds: 900,
  update_title: "New ILWIR SPORTS Experience Available",
  update_subtitle: "Refresh to get the latest premium features and performance.",
};

const DISMISS_KEY = "ilwir.pwa.update.dismissed_for";

function isPreviewOrNative(): boolean {
  if (typeof window === "undefined") return true;
  const h = window.location.hostname;
  if (h.includes("lovable.app") || h.includes("lovableproject.com") || h.includes("id-preview--"))
    return true;
  if ((window as any).Capacitor?.isNativePlatform?.()) return true;
  try {
    if (window.self !== window.top) return true;
  } catch {
    return true;
  }
  return false;
}

async function fetchEntryHash(): Promise<string | null> {
  try {
    const res = await fetch(`/?__v=${Date.now()}`, {
      cache: "no-store",
      credentials: "omit",
    });
    if (!res.ok) return null;
    const html = await res.text();
    // First hashed JS module preload or script src is the entry chunk.
    const match =
      html.match(/href="(\/assets\/[^"]+\.js)"/) || html.match(/src="(\/assets\/[^"]+\.js)"/);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

export function usePwaUpdate() {
  const [available, setAvailable] = useState(false);
  const [newHash, setNewHash] = useState<string | null>(null);
  const initialHashRef = useRef<string | null>(null);
  const dismissedForRef = useRef<string | null>(null);

  // Shares the single pwa_install_config row read with the install prompt
  // (same query key and fetcher), so boot costs one round trip, not two.
  const { data: cfg } = useQuery({
    queryKey: PWA_INSTALL_CONFIG_QUERY_KEY,
    queryFn: fetchPwaInstallConfig,
    staleTime: 60_000,
    select: (row): UpdateCfg => ({
      update_prompt_enabled: row.update_prompt_enabled,
      update_check_interval_seconds: row.update_check_interval_seconds,
      update_title: row.update_title,
      update_subtitle: row.update_subtitle,
    }),
  });

  const config = cfg ?? DEFAULT_UPDATE_CFG;

  useEffect(() => {
    if (!config.update_prompt_enabled) return;
    if (isPreviewOrNative()) return;

    try {
      dismissedForRef.current = localStorage.getItem(DISMISS_KEY);
    } catch {
      /* noop */
    }

    let cancelled = false;
    let timer: number | undefined;

    const check = async () => {
      const hash = await fetchEntryHash();
      if (cancelled || !hash) return;
      if (initialHashRef.current === null) {
        initialHashRef.current = hash;
        return;
      }
      if (hash !== initialHashRef.current && hash !== dismissedForRef.current) {
        setNewHash(hash);
        setAvailable(true);
      }
    };

    // First check after a short delay so we don't compete with hydration.
    const startDelay = window.setTimeout(check, 8000);
    timer = window.setInterval(check, Math.max(60, config.update_check_interval_seconds) * 1000);

    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelled = true;
      window.clearTimeout(startDelay);
      if (timer) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [config.update_prompt_enabled, config.update_check_interval_seconds]);

  const update = () => {
    try {
      // Best-effort cache wipe before reload.
      if ("caches" in window) {
        caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)));
      }
    } catch {
      /* noop */
    }
    window.location.reload();
  };

  const dismiss = () => {
    try {
      if (newHash) localStorage.setItem(DISMISS_KEY, newHash);
    } catch {
      /* noop */
    }
    setAvailable(false);
  };

  return { available, update, dismiss, config };
}
