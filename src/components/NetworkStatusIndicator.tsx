// Tiny offline indicator: subscribes to navigator.online status and shows a
// non-intrusive sonner toast when the network drops or comes back. No
// ambient animation (motion policy) — toast in/out only.
import { useEffect, useRef } from "react";
import { toast } from "sonner";

const OFFLINE_ID = "network-offline";

export function NetworkStatusIndicator() {
  const wasOffline = useRef(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const goOffline = () => {
      wasOffline.current = true;
      toast.error("You're offline", {
        id: OFFLINE_ID,
        description: "We'll keep retrying — your changes will sync when you're back.",
        duration: Infinity,
      });
    };
    const goOnline = () => {
      toast.dismiss(OFFLINE_ID);
      if (wasOffline.current) {
        wasOffline.current = false;
        toast.success("Back online", { duration: 2500 });
      }
    };

    if (!navigator.onLine) goOffline();
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  return null;
}
