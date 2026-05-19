// Local user preferences for which optional Home cards are shown.
// Stored in localStorage so each device remembers the user's pick.
import { useEffect, useState } from "react";

const KEY = "ilwir.home.showMotivationCard";
const EVT = "ilwir:home-card-prefs-change";

function read(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const v = window.localStorage.getItem(KEY);
    // default: hidden (user previously asked to remove it)
    return v === "1";
  } catch {
    return false;
  }
}

export function getMotivationCardEnabled(): boolean {
  return read();
}

export function setMotivationCardEnabled(v: boolean) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, v ? "1" : "0");
    window.dispatchEvent(new CustomEvent(EVT));
  } catch {}
}

export function useMotivationCardEnabled(): [boolean, (v: boolean) => void] {
  const [enabled, setEnabled] = useState<boolean>(() => read());
  useEffect(() => {
    const handler = () => setEnabled(read());
    window.addEventListener(EVT, handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener(EVT, handler);
      window.removeEventListener("storage", handler);
    };
  }, []);
  return [enabled, (v: boolean) => setMotivationCardEnabled(v)];
}
