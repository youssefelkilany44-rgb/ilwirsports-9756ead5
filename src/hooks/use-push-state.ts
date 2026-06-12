import { useEffect, useState, useSyncExternalStore } from "react";
import {
  getCachedFcmToken,
  getCurrentPermission,
  getFcmRegistrationAttempts,
  getLastFcmRegistrationError,
  getLastFcmRegistrationFailureKind,
  isLastFcmRegistrationRetryable,
  isPushSupported,
  subscribePushState,
} from "@/lib/fcm";

export type PushSnapshot = {
  permission: NotificationPermission | "unsupported";
  hasToken: boolean;
  errorMessage: string | null;
  failureKind: "config" | "registration" | null;
  retryable: boolean;
  attempts: number;
  supported: boolean;
  enabled: boolean;
  setupIncomplete: boolean;
};

const SSR_SNAPSHOT: PushSnapshot = {
  permission: "default",
  hasToken: false,
  errorMessage: null,
  failureKind: null,
  retryable: true,
  attempts: 0,
  supported: false,
  enabled: false,
  setupIncomplete: false,
};

function readSnapshot(): PushSnapshot {
  const permission = getCurrentPermission();
  const supported = isPushSupported() && permission !== "unsupported";
  const hasToken = !!getCachedFcmToken();
  const setupIncomplete = supported && permission === "granted" && !hasToken;

  return {
    permission,
    hasToken,
    errorMessage: getLastFcmRegistrationError(),
    failureKind: getLastFcmRegistrationFailureKind(),
    retryable: isLastFcmRegistrationRetryable(),
    attempts: getFcmRegistrationAttempts(),
    supported,
    enabled: supported && permission === "granted" && hasToken,
    setupIncomplete,
  };
}

function subscribe(onChange: () => void): () => void {
  const unsub = subscribePushState(onChange);
  const refresh = () => onChange();
  if (typeof window !== "undefined") {
    window.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
  }
  return () => {
    unsub();
    if (typeof window !== "undefined") {
      window.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    }
  };
}

export function usePushState(): PushSnapshot & { mounted: boolean } {
  const [mounted, setMounted] = useState(false);
  const snapshot = useSyncExternalStore(subscribe, readSnapshot, () => SSR_SNAPSHOT);

  useEffect(() => setMounted(true), []);

  return { ...snapshot, mounted };
}