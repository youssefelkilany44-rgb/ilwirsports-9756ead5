/**
 * Verifies the Payments Console optimistic approve/reject contract:
 *  1. Clicking Approve/Reject moves the row out of Pending immediately
 *     (before the network call resolves).
 *  2. On server success, the row stays in its new group after the cache
 *     reconciles with the server response.
 *  3. On server failure, the row rolls back to its prior status.
 *
 * Mirrors the cache-mutation pattern in
 * src/routes/sessions.$sessionId.payments.tsx (function `act`).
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

type Row = { id: string; status: "pending" | "approved" | "rejected"; user_id: string };

function makeClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function Console({
  qc,
  initialRows,
  decide,
}: {
  qc: QueryClient;
  initialRows: Row[];
  decide: (id: string, d: "approved" | "rejected") => Promise<void>;
}) {
  const queryKey = ["session-payments", "s1"];
  const { data } = useQuery({
    queryKey,
    queryFn: async () => initialRows,
  });

  async function act(id: string, decision: "approved" | "rejected") {
    const prev = qc.getQueryData<Row[]>(queryKey);
    qc.setQueryData<Row[]>(queryKey, (rows) =>
      (rows ?? []).map((r) => (r.id === id ? { ...r, status: decision } : r)),
    );
    try {
      await decide(id, decision);
      qc.invalidateQueries({ queryKey });
    } catch {
      qc.setQueryData(queryKey, prev);
    }
  }

  const groups = {
    pending: (data ?? []).filter((r) => r.status === "pending"),
    approved: (data ?? []).filter((r) => r.status === "approved"),
    rejected: (data ?? []).filter((r) => r.status === "rejected"),
  };

  return (
    <div>
      {(["pending", "approved", "rejected"] as const).map((g) => (
        <section key={g} data-testid={`group-${g}`}>
          <h3>
            {g} · {groups[g].length}
          </h3>
          {groups[g].map((r) => (
            <div key={r.id} data-testid={`row-${r.id}`}>
              <span>{r.id}</span>
              <button onClick={() => act(r.id, "approved")}>approve-{r.id}</button>
              <button onClick={() => act(r.id, "rejected")}>reject-{r.id}</button>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function renderConsole(rows: Row[], decide: (id: string, d: "approved" | "rejected") => Promise<void>) {
  const qc = makeClient();
  return {
    qc,
    ...render(
      <QueryClientProvider client={qc}>
        <Console qc={qc} initialRows={rows} decide={decide} />
      </QueryClientProvider>,
    ),
  };
}

beforeEach(() => cleanup());

describe("payments console optimistic approve/reject", () => {
  it("moves a pending row to Approved immediately on click", async () => {
    let resolve: () => void = () => {};
    const rows: Row[] = [{ id: "p1", status: "pending", user_id: "u1" }];
    const decide = (id: string, d: "approved" | "rejected") =>
      new Promise<void>((r) => {
        resolve = () => {
          const row = rows.find((x) => x.id === id);
          if (row) row.status = d;
          r();
        };
      });
    renderConsole(rows, decide);

    await waitFor(() =>
      expect(within(screen.getByTestId("group-pending")).getByText("p1")).toBeTruthy(),
    );

    fireEvent.click(screen.getByText("approve-p1"));

    // Optimistic — row appears in Approved BEFORE the network resolves.
    await waitFor(() =>
      expect(within(screen.getByTestId("group-approved")).getByText("p1")).toBeTruthy(),
    );
    expect(within(screen.getByTestId("group-pending")).queryByText("p1")).toBeNull();

    // Resolve network — row stays Approved.
    resolve();
    await waitFor(() =>
      expect(within(screen.getByTestId("group-approved")).getByText("p1")).toBeTruthy(),
    );
  });

  it("moves a pending row to Rejected immediately on click", async () => {
    const rows: Row[] = [{ id: "p2", status: "pending", user_id: "u2" }];
    const decide = async (id: string, d: "approved" | "rejected") => {
      const r = rows.find((x) => x.id === id);
      if (r) r.status = d;
    };
    renderConsole(rows, decide);

    await waitFor(() =>
      expect(within(screen.getByTestId("group-pending")).getByText("p2")).toBeTruthy(),
    );

    fireEvent.click(screen.getByText("reject-p2"));

    await waitFor(() =>
      expect(within(screen.getByTestId("group-rejected")).getByText("p2")).toBeTruthy(),
    );
    expect(within(screen.getByTestId("group-pending")).queryByText("p2")).toBeNull();
  });

  it("rolls back to Pending when the server rejects approve", async () => {
    const decide = async () => {
      throw new Error("forbidden");
    };
    renderConsole([{ id: "p3", status: "pending", user_id: "u3" }], decide);

    await waitFor(() =>
      expect(within(screen.getByTestId("group-pending")).getByText("p3")).toBeTruthy(),
    );

    fireEvent.click(screen.getByText("approve-p3"));

    // Eventually rolls back — row returns to Pending.
    await waitFor(() =>
      expect(within(screen.getByTestId("group-pending")).getByText("p3")).toBeTruthy(),
    );
    expect(within(screen.getByTestId("group-approved")).queryByText("p3")).toBeNull();
  });

  it("rolls back to Pending when the server rejects reject", async () => {
    const decide = async () => {
      throw new Error("forbidden");
    };
    renderConsole([{ id: "p4", status: "pending", user_id: "u4" }], decide);

    await waitFor(() =>
      expect(within(screen.getByTestId("group-pending")).getByText("p4")).toBeTruthy(),
    );

    fireEvent.click(screen.getByText("reject-p4"));

    await waitFor(() =>
      expect(within(screen.getByTestId("group-pending")).getByText("p4")).toBeTruthy(),
    );
    expect(within(screen.getByTestId("group-rejected")).queryByText("p4")).toBeNull();
  });
});
