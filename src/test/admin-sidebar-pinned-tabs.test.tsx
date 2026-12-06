import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

// Mock the server-function module BEFORE importing admin.tsx so useServerFn
// returns identity stubs instead of trying to hit the network.
vi.mock("@tanstack/react-start", async () => {
  return {
    useServerFn: (fn: any) => fn,
  };
});

const remotePinned = { value: [] as string[] };
const setPinsCalls: string[][] = [];
const getPrefsCalls: number[] = [];

vi.mock("@/lib/admin-nav-prefs.functions", () => {
  return {
    getAdminNavPrefs: async () => {
      getPrefsCalls.push(Date.now());
      return {
        pinned: remotePinned.value,
        diagnosticsCollapsed: true,
      };
    },
    setPinnedAdminTabs: async ({ data }: { data: { pinned: string[] } }) => {
      setPinsCalls.push(data.pinned);
      remotePinned.value = data.pinned;
      return { ok: true, pinned: data.pinned };
    },
    setDiagnosticsCollapsed: async () => ({ ok: true }),
  };
});

// admin.tsx imports a lot of route-level stuff; we only need the hooks. Stub
// the heavy modules that the hooks don't actually touch.
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => () => ({}),
  Link: () => null,
  Outlet: () => null,
  isRedirect: () => false,
  redirect: () => {},
  useNavigate: () => () => {},
  useRouterState: () => "/admin",
}));
vi.mock("@/components/auth/AuthBootGate", () => ({
  AuthBootGate: ({ children }: any) => children,
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      getUser: async () => ({ data: { user: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signOut: async () => {},
    },
  },
}));
vi.mock("@/lib/admin.functions", () => ({ getStaffRole: async () => null }));
vi.mock("@/lib/admin-guard", () => ({ requireAdminSession: async () => {} }));
vi.mock("@/lib/redirect-trace", () => ({ traceRedirect: () => {} }));
vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ children }: any) => children,
  SheetContent: ({ children }: any) => children,
  SheetTrigger: ({ children }: any) => children,
}));
vi.mock("@/components/ui/command", () => ({
  CommandDialog: () => null,
  CommandEmpty: () => null,
  CommandGroup: () => null,
  CommandInput: () => null,
  CommandItem: () => null,
  CommandList: () => null,
  CommandSeparator: () => null,
  CommandShortcut: () => null,
}));
// Pulling in the real banner drags the HitPay server functions (and their
// module-scope env reads) into the test; the hooks never touch it.
vi.mock("@/components/admin/HitpayLiveBanner", () => ({
  HitpayLiveBanner: () => null,
}));

import { usePinnedTabs, useDiagnosticsCollapsed } from "@/routes/admin";

async function flushMicrotasks() {
  // Two ticks: one for the network promise, one for state batching.
  await Promise.resolve();
  await Promise.resolve();
}

describe("admin sidebar — pinned tabs", () => {
  beforeEach(() => {
    window.localStorage.clear();
    remotePinned.value = [];
    setPinsCalls.length = 0;
    getPrefsCalls.length = 0;
  });

  it("starts empty when no local or remote pins exist", async () => {
    const { result } = renderHook(() => usePinnedTabs());
    await act(async () => {
      await flushMicrotasks();
    });
    expect(result.current.pinned).toEqual([]);
    expect(result.current.isPinned("/admin/users")).toBe(false);
  });

  it("pinning adds an item, unpinning removes it, and order is preserved", async () => {
    const { result } = renderHook(() => usePinnedTabs());
    await act(async () => {
      await flushMicrotasks();
    });

    await act(async () => {
      result.current.toggle("/admin/users");
    });
    await act(async () => {
      result.current.toggle("/admin/orders");
    });
    await act(async () => {
      result.current.toggle("/admin/payments");
    });

    // Insertion order = render order in the favorites row.
    expect(result.current.pinned).toEqual(["/admin/users", "/admin/orders", "/admin/payments"]);
    expect(result.current.isPinned("/admin/orders")).toBe(true);

    await act(async () => {
      result.current.toggle("/admin/orders");
    });

    expect(result.current.pinned).toEqual(["/admin/users", "/admin/payments"]);
    expect(result.current.isPinned("/admin/orders")).toBe(false);
  });

  it("persists pins to localStorage and to admin_preview_prefs (via server fn)", async () => {
    const { result } = renderHook(() => usePinnedTabs());
    await act(async () => {
      await flushMicrotasks();
    });

    await act(async () => {
      result.current.toggle("/admin/users");
    });
    await act(async () => {
      await flushMicrotasks();
    });

    expect(JSON.parse(window.localStorage.getItem("admin:nav:pinned-tabs")!)).toEqual([
      "/admin/users",
    ]);
    expect(setPinsCalls.at(-1)).toEqual(["/admin/users"]);
  });

  it("hydrates from the remote source of truth on mount", async () => {
    remotePinned.value = ["/admin/reports", "/admin/venues"];
    const { result } = renderHook(() => usePinnedTabs());
    await act(async () => {
      await flushMicrotasks();
    });
    expect(result.current.pinned).toEqual(["/admin/reports", "/admin/venues"]);
  });

  it("caps the favorites row at 8 entries", async () => {
    const { result } = renderHook(() => usePinnedTabs());
    await act(async () => {
      await flushMicrotasks();
    });

    const tabs = [
      "/admin/a",
      "/admin/b",
      "/admin/c",
      "/admin/d",
      "/admin/e",
      "/admin/f",
      "/admin/g",
      "/admin/h",
      "/admin/i", // 9th — should be dropped.
    ];
    for (const t of tabs) {
      await act(async () => {
        result.current.toggle(t);
      });
    }
    expect(result.current.pinned).toHaveLength(8);
    expect(result.current.pinned[0]).toBe("/admin/a");
    expect(result.current.pinned[7]).toBe("/admin/h");
    expect(result.current.isPinned("/admin/i")).toBe(false);
  });

  it("shares one nav-prefs read when both preference hooks mount together", async () => {
    renderHook(() => {
      usePinnedTabs();
      useDiagnosticsCollapsed();
    });
    await act(async () => {
      await flushMicrotasks();
    });
    expect(getPrefsCalls).toHaveLength(1);
  });
});
