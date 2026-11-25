// @vitest-environment happy-dom
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  webhookRowToJob,
  summariseAutomationJobs,
  type WebhookJobRow,
} from "@/lib/automation-jobs";

const query = vi.hoisted(() => ({
  data: undefined as unknown,
  isLoading: false,
  error: null as unknown,
  isFetching: false,
  refetch: vi.fn(),
}));
vi.mock("@tanstack/react-query", () => ({ useQuery: () => query }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
vi.mock("@/lib/store-admin.functions", () => ({ getAutomationJobs: vi.fn() }));
vi.mock("@/lib/admin-guard", () => ({ requireAdminSession: vi.fn() }));
vi.mock("@/components/admin/FreeProductJourneyPanel", () => ({
  FreeProductJourneyPanel: () => <div data-testid="preserved-journey-panel" />,
}));
vi.mock("@/components/admin/OmniWorkflowPanel", () => ({
  OmniWorkflowPanel: () => <div data-testid="preserved-workflow-panel" />,
}));
vi.mock("@/components/admin/StoreBackgroundJobsPanel", () => ({
  StoreBackgroundJobsPanel: () => <div data-testid="preserved-paid-job-panel" />,
}));

import { Route } from "@/routes/admin.store.automation";
const Page = Route.options.component as ComponentType;
const row = (patch: Partial<WebhookJobRow> = {}): WebhookJobRow => ({
  id: "11111111-1111-4111-8111-111111111111",
  provider: "hitpay",
  event_type: "completed",
  order_id: null,
  signature_valid: true,
  http_status: 200,
  error: "signature_verified_with_secondary_salt:HITPAY_LIVE_STANDBY_SALT:salt_slot=standby",
  created_at: "2026-11-25T02:30:00Z",
  ...patch,
});
function data(rows: WebhookJobRow[] = [row()], hasMore = false) {
  const jobs = rows.map((r) => webhookRowToJob(r, new Date("2026-11-25T02:30:01Z")));
  return { jobs, summary: summariseAutomationJobs(jobs), limit: 100, has_more: hasMore };
}
beforeEach(() => {
  query.data = data();
  query.isLoading = false;
  query.error = null;
  query.isFetching = false;
  query.refetch.mockReset();
});
afterEach(cleanup);

describe("actual automation observation screen", () => {
  it("shows informational secondary-salt evidence without a failed-delivery claim", () => {
    render(<Page />);
    expect(screen.getByRole("heading", { name: "Webhook observations" })).toBeTruthy();
    expect(screen.getByText("Status recorded", { exact: true })).toBeTruthy();
    expect(screen.getByText(/Informational note:/)).toBeTruthy();
    expect(screen.queryByText("Failure recorded", { exact: true })).toBeNull();
    expect(document.body.textContent).not.toMatch(
      /Needs a human|Delivery acknowledged|succeeded|HITPAY_LIVE_STANDBY_SALT/,
    );
    expect(screen.getByText(/Origin unverified · Signature recorded valid/)).toBeTruthy();
    expect(screen.getByText(/Recorded .*MYT/)).toBeTruthy();
  });

  it("labels all counts as a bounded observation sample", () => {
    query.data = data([row()], true);
    render(<Page />);
    expect(screen.getByText(/1 observation rows shown, limited to the latest 100/)).toBeTruthy();
    expect(screen.getByText(/More rows exist beyond this sample/)).toBeTruthy();
    expect(
      screen.getByText(/Counts do not represent unique deliveries or background jobs/),
    ).toBeTruthy();
    expect(screen.getByRole("status", { name: "Observation summary" })).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Job summary" })).toBeNull();
  });

  it("keeps invalid-signature evidence visible without an unchanged-order assertion", () => {
    query.data = data([row({ signature_valid: false, http_status: 401 })]);
    render(<Page />);
    expect(screen.getByText("Failure recorded", { exact: true })).toBeTruthy();
    expect(screen.getByText(/Signature recorded invalid/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("NOT moved");
  });

  it("shows missing verification as an unknown outcome", () => {
    query.data = data([row({ signature_valid: null, http_status: null, error: null })]);
    render(<Page />);
    expect(screen.getByText("Unknown outcome", { exact: true })).toBeTruthy();
    expect(screen.getByText(/HTTP outcome unknown/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/running|retrying|queued/);
  });

  it("keeps an empty observation read distinct from a quiet shop or no jobs", () => {
    query.data = data([]);
    render(<Page />);
    expect(screen.getByTestId("admin-store-automation-empty")).toBeTruthy();
    expect(screen.getByText("No observation rows")).toBeTruthy();
    expect(
      screen.getByText(/Provider traffic and background-job status remain unverified/),
    ).toBeTruthy();
  });

  it("shows a failed read and suppresses stale counts and success rows", () => {
    query.error = new Error("AUTOMATION_JOBS_UNAVAILABLE");
    render(<Page />);
    expect(screen.getByTestId("admin-store-automation-failed")).toBeTruthy();
    expect(screen.queryByRole("status", { name: "Observation summary" })).toBeNull();
    expect(screen.queryByText("Status recorded", { exact: true })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(query.refetch).toHaveBeenCalledTimes(1);
  });

  it("keeps loading, restricted and refresh states distinct", () => {
    query.data = undefined;
    query.isLoading = true;
    query.isFetching = true;
    const view = render(<Page />);
    expect(screen.getByTestId("admin-store-automation-loading")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Refresh" })).toHaveProperty("disabled", true);
    query.isLoading = false;
    query.isFetching = false;
    query.error = new Error("Not authorized");
    view.rerender(<Page />);
    expect(screen.getByTestId("admin-store-automation-restricted")).toBeTruthy();
  });

  it("preserves the existing workflow and free-product journey panels", () => {
    render(<Page />);
    expect(screen.getByTestId("preserved-workflow-panel")).toBeTruthy();
    expect(screen.getByTestId("preserved-journey-panel")).toBeTruthy();
    expect(screen.getByTestId("preserved-paid-job-panel")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(query.refetch).toHaveBeenCalledTimes(1);
  });
});
