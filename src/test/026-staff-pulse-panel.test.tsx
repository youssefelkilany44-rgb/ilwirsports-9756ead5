/**
 * 026 T041 — the staff pulse, rendered inside the staff-lens diagnostics.
 *
 * The panel must be honest in five states: loading, partial failure (one
 * section dead, the rest real), total failure, "not tracked", and empty. The
 * spec names those four plus loading, so each gets its own assertion here.
 *
 * `vitest.workspace.ts` runs with `globals: false`, so Testing Library never
 * registers its auto-cleanup — every render below would otherwise stack and
 * `getByTestId` would find several matches.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { LocaleStoreProvider } from "@/lib/i18n";

const lens = vi.hoisted(() => ({ enabled: true, isStaff: true, isAdmin: true }));

/** Both server functions go through `useServerFn`; identity decides which runs. */
const fns = vi.hoisted(() => ({
  diagnostics: { kind: "diagnostics" },
  pulse: { kind: "pulse" },
  run: { pulse: vi.fn(), diagnostics: vi.fn(), agent: vi.fn() },
}));

vi.mock("@/hooks/use-staff-lens", () => ({ useStaffLens: () => lens }));
vi.mock("@/lib/home-feed-diagnostics.functions", () => ({
  getHomeFeedDiagnostics: fns.diagnostics,
}));
vi.mock("@/lib/staff-pulse.functions", () => ({ getStaffPulse: fns.pulse }));
vi.mock("@/lib/article-agent-home-pulse.functions", () => ({
  getHomeArticleAgentPulse: { kind: "article-agent" },
}));
vi.mock("@tanstack/react-start", () => ({
  useServerFn:
    (fn: { kind?: string }) =>
    (...args: unknown[]) =>
      fn?.kind === "pulse"
        ? fns.run.pulse(...args)
        : fn?.kind === "article-agent"
          ? fns.run.agent(...args)
          : fns.run.diagnostics(...args),
}));

const { HomeFeedDiagnosticsPanel, StaffPulsePanel } =
  await import("@/components/home/HomeFeedDiagnosticsPanel");

function wrap(ui: ReactNode, locale: "en" | "ar" | "ur" = "en") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <LocaleStoreProvider initial={locale}>{ui}</LocaleStoreProvider>
    </QueryClientProvider>
  );
}

const PULSE = {
  signups: { ok: true, value: { today: 4, d2: 9, d7: 21 } },
  errors: { ok: true, value: { users2d: 2, users7d: 5, truncated: false } },
  visitors: { ok: true, value: { visitors: 37, events: 738, tracked: true, truncated: false } },
  needsAction: { ok: true, value: { pendingClubJoins: 2, openReports: 1, pendingPayments: 3 } },
  mytDayStart: "2026-10-28T16:00:00.000Z",
  generatedAt: "2026-10-29T02:00:00.000Z",
};

beforeEach(() => {
  lens.enabled = true;
  lens.isStaff = true;
  lens.isAdmin = true;
  fns.run.pulse.mockReset();
  fns.run.diagnostics.mockReset();
  fns.run.agent.mockReset();
  fns.run.pulse.mockResolvedValue(PULSE);
  fns.run.diagnostics.mockResolvedValue({ rows: [] });
  fns.run.agent.mockResolvedValue({
    dayMYT: "2026-11-11",
    published: { ok: true, value: 1 },
    runs: { ok: true, value: { total: 2, completed: 1, failed: 0, skipped: 1, other: 0 } },
    gsc: { ok: true, value: null },
    schedulerVerified: false,
    checkedAt: "2026-11-11T02:00:00.000Z",
  });
});

afterEach(cleanup);

