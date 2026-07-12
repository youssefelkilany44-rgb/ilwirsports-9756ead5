import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getMyStaffStatus,
  derivePermissions,
  type StaffPermissions,
} from "@/lib/staff-lens.functions";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";

const LS_KEY = "ilwir.staff_lens";

function readEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(LS_KEY) === "1";
  } catch {
    return false;
  }
}

function writeEnabled(next: boolean) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LS_KEY, next ? "1" : "0");
    window.dispatchEvent(new CustomEvent("ilwir:staff-lens-changed", { detail: next }));
  } catch {
    /* noop */
  }
}

export type StaffLensState = {
  /** True only when user is staff AND lens kill-switch ON AND localStorage opt-in. */
  enabled: boolean;
  isStaff: boolean;
  isAdmin: boolean;
  isModerator: boolean;
  /** Global admin kill-switch. When false, no staff sees the lens. */
  killSwitchEnabled: boolean;
  permissions: StaffPermissions;
  actionsToday: number;
  toggle: () => void;
  setEnabled: (next: boolean) => void;
  loading: boolean;
};

const SAFE_FALLBACK = {
  isStaff: false,
  isAdmin: false,
  isModerator: false,
  actionsToday: 0,
  killSwitchEnabled: true,
  permissions: derivePermissions(false, false),
} as const;

export function useStaffLens(): StaffLensState {
  const fetchStatus = useServerFn(getMyStaffStatus);
  const { user } = useAuth();
  const qc = useQueryClient();
  const queryKey = ["staff-lens", "status", user?.id ?? null] as const;
  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      try {
        return await fetchStatus();
      } catch (err) {
        console.warn("[useStaffLens] getMyStaffStatus failed, using fallback", err);
        return SAFE_FALLBACK;
      }
    },
    enabled: !!user?.id,
    // Realtime subscription below invalidates instantly on flag flip; keep a
    // long staleTime so we don't over-fetch between flips.
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  // Live-refresh when an admin toggles the staff_lens_enabled feature flag.
  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase
      .channel(`staff-lens-flag:${user.id}:${Math.random().toString(36).slice(2, 8)}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "feature_flags",
          filter: "key=eq.staff_lens_enabled",
        },
        () => {
          qc.invalidateQueries({ queryKey });
        },
      )
      .subscribe();
    return () => {
      try {
        supabase.removeChannel(ch);
      } catch {
        /* noop */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const isStaff = !!data?.isStaff;
  const isAdmin = !!data?.isAdmin;
  const isModerator = !!data?.isModerator;
  const killSwitchEnabled = data?.killSwitchEnabled !== false;
  const actionsToday = data?.actionsToday ?? 0;
  const permissions = data?.permissions ?? derivePermissions(isAdmin, isModerator);

  const [optedIn, setOptedIn] = useState<boolean>(false);

  useEffect(() => {
    setOptedIn(readEnabled());
    const onChange = (e: Event) => {
      const next = (e as CustomEvent<boolean>).detail;
      setOptedIn(!!next);
    };
    window.addEventListener("ilwir:staff-lens-changed", onChange);
    return () => window.removeEventListener("ilwir:staff-lens-changed", onChange);
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    writeEnabled(next);
    setOptedIn(next);
  }, []);

  const toggle = useCallback(() => setEnabled(!optedIn), [optedIn, setEnabled]);

  return {
    enabled: isStaff && killSwitchEnabled && optedIn,
    isStaff,
    isAdmin,
    isModerator,
    killSwitchEnabled,
    permissions,
    actionsToday,
    toggle,
    setEnabled,
    loading: isLoading,
  };
}
