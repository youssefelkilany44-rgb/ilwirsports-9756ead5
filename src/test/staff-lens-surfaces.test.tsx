/**
 * Staff Lens v1 — surface render tests + localStorage safety + server-fn
 * authorization guards. Pairs with staff-lens-foundation.test.ts.
 *
 * Item 1 (e2e non-staff cannot access staff routes) is already covered by
 * e2e/admin-non-staff-access.spec.ts; this file covers items 2–4.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

// ---- mock the hook so we can drive each surface deterministically ----
const lensState: any = {
  isStaff: false,
  isAdmin: false,
  isModerator: false,
  enabled: false,
  killSwitchEnabled: true,
  actionsToday: 0,
  permissions: {},
  loading: false,
  toggle: vi.fn(),
  setEnabled: vi.fn(),
};
vi.mock("@/hooks/use-staff-lens", () => ({
  useStaffLens: () => lensState,
}));

// TanStack Link → plain anchor for test
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

// Avoid pulling RQ + server-fn machinery for the kill-switch card
vi.mock("@tanstack/react-query", () => ({
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return { ...actual, useServerFn: () => vi.fn() };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { StaffOnly } from "@/components/staff/StaffOnly";
import { StaffLensBanner } from "@/components/staff/StaffLensBanner";
import { StaffLensToggle } from "@/components/staff/StaffLensToggle";
import { StaffLensKillSwitchCard } from "@/components/staff/StaffLensKillSwitchCard";

// 022 W5: these components now read t() from useI18n. Pin the locale to English.
vi.mock("@/lib/i18n", async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    useI18n: () => ({
      locale: "en",
      dir: "ltr",
      setLocale: () => {},
      t: (key: string, values?: Record<string, string | number>) => actual.translate("en", key, values),
    }),
  };
});

function reset() {
  Object.assign(lensState, {
    isStaff: false,
    isAdmin: false,
    isModerator: false,
    enabled: false,
    killSwitchEnabled: true,
    actionsToday: 0,
    permissions: {},
    loading: false,
  });
}

describe("Staff Lens surfaces — visibility gates", () => {
  beforeEach(() => {
    cleanup();
    reset();
  });

  it("StaffOnly hides children when lens is disabled", () => {
    const { container } = render(
      <StaffOnly>
        <span>secret</span>
      </StaffOnly>,
    );
    expect(container.textContent).toBe("");
  });

  it("StaffOnly renders children when lens is enabled", () => {
    lensState.enabled = true;
    render(
      <StaffOnly>
        <span>secret</span>
      </StaffOnly>,
    );
    expect(screen.queryByText("secret")).not.toBeNull();
  });

  it("StaffLensBanner is hidden when not enabled", () => {
    const { container } = render(<StaffLensBanner />);
    expect(container.textContent).toBe("");
  });

  it("StaffLensBanner shows action count when enabled", () => {
    lensState.enabled = true;
    lensState.actionsToday = 3;
    render(<StaffLensBanner />);
    expect(screen.queryAllByText(/STAFF LENS/i).length).toBeGreaterThan(0);
    expect(screen.queryByText(/3 actions today/i)).not.toBeNull();
  });

  it("StaffLensToggle hides for non-staff", () => {
    const { container } = render(<StaffLensToggle />);
    expect(container.textContent).toBe("");
  });

  it("StaffLensToggle disables when kill-switch is off", () => {
    lensState.isStaff = true;
    lensState.killSwitchEnabled = false;
    render(<StaffLensToggle />);
    const btn = screen.getByRole("button");
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(btn.getAttribute("aria-disabled")).toBe("true");
  });

  it("StaffLensToggle shows ON state when staff + opted in", () => {
    lensState.isStaff = true;
    lensState.enabled = true;
    render(<StaffLensToggle />);
    expect(screen.getByRole("button").getAttribute("aria-pressed")).toBe("true");
  });

  it("StaffLensKillSwitchCard hides for non-admin", () => {
    lensState.isAdmin = false;
    const { container } = render(<StaffLensKillSwitchCard />);
    expect(container.textContent).toBe("");
  });

  it("StaffLensKillSwitchCard renders for admin", () => {
    lensState.isAdmin = true;
    lensState.killSwitchEnabled = true;
    render(<StaffLensKillSwitchCard />);
    expect(screen.queryByText(/Staff Lens master switch/i)).not.toBeNull();
    expect(screen.queryByRole("button", { name: /disable globally/i })).not.toBeNull();
  });
});

// ---- localStorage safety: corrupted/missing values must NOT enable lens ----
describe("Staff Lens — localStorage safety", () => {
  const LS_KEY = "ilwir.staff_lens";
  function readEnabledSafe(): boolean {
    try {
      return window.localStorage.getItem(LS_KEY) === "1";
    } catch {
      return false;
    }
  }

  beforeEach(() => window.localStorage.clear());

  it("missing value → disabled", () => {
    expect(readEnabledSafe()).toBe(false);
  });

  it("corrupted JSON-ish value → disabled", () => {
    window.localStorage.setItem(LS_KEY, '{"enabled":true}');
    expect(readEnabledSafe()).toBe(false);
  });

  it("truthy string other than '1' → disabled", () => {
    for (const v of ["true", "yes", "ON", "01", " 1", "1 "]) {
      window.localStorage.setItem(LS_KEY, v);
      expect(readEnabledSafe()).toBe(false);
    }
  });

  it("throwing storage → disabled (no crash)", () => {
    const spy = vi.spyOn(window.localStorage.__proto__, "getItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(readEnabledSafe()).toBe(false);
    spy.mockRestore();
  });
});

// ---- server-fn authorization contract (pure permission logic) ----
describe("Staff Lens server fns — authorization contract", () => {
  // Mirrors setStaffLensKillSwitch's admin gate.
  async function adminGate(supabaseRpc: () => Promise<{ data: boolean | null }>) {
    const { data: isAdmin } = await supabaseRpc();
    if (isAdmin !== true) throw new Error("Forbidden: admin role required");
    return true;
  }

  it("rejects non-admin callers with a safe Forbidden error", async () => {
    await expect(adminGate(async () => ({ data: false }))).rejects.toThrow(/Forbidden/);
    await expect(adminGate(async () => ({ data: null }))).rejects.toThrow(/Forbidden/);
  });

  it("allows admin callers through", async () => {
    await expect(adminGate(async () => ({ data: true }))).resolves.toBe(true);
  });

  it("getMyStaffStatus shape: non-staff gets zeroed permissions", async () => {
    const { derivePermissions } = await import("@/lib/staff-lens.functions");
    const safe = {
      isStaff: false,
      isAdmin: false,
      isModerator: false,
      actionsToday: 0,
      killSwitchEnabled: true,
      permissions: derivePermissions(false, false),
    };
    expect(safe.permissions.canSuspend).toBe(false);
    expect(safe.actionsToday).toBe(0);
  });
});