describe("026 T041 staff pulse panel", () => {
  it("shows the four sections with real numbers", async () => {
    render(wrap(<StaffPulsePanel />));

    expect(await screen.findByTestId("staff-pulse-signups")).toBeTruthy();
    expect(screen.getByText("New signups")).toBeTruthy();
    expect(screen.getByText("21")).toBeTruthy();
    expect(screen.getByText("People hitting errors")).toBeTruthy();
    expect(screen.getByText("Visitors (7 days)")).toBeTruthy();
    expect(screen.getByText("37")).toBeTruthy();
    expect(screen.getByText("738 events")).toBeTruthy();
    expect(screen.getByText("Waiting on staff")).toBeTruthy();
    expect(screen.getByText("Club join requests")).toBeTruthy();
  });

  it("shows a loading line while the pulse is still being read", async () => {
    fns.run.pulse.mockReturnValue(new Promise(() => {}));

    render(wrap(<StaffPulsePanel />));

    expect(await screen.findByTestId("staff-pulse-loading")).toBeTruthy();
    expect(screen.getByText("Reading the pulse…")).toBeTruthy();
  });

  it("names a dead section without blanking its neighbours", async () => {
    fns.run.pulse.mockResolvedValue({
      ...PULSE,
      visitors: { ok: false },
      needsAction: { ok: false },
    });

    render(wrap(<StaffPulsePanel />));

    expect(await screen.findByTestId("staff-pulse-visitors")).toBeTruthy();
    expect(screen.getAllByText("This section could not be read.")).toHaveLength(2);
    // The surviving sections still carry their real counts.
    expect(screen.getByText("21")).toBeTruthy();
    expect(screen.getByText("5")).toBeTruthy();
  });

  it("offers a retry when the whole read fails", async () => {
    fns.run.pulse.mockRejectedValueOnce(new Error("Role check failed."));

    render(wrap(<StaffPulsePanel />));

    const alert = await screen.findByTestId("staff-pulse-error");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(screen.getByText("Role check failed.")).toBeTruthy();

    fireEvent.click(screen.getByText("Try again"));
    await waitFor(() => expect(fns.run.pulse).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId("staff-pulse-signups")).toBeTruthy();
  });

  it("says 'not tracked' instead of '0 visitors' when analytics has no rows", async () => {
    fns.run.pulse.mockResolvedValue({
      ...PULSE,
      visitors: { ok: true, value: { visitors: 0, events: 0, tracked: false, truncated: false } },
    });

    render(wrap(<StaffPulsePanel />));

    expect(await screen.findByTestId("staff-pulse-not-tracked")).toBeTruthy();
    expect(screen.getByText("Not tracked")).toBeTruthy();
    expect(screen.queryByText("0 events")).toBeNull();
  });

  it("says nothing is waiting when every queue is empty", async () => {
    fns.run.pulse.mockResolvedValue({
      ...PULSE,
      needsAction: {
        ok: true,
        value: { pendingClubJoins: 0, openReports: 0, pendingPayments: 0 },
      },
    });

    render(wrap(<StaffPulsePanel />));

    expect(await screen.findByTestId("staff-pulse-empty")).toBeTruthy();
    expect(screen.getByText("Nothing is waiting on staff.")).toBeTruthy();
  });

  it("says 'at least' when a read hit its row cap", async () => {
    fns.run.pulse.mockResolvedValue({
      ...PULSE,
      errors: {
        ok: true,
        value: { users2d: 5000, users7d: 5000, truncated: true },
      },
    });

    render(wrap(<StaffPulsePanel />));

    expect(await screen.findByTestId("staff-pulse-errors")).toBeTruthy();
    expect(screen.getAllByText("at least 5000")).toHaveLength(2);
  });

  it("translates the section titles", async () => {
    render(wrap(<StaffPulsePanel />, "ar"));

    expect(await screen.findByText("تسجيلات جديدة")).toBeTruthy();
    expect(screen.getByText("اليوم في لمحة")).toBeTruthy();
  });

  it("shows the pulse to staff but keeps the carousel probes admin-only", async () => {
    lens.isAdmin = false;

    render(wrap(<HomeFeedDiagnosticsPanel />));

    expect(await screen.findByTestId("staff-pulse")).toBeTruthy();
    expect(fns.run.diagnostics).not.toHaveBeenCalled();
  });

  it("keeps article-agent receipts and error-cause navigation admin-only", async () => {
    render(wrap(<HomeFeedDiagnosticsPanel />));
    expect(await screen.findByTestId("home-article-agent-pulse")).toBeTruthy();
    expect(await screen.findByText("Review causes, people and timestamps")).toBeTruthy();
    expect((await screen.findByTestId("article-pulse-published")).textContent).toBe("1");
    expect(screen.getByText(/Scheduler verification: not confirmed/)).toBeTruthy();
    cleanup();
    lens.isAdmin = false;
    render(wrap(<HomeFeedDiagnosticsPanel />));
    expect(await screen.findByTestId("staff-pulse-errors")).toBeTruthy();
    expect(screen.queryByTestId("home-article-agent-pulse")).toBeNull();
    expect(screen.queryByText("Review causes, people and timestamps")).toBeNull();
    expect(fns.run.agent).toHaveBeenCalledTimes(1);
  });

  it("labels GSC snapshot provenance instead of treating cron zeroes as live Google measurements", async () => {
    fns.run.agent.mockResolvedValue({
      dayMYT: "2026-11-11",
      published: { ok: true, value: 1 },
      runs: {
        ok: true,
        value: { total: 1, truncated: false, completed: 1, failed: 0, skipped: 0, other: 0 },
      },
      gsc: {
        ok: true,
        value: { capturedFor: "2026-11-09", clicks: 0, impressions: 0, source: "cron" },
      },
      schedulerVerified: false,
      checkedAt: "2026-11-11T02:00:00.000Z",
    });
    render(wrap(<HomeFeedDiagnosticsPanel />));
    expect(await screen.findByText(/Saved source: cron/)).toBeTruthy();
    expect(screen.getByText(/Google API confirmation not established/)).toBeTruthy();
  });

  it("negative control: nothing renders when the staff lens is off", () => {
    lens.enabled = false;

    const { container } = render(wrap(<HomeFeedDiagnosticsPanel />));

    expect(container.innerHTML).toBe("");
    expect(fns.run.pulse).not.toHaveBeenCalled();
    expect(fns.run.diagnostics).not.toHaveBeenCalled();
  });
});

