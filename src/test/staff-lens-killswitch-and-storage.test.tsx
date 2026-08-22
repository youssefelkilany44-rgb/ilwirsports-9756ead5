/**
 * Staff Lens — integration coverage for:
 *  1. Malformed / wrong-typed `ilwir.staff_lens` localStorage values
 *     never enable the lens and never crash the hook.
 *  2. Toggling killSwitchEnabled mid-session correctly mounts/unmounts the
 *     <StaffOnly> overlay and disables the toggle button, driven by the
 *     same gate as `derivePermissions` consumers.
 *
 * The unit-level e2e ("staff signs in, walks every Staff Lens route")
 * piggybacks on e2e/admin-non-staff-access.spec.ts (negative path) +
 * e2e/admin-authenticated-access.spec.ts (staff positive path). We don't
 * duplicate those here.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// ---- mock server fn: getMyStaffStatus returns whatever we set here ----
const status: any = {
  isStaff: true,
  isAdmin: true,
  isModerator: false,
  killSwitchEnabled: true,
  actionsToday: 0,
  permissions: {},
};
vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<any>();
  return { ...actual, useServerFn: () => async () => ({ ...status }) };
});
vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));
// useStaffLens gates its status query on `useAuth().user?.id` — without a user
// the query never runs and the lens can never enable. Supply a stable staff user.
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: { id: "staff-lens-user" } }),
}));

import { useStaffLens } from "@/hooks/use-staff-lens";
import { StaffOnly } from "@/components/staff/StaffOnly";
import { StaffLensToggle } from "@/components/staff/StaffLensToggle";

const LS_KEY = "ilwir.staff_lens";

function wrapper({ children }: { children: React.ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

function Probe() {
  const s = useStaffLens();
  return (
    <div>
      <span data-testid="enabled">{String(s.enabled)}</span>
      <span data-testid="kill">{String(s.killSwitchEnabled)}</span>
      <StaffOnly>
        <span data-testid="overlay">overlay</span>
      </StaffOnly>
      <StaffLensToggle />
    </div>
  );
}

async function flush() {
  // Allow useQuery promise + state updates to settle.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe("Staff Lens — malformed localStorage values disable safely", () => {
  beforeEach(() => {
    window.localStorage.clear();
    Object.assign(status, {
      isStaff: true,
      isAdmin: true,
      isModerator: false,
      killSwitchEnabled: true,
      actionsToday: 0,
      permissions: {},
    });
  });
  afterEach(() => cleanup());

  const bad = [
    "true",
    "yes",
    "ON",
    '{"enabled":true}',
    "[1,2,3]",
    "null",
    "undefined",
    "0",
    "",
    "   1   ",
    "1\n",
    "\u0000",
  ];

  for (const value of bad) {
    it(`value ${JSON.stringify(value)} → lens disabled, no crash`, async () => {
      window.localStorage.setItem(LS_KEY, value);
      render(<Probe />, { wrapper });
      await flush();
      expect(screen.getByTestId("enabled").textContent).toBe("false");
      expect(screen.queryByTestId("overlay")).toBeNull();
    });
  }

  it("throwing localStorage.getItem → lens disabled, no crash", async () => {
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("quota / sandboxed");
    });
    render(<Probe />, { wrapper });
    await flush();
    expect(screen.getByTestId("enabled").textContent).toBe("false");
    spy.mockRestore();
  });

  it("the only value that enables the lens is exactly '1'", async () => {
    window.localStorage.setItem(LS_KEY, "1");
    render(<Probe />, { wrapper });
    // Wait for the status query to resolve and the overlay to mount, rather than
    // asserting after a single fixed tick (flaky under full-suite load).
    await screen.findByTestId("overlay");
    expect(screen.getByTestId("enabled").textContent).toBe("true");
  });
});

describe("Staff Lens — kill-switch toggled mid-session mounts/unmounts overlay", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.localStorage.setItem(LS_KEY, "1");
    Object.assign(status, {
      isStaff: true,
      isAdmin: true,
      isModerator: false,
      killSwitchEnabled: true,
      actionsToday: 0,
      permissions: {},
    });
  });
  afterEach(() => cleanup());

  it("kill-switch ON → overlay mounted, toggle enabled", async () => {
    render(<Probe />, { wrapper });
    await screen.findByTestId("overlay");
    expect(screen.getByTestId("kill").textContent).toBe("true");
    expect(screen.getByTestId("enabled").textContent).toBe("true");
    const btn = screen.getByRole("button");
    expect((btn as HTMLButtonElement).disabled).toBe(false);
  });

  it("flipping killSwitchEnabled OFF unmounts overlay and disables toggle", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <Probe />
      </QueryClientProvider>,
    );
    // Wait for the initial resolved status to mount the overlay before flipping.
    await screen.findByTestId("overlay");

    // Simulate admin flipping the global kill-switch.
    status.killSwitchEnabled = false;
    await act(async () => {
      await qc.refetchQueries({ queryKey: ["staff-lens", "status"] });
    });

    // Poll until the re-fetch propagates and the overlay unmounts, instead of
    // asserting after a single fixed tick (the source of the flake).
    await waitFor(() => {
      expect(screen.queryByTestId("overlay")).toBeNull();
    });
    expect(screen.getByTestId("kill").textContent).toBe("false");
    expect(screen.getByTestId("enabled").textContent).toBe("false");
    const btn = screen.getByRole("button");
    expect((btn as HTMLButtonElement).disabled).toBe(true);
    expect(btn.getAttribute("aria-disabled")).toBe("true");
  });

  it("non-staff with kill-switch ON still gets no overlay (derivePermissions gate)", async () => {
    status.isStaff = false;
    status.isAdmin = false;
    render(<Probe />, { wrapper });
    await flush();
    expect(screen.getByTestId("enabled").textContent).toBe("false");
    expect(screen.queryByTestId("overlay")).toBeNull();
  });
});
