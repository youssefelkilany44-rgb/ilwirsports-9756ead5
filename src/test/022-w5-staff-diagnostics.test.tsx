/**
 * 022 / Phase C W5 — the staff diagnostics surface (T150) and the lens banner copy.
 *
 * DiagnosticsCard had no production importer. HomeFeedDiagnosticsPanel is now the
 * production importer: it renders only when the staff lens is ON and the server
 * confirms the caller is an admin. Negative controls below prove it stays hidden.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { LocaleStoreProvider, translate } from "@/lib/i18n";
import { DiagnosticsCard, type DiagnosticCheck } from "@/components/staff/DiagnosticsCard";
import { StaffLensBanner } from "@/components/staff/StaffLensBanner";

const lens = vi.hoisted(() => ({
  enabled: true,
  isStaff: true,
  isAdmin: true,
  killSwitchEnabled: true,
  actionsToday: 2,
  setEnabled: vi.fn(),
  toggle: vi.fn(),
}));
const probe = vi.hoisted(() => ({ run: vi.fn() }));

/**
 * 026 T041 added a second server function to the panel (the staff pulse). Both
 * go through `useServerFn`, so the mock dispatches on the function identity —
 * otherwise the carousel payload would be handed to the pulse tiles.
 */
const fns = vi.hoisted(() => ({
  diagnostics: { kind: "diagnostics" },
  pulse: { kind: "pulse" },
  pulseRun: vi.fn(),
  articleRun: vi.fn(),
}));

vi.mock("@/hooks/use-staff-lens", () => ({ useStaffLens: () => lens }));
vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: { kind?: string }) => (...args: unknown[]) =>
    fn?.kind === "pulse" ? fns.pulseRun(...args) : fn?.kind === "article-agent" ? fns.articleRun(...args) : probe.run(...args),
}));
vi.mock("@/lib/home-feed-diagnostics.functions", () => ({
  getHomeFeedDiagnostics: fns.diagnostics,
}));
vi.mock("@/lib/staff-pulse.functions", () => ({ getStaffPulse: fns.pulse }));
vi.mock("@/lib/article-agent-home-pulse.functions", () => ({ getHomeArticleAgentPulse: { kind: "article-agent" } }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, ...rest }: any) => <a href="/admin" {...rest}>{children}</a>,
}));

const { HomeFeedDiagnosticsPanel } = await import("@/components/home/HomeFeedDiagnosticsPanel");

function wrap(ui: ReactNode, locale: "en" | "ar" | "ur" = "en") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <LocaleStoreProvider initial={locale}>{ui}</LocaleStoreProvider>
    </QueryClientProvider>
  );
}

const ROWS = {
  rows: [
    { table: "clubs", ok: true, count: 12, latencyMs: 120 },
    { table: "sessions", ok: false, count: 0, latencyMs: 90, code: "42501", message: "permission denied" },
  ],
};

const PULSE = {
  signups: { ok: true, value: { today: 1, d2: 2, d7: 3 } },
  errors: { ok: true, value: { users2d: 0, users7d: 0, userIds: [], truncated: false } },
  visitors: { ok: true, value: { visitors: 0, events: 0, tracked: false, truncated: false } },
  needsAction: { ok: true, value: { pendingClubJoins: 0, openReports: 0, pendingPayments: 0 } },
  mytDayStart: "2026-10-28T16:00:00.000Z",
  generatedAt: "2026-10-29T02:00:00.000Z",
};