describe("Staff auth and client reliability tiles", () => {
  it("shows named method states and safe incident and timing summaries", async () => {
    fns.run.pulse.mockResolvedValue({
      ...PULSE,
      authMethods:{ok:true,value:{unattributedReports:0,reportingIncomplete:false,methods:[
        {method:"email",status:"recent",enabled:true,recentIdentities:1,lastSignIn:"2026-10-29T01:00:00Z"},
        {method:"google",status:"issue",enabled:false,recentIdentities:2,lastSignIn:"2026-10-29T01:01:00Z"},
        {method:"apple",status:"unknown",enabled:true,recentIdentities:0,lastSignIn:null},
      ]}},
      errors:{ok:true,value:{...PULSE.errors.value,total2d:6,total7d:29,anonymous7d:17,causes:[{cause:"storage",count:3}],latestAt:null}},
      performance:{ok:true,value:{samples:4,p95Ms:920,truncated:false}},
    });
    render(wrap(<StaffPulsePanel />));
    expect(await screen.findByTestId("auth-method-email")).toHaveTextContent("Recent sign-in");
    expect(screen.getByTestId("auth-method-google")).toHaveTextContent("Disabled in backend");
    expect(screen.getByTestId("auth-method-apple")).toHaveTextContent("Not verified");
    expect(screen.getByTestId("staff-pulse-errors")).toHaveTextContent("17 anonymous");
    expect(screen.getByText("Browser storage")).toBeTruthy();
    expect(screen.getByTestId("staff-pulse-performance")).toHaveTextContent("920 ms");
  });

  it("does not show green or invent counts if the provider read fails", async () => {
    fns.run.pulse.mockResolvedValue({...PULSE,authMethods:{ok:false},performance:{ok:false}});
    render(wrap(<StaffPulsePanel />));
    expect(await screen.findByTestId("auth-method-email")).toHaveTextContent("Not verified");
    expect(screen.getAllByText("Sign-in evidence unavailable")).toHaveLength(3);
    expect(screen.getByText("Provider health read unavailable.")).toBeTruthy();
    expect(screen.queryByText("Recent sign-in")).toBeNull();
    expect(screen.getByText("Awaiting tab-switch timings")).toBeTruthy();
  });
});


describe("Unattributed authentication reports", () => {
  it("shows a separate warning, never a provider-specific outage, for legacy client metadata", async () => {
    fns.run.pulse.mockResolvedValue({...PULSE,authMethods:{ok:true,value:{
      unattributedReports:2, reportingIncomplete:true, methods:["email","google","apple"].map(method=>({method,status:"unknown",enabled:true,recentIdentities:1,lastSignIn:"2026-10-29T01:00:00Z"})),
    }}});
    render(wrap(<StaffPulsePanel />));
    expect(await screen.findByText("2 authentication issue reports in the sampled events (provider unverified).")).toBeTruthy();
    expect(screen.getByText("Partial or unavailable client telemetry; absence of reports is not a health check.")).toBeTruthy();
    expect(screen.getByTestId("auth-method-google")).toHaveTextContent("Not verified");
    expect(screen.queryByText("Disabled in backend")).toBeNull();
    expect(screen.queryByText("Recent sign-in")).toBeNull();
  });
});
