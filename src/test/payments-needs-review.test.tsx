/**
 * Verifies the "Needs review" tab + "Mark reviewed" action contract:
 *  1. A row with manual_review_status === "needs_review" appears in the
 *     Needs-review tab and exposes a Mark-reviewed button.
 *  2. Clicking the button optimistically clears manual_review_status to
 *     "reviewed", removes the row from the tab, and persists.
 *  3. On server failure, the row rolls back into the tab.
 *
 * Mirrors the cache mutation in `clearReview` in
 * src/routes/sessions.$sessionId.payments.tsx.
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
  within,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import React from "react";

type Row = {
  id: string;
  status: "pending" | "approved" | "rejected";
  user_id: string;
  receipt_url: string | null;
  amount_cents: number | null;
  manual_review_status: "none" | "needs_review" | "reviewed";
  receipt_hash?: string | null;
  receipt_flags?: any;
};

function makeClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function NeedsReviewConsole({
  qc,
  initialRows,
  markReviewed,
}: {
  qc: QueryClient;
  initialRows: Row[];
  markReviewed: (id: string) => Promise<void>;
}) {
  const queryKey = ["session-payments", "s1"];
  const { data } = useQuery({
    queryKey,
    queryFn: async () => initialRows,
  });

  async function clearReview(id: string) {
    const prev = qc.getQueryData<Row[]>(queryKey);
    qc.setQueryData<Row[]>(queryKey, (rows) =>
      (rows ?? []).map((r) =>
        r.id === id ? { ...r, manual_review_status: "reviewed" } : r,
      ),
    );
    try {
      await markReviewed(id);
      qc.invalidateQueries({ queryKey });
    } catch {
      qc.setQueryData(queryKey, prev);
    }
  }

  // Mirror the production tab filter exactly.
  const needsReview = (data ?? []).filter(
    (r) => r.manual_review_status === "needs_review",
  );

  return (
    <section data-testid="tab-needs-review">
      <h3 data-testid="needs-review-count">needs · {needsReview.length}</h3>
      {needsReview.map((r) => (
        <div key={r.id} data-testid={`row-${r.id}`}>
          <span>{r.id}</span>
          <button
            data-testid={`mark-reviewed-${r.id}`}
            onClick={() => clearReview(r.id)}
          >
            Mark reviewed
          </button>
        </div>
      ))}
    </section>
  );
}

function renderConsole(rows: Row[], markReviewed: (id: string) => Promise<void>) {
  const qc = makeClient();
  return {
    qc,
    ...render(
      <QueryClientProvider client={qc}>
        <NeedsReviewConsole qc={qc} initialRows={rows} markReviewed={markReviewed} />
      </QueryClientProvider>,
    ),
  };
}

const baseRow = (overrides: Partial<Row>): Row => ({
  id: "p1",
  status: "pending",
  user_id: "u1",
  receipt_url: "https://x/r.png",
  amount_cents: 1000,
  manual_review_status: "needs_review",
  ...overrides,
});

beforeEach(() => cleanup());

describe("payments console — Needs review tab + Mark reviewed", () => {
  it("only shows rows whose manual_review_status === 'needs_review'", async () => {
    const rows = [
      baseRow({ id: "needs-1", manual_review_status: "needs_review" }),
      baseRow({ id: "clean-2", manual_review_status: "none" }),
      baseRow({ id: "done-3", manual_review_status: "reviewed" }),
    ];
    renderConsole(rows, async () => {});

    await waitFor(() =>
      expect(screen.getByTestId("needs-review-count").textContent).toContain("1"),
    );
    const tab = screen.getByTestId("tab-needs-review");
    expect(within(tab).getByText("needs-1")).toBeTruthy();
    expect(within(tab).queryByText("clean-2")).toBeNull();
    expect(within(tab).queryByText("done-3")).toBeNull();
  });

  it("clears the row from the tab optimistically and keeps it cleared after success", async () => {
    const rows = [baseRow({ id: "p7", manual_review_status: "needs_review" })];
    let resolve: () => void = () => {};
    const markReviewed = (_id: string) =>
      new Promise<void>((r) => {
        resolve = () => {
          rows[0].manual_review_status = "reviewed";
          r();
        };
      });
    renderConsole(rows, markReviewed);

    await waitFor(() =>
      expect(within(screen.getByTestId("tab-needs-review")).getByText("p7")).toBeTruthy(),
    );

    fireEvent.click(screen.getByTestId("mark-reviewed-p7"));

    // Optimistic — row leaves the tab BEFORE the network resolves.
    await waitFor(() =>
      expect(
        within(screen.getByTestId("tab-needs-review")).queryByText("p7"),
      ).toBeNull(),
    );
    expect(screen.getByTestId("needs-review-count").textContent).toContain("0");

    // Resolve network — row stays out.
    resolve();
    await waitFor(() =>
      expect(
        within(screen.getByTestId("tab-needs-review")).queryByText("p7"),
      ).toBeNull(),
    );
  });

  it("rolls back into the tab when markPaymentReviewed fails", async () => {
    const rows = [baseRow({ id: "p8", manual_review_status: "needs_review" })];
    const markReviewed = async () => {
      throw new Error("Not the host");
    };
    renderConsole(rows, markReviewed);

    await waitFor(() =>
      expect(within(screen.getByTestId("tab-needs-review")).getByText("p8")).toBeTruthy(),
    );

    fireEvent.click(screen.getByTestId("mark-reviewed-p8"));

    // Eventually rolls back — row returns to the tab.
    await waitFor(() =>
      expect(within(screen.getByTestId("tab-needs-review")).getByText("p8")).toBeTruthy(),
    );
    expect(screen.getByTestId("needs-review-count").textContent).toContain("1");
  });
});
