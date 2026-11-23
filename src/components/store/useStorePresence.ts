import { useEffect } from "react";
import { track } from "@/lib/analytics";

/**
 * Best-effort tab activity signal, not identity or location.
 * The existing analytics client persists a tab-scoped session_id.
 * One event per visible tab per minute; hidden tabs fall out of the
 * server's rolling five-minute window. No GPS, IP, or user fingerprint.
 */
export function useStorePresence(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;
    const sendVisible = () => {
      if (document.visibilityState !== "visible") return;
      track("store_presence", { source: "storefront", mode: "real" });
    };
    sendVisible();
    const id = window.setInterval(sendVisible, 60_000);
    document.addEventListener("visibilitychange", sendVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", sendVisible);
    };
  }, [enabled]);
}