beforeEach(() => {
  lens.enabled = true;
  lens.isAdmin = true;
  lens.isStaff = true;
  probe.run.mockReset();
  probe.run.mockResolvedValue(ROWS);
  fns.pulseRun.mockReset();
  fns.pulseRun.mockResolvedValue(PULSE);
  fns.articleRun.mockReset();
  fns.articleRun.mockResolvedValue({dayMYT:"2026-10-29",published:{ok:false},runs:{ok:false},gsc:{ok:false},checkedAt:"2026-10-29T02:00:00Z"});
  lens.setEnabled.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("HomeFeedDiagnosticsPanel (production importer of DiagnosticsCard)", () => {
  it("renders a plain-language row per carousel, with status chips and the failure guidance", async () => {
    const { container } = render(wrap(<HomeFeedDiagnosticsPanel />));
    expect(await screen.findByText("Clubs carousel")).toBeTruthy();
    expect(screen.getByText("Sessions carousel")).toBeTruthy();
    expect(screen.getAllByText("Failing").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("What this means")).toBeTruthy();
    expect(screen.getByText("What to do")).toBeTruthy();
    expect(screen.getByText("Copy error")).toBeTruthy();
    // No raw table name is the label; the table stays only inside the copied error text.
    expect(container.querySelector("span.font-mono")).toBeNull();
  });

  it("negative control: hidden when the staff lens is OFF, even for an admin", () => {
    lens.enabled = false;
    const { container } = render(wrap(<HomeFeedDiagnosticsPanel />));
    expect(container.innerHTML).toBe("");
    expect(probe.run).not.toHaveBeenCalled();
    expect(fns.pulseRun).not.toHaveBeenCalled();
  });

  it("negative control: the carousel probes stay admin-only, even with the lens ON", async () => {
    // 026 T041: the panel now also carries the staff pulse, which is staff-level
    // by design. What must stay admin-only is the carousel permission probe.
    lens.isAdmin = false;
    render(wrap(<HomeFeedDiagnosticsPanel />));
    expect(await screen.findByTestId("staff-pulse")).toBeTruthy();
    expect(screen.queryByText("Clubs carousel")).toBeNull();
    expect(probe.run).not.toHaveBeenCalled();
  });

  it("the probe is not run until the lens is on and the role is confirmed", () => {
    lens.enabled = false;
    lens.isAdmin = true;
    const { rerender } = render(wrap(<HomeFeedDiagnosticsPanel />));
    expect(probe.run).not.toHaveBeenCalled();
    lens.enabled = true;
    rerender(wrap(<HomeFeedDiagnosticsPanel />));
    expect(probe.run).toHaveBeenCalled();
  });
});

describe("DiagnosticsCard copy button", () => {
  const failCheck: DiagnosticCheck = {
    name: "Notification delivery",
    status: "fail",
    value: "7 stuck",
    whatItMeans: "Queued notifications are not reaching anyone.",
    whatToDo: "Open Push diagnostics and re-run the drain.",
    errorText: "delivery_jobs: 7 queued",
  };

  it("shows Copied and resets to Copy error after 2 seconds", async () => {
    vi.useFakeTimers();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true,
    });
    render(wrap(<DiagnosticsCard title="Home feed" checks={[failCheck]} />));
    await act(async () => {
      fireEvent.click(screen.getByText("Copy error"));
    });
    expect(screen.getByText("Copied")).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByText("Copied")).toBeNull();
    expect(screen.getByText("Copy error")).toBeTruthy();
  });

  it("tells the staff member when the copy fails instead of staying silent", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
      configurable: true,
    });
    render(wrap(<DiagnosticsCard title="Home feed" checks={[failCheck]} />));
    await act(async () => {
      fireEvent.click(screen.getByText("Copy error"));
    });
    await waitFor(() => expect(screen.getByText("Copy failed")).toBeTruthy());
  });

  it("negative control: no clipboard API at all is reported as a failure", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    render(wrap(<DiagnosticsCard title="Home feed" checks={[failCheck]} />));
    await act(async () => {
      fireEvent.click(screen.getByText("Copy error"));
    });
    await waitFor(() => expect(screen.getByText("Copy failed")).toBeTruthy());
  });

  it("the copy button meets the 44px target", () => {
    render(wrap(<DiagnosticsCard title="Home feed" checks={[failCheck]} />));
    const button = screen.getByRole("button", { name: "Copy error" });
    expect(button.className).toMatch(/min-h-11/);
  });
});

describe("StaffLensBanner copy goes through t()", () => {
  it("renders the Arabic and Urdu strings, not the English literals, in RTL locales", () => {
    const { unmount } = render(wrap(<StaffLensBanner />, "ar"));
    expect(screen.getByTestId("staff-lens-back").textContent).toBe(translate("ar", "staff.lens.backToMember"));
    expect(screen.getByTestId("staff-lens-back").textContent).not.toBe("Back to member view");
    unmount();
    render(wrap(<StaffLensBanner />, "ur"));
    expect(screen.getByTestId("staff-lens-back").textContent).toBe(translate("ur", "staff.lens.backToMember"));
  });

  it("the back button and the explainer dismiss meet the 44px target", () => {
    window.localStorage.clear();
    render(wrap(<StaffLensBanner />));
    expect(screen.getByTestId("staff-lens-back").className).toMatch(/min-h-11/);
    expect(screen.getByText("Got it").className).toMatch(/min-h-11/);
  });
});

describe("negative control for the i18n assertions", () => {
  it("an unknown key is flagged, so the locale checks above cannot pass vacuously", () => {
    expect(translate("ar", "staff.lens.does-not-exist")).toContain("⟦");
  });
});
