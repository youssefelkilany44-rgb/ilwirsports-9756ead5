// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BackgroundJobsResult } from "@/lib/store/background-jobs";
import { paidJobPage, paidJobRow } from "./fixtures/paid-job-read";
const fixture = vi.hoisted(() => ({ actor: "alice" as string | null, read: vi.fn() }));
vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => fixture.actor }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store-background-jobs.functions", () => ({ listStoreBackgroundJobs: fixture.read }));
import { StoreBackgroundJobsPanel } from "@/components/admin/StoreBackgroundJobsPanel";
let client: QueryClient;
function tree() {
  return (
    <QueryClientProvider client={client}>
      <StoreBackgroundJobsPanel />
    </QueryClientProvider>
  );
}
function deferred() {
  let resolve!: (value: BackgroundJobsResult) => void;
  const promise = new Promise<BackgroundJobsResult>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
beforeEach(() => {
  fixture.actor = "alice";
  fixture.read.mockReset().mockResolvedValue(paidJobPage());
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  cleanup();
  client.clear();
});

describe("actual paid-job panel", () => {
  it("shows bounded recorded acceptance, MYT timestamps and no delivery/worker claim", async () => {
    render(tree());
    await screen.findByText("Acceptance recorded");
    expect(screen.getByRole("heading", { name: "Paid-order message jobs" })).toBeTruthy();
    expect(screen.getByText(/1 job records on this page/)).toBeTruthy();
    expect(
      screen.getByText(/Provider acceptance is recorded. Inbox delivery remains unverified/),
    ).toBeTruthy();
    expect(screen.getByText(/Checked .*MYT/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(
      /store_paid_delivery_jobs|recipient_user_id|lease_id|Delivered|Succeeded/,
    );
    expect(fixture.read).toHaveBeenCalledWith({
      data: { family: "paid_delivery", limit: 25, before: undefined },
    });
  });
  it("does not fetch or show private data before identity resolves", () => {
    fixture.actor = null;
    render(tree());
    expect(fixture.read).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", { name: "Paid-order message jobs" })).toBeNull();
  });
  it("keeps loading and refresh-disabled state visible until the read settles", async () => {
    const pending = deferred();
    fixture.read.mockReturnValue(pending.promise);
    render(tree());
    expect(screen.getByText("Loading job records…")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Refresh jobs" })).toHaveProperty("disabled", true);
    await act(async () => pending.resolve(paidJobPage()));
    await screen.findByText("Acceptance recorded");
  });
  it("keeps empty reads distinct from failures and suppresses old rows after failed refresh", async () => {
    fixture.read
      .mockResolvedValueOnce(paidJobPage())
      .mockRejectedValueOnce(new Error("private credential detail"));
    render(tree());
    await screen.findByText("Acceptance recorded");
    fireEvent.click(screen.getByRole("button", { name: "Refresh jobs" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("Acceptance recorded")).toBeNull();
    expect(screen.queryByText(/job records on this page/)).toBeNull();
    expect(document.body.textContent).not.toContain("private credential detail");
    fixture.read.mockResolvedValue(paidJobPage({ jobs: [], returned: 0 }));
    fireEvent.click(screen.getByRole("button", { name: "Retry read" }));
    await screen.findByText(/No job rows were returned for this page/);
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("rechecks the new actor and shows restricted access without the former admin's rows", async () => {
    const view = render(tree());
    await screen.findByText("Acceptance recorded");
    fixture.read.mockRejectedValue(new Error("Admin access required"));
    fixture.actor = "member";
    view.rerender(tree());
    expect(screen.queryByText("Acceptance recorded")).toBeNull();
    await screen.findByText("Admin access is required to read job records.");
  });
  it("isolates late A/B/A responses using fresh mounted actor sessions", async () => {
    const firstA = deferred(),
      firstB = deferred(),
      secondA = deferred();
    fixture.read
      .mockReturnValueOnce(firstA.promise)
      .mockReturnValueOnce(firstB.promise)
      .mockReturnValueOnce(secondA.promise);
    const view = render(tree());
    await waitFor(() => expect(fixture.read).toHaveBeenCalledTimes(1));
    fixture.actor = "bob";
    view.rerender(tree());
    await waitFor(() => expect(fixture.read).toHaveBeenCalledTimes(2));
    fixture.actor = "alice";
    view.rerender(tree());
    await waitFor(() => expect(fixture.read).toHaveBeenCalledTimes(3));
    await act(async () => {
      firstA.resolve(paidJobPage());
      firstB.resolve(
        paidJobPage({ jobs: [{ ...paidJobPage().jobs[0], recorded_status: "failed" }] }),
      );
    });
    expect(screen.queryByText("Acceptance recorded")).toBeNull();
    expect(screen.queryByText("Failure recorded")).toBeNull();
    expect(screen.getByText("Loading job records…")).toBeTruthy();
    await act(async () =>
      secondA.resolve(
        paidJobPage({ jobs: [{ ...paidJobPage().jobs[0], recorded_status: "sending" }] }),
      ),
    );
    await screen.findByText("Sending · recorded");
    expect(screen.queryByText("Acceptance recorded")).toBeNull();
  });
  it("hides a pending private read after logout even when the response arrives", async () => {
    const pending = deferred();
    fixture.read.mockReturnValue(pending.promise);
    const view = render(tree());
    await waitFor(() => expect(fixture.read).toHaveBeenCalledTimes(1));
    fixture.actor = null;
    view.rerender(tree());
    await act(async () => pending.resolve(paidJobPage()));
    expect(screen.queryByText("Acceptance recorded")).toBeNull();
    expect(screen.queryByRole("heading", { name: "Paid-order message jobs" })).toBeNull();
  });
  it("pages with the server cursor and returns to the latest page without a write", async () => {
    const first = paidJobPage({
      jobs: Array.from({ length: 25 }, (_, index) => ({
        ...paidJobPage().jobs[0],
        id: paidJobRow(index + 1).id,
      })),
      returned: 25,
      has_more: true,
      next_before: "opaque_cursor_for_second_page",
    });
    fixture.read
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(paidJobPage({ jobs: [], returned: 0 }))
      .mockResolvedValueOnce(first);
    render(tree());
    await screen.findByText(/25 job records on this page/);
    expect(screen.getByRole("button", { name: "Previous jobs" })).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Next jobs" }));
    await screen.findByText(/No job rows were returned for this page/);
    expect(fixture.read).toHaveBeenLastCalledWith({
      data: { family: "paid_delivery", limit: 25, before: "opaque_cursor_for_second_page" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Latest jobs" }));
    await screen.findByText(/25 job records on this page/);
    expect(fixture.read).toHaveBeenLastCalledWith({
      data: { family: "paid_delivery", limit: 25, before: undefined },
    });
  });
  it("refuses malformed server data rather than displaying fabricated counts", async () => {
    fixture.read.mockResolvedValue(paidJobPage({ returned: 99 }));
    render(tree());
    await screen.findByRole("alert");
    expect(screen.queryByText("Acceptance recorded")).toBeNull();
    expect(screen.queryByText(/job records on this page/)).toBeNull();
  });
});
