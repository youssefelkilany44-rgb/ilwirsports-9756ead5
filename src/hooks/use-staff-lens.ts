import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMyStaffStatus } from "@/lib/staff-lens.functions";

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
  /** True only when user is staff AND localStorage opt-in is on. */
  enabled: boolean;
  /** Has admin or moderator role. */
  isStaff: boolean;
  isAdmin: boolean;
  isModerator: boolean;
  /** Count of audit-log writes by current user today. */
  actionsToday: number;
  toggle: () => void;
  setEnabled: (next: boolean) => void;
  loading: boolean;
};

export function useStaffLens(): StaffLensState {
  const fetchStatus = useServerFn(getMyStaffStatus);
  const { data, isLoading } = useQuery({
    queryKey: ["staff-lens", "status"],
    queryFn: () => fetchStatus(),
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const isStaff = !!data?.isStaff;
  const isAdmin = !!data?.isAdmin;
  const isModerator = !!data?.isModerator;
  const actionsToday = data?.actionsToday ?? 0;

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
    enabled: isStaff && optedIn,
    isStaff,
    isAdmin,
    isModerator,
    actionsToday,
    toggle,
    setEnabled,
    loading: isLoading,
  };
}
