/**
 * T070 — `/admin/sessions`: the all-sessions index.
 *
 * Three things are pinned here, in order of how expensive they are to get
 * wrong:
 *
 * 1. **Which filters reach the query.** A filter that is present but blank must
 *    be dropped, not applied — an empty search box that narrows the list to
 *    titles containing "" would look like a working filter while quietly
 *    returning nothing. This is asserted against a recording stub, so the test
 *    states exactly which query methods were called.
 * 2. **Cancel cannot happen without a reason.** `cancelStaffSession` enforces
 *    min 3 characters server-side; the dialog must not send a request it knows
 *    will be refused, and it must not send one on a typo-length reason.
 * 3. **The roster shows who already paid.** Cancelling a session that took money
 *    is a refund event, and the operator has to see that before pressing it.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderInProbe } from "./support/route-scan";
import { Route as SessionsRoute } from "@/routes/admin.sessions";
import { Route as AdminRoute } from "@/routes/admin";
import { applySessionFilters } from "@/lib/admin-sessions-list.functions";

const listMock = vi.fn();
const rosterMock = vi.fn();
const cancelMock = vi.fn();

/** Stable identities so `useServerFn` can tell the three server fns apart. */
const sentinels = vi.hoisted(() => ({
  list: { __fn: "list" },
  roster: { __fn: "roster" },
  cancel: { __fn: "cancel" },
}));

vi.mock("@/lib/admin-sessions-list.functions", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    listStaffSessions: sentinels.list,
    getStaffSessionRoster: sentinels.roster,
  };
});
vi.mock("@/lib/staff-surfaces.functions", () => ({ cancelStaffSession: sentinels.cancel }));
vi.mock("@tanstack/react-start", async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useServerFn: (fn: unknown) => {
    if (fn === sentinels.list) return listMock;
    if (fn === sentinels.roster) return rosterMock;
    if (fn === sentinels.cancel) return cancelMock;
    return listMock;
  },
}));

afterEach(cleanup);

/** A query stub that records every filter method it is given. */
function recordingQuery(): { calls: [string, ...unknown[]][] } {
  const calls: [string, ...unknown[]][] = [];
  const q: any = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === "calls") return calls;
        if (prop === "then") return undefined;
        return (...args: unknown[]) => {
          calls.push([prop, ...args]);
          return q;
        };
      },
    },
  );
  return q;
}

describe("T070 — session filters", () => {
  it("drops a blank search instead of narrowing to an empty title match", () => {
    const q = recordingQuery();
    applySessionFilters(q, { search: "   " });
    expect(q.calls.map((c) => c[0])).not.toContain("ilike");
  });

  it("sends a real search term to ilike on the title", () => {
    const q = recordingQuery();
    applySessionFilters(q, { search: "  futsal  " });
    const ilike = q.calls.find((c) => c[0] === "ilike");
    expect(ilike).toEqual(["ilike", "title", "%futsal%"]);
  });

  it("treats status 'all' as no filter", () => {
    const q = recordingQuery();
    applySessionFilters(q, { status: "all" });
    expect(q.calls.map((c) => c[0])).not.toContain("eq");
  });

  it("filters by a concrete status", () => {
    const q = recordingQuery();
    applySessionFilters(q, { status: "cancelled" });
    expect(q.calls).toContainEqual(["eq", "status", "cancelled"]);
  });

  it("filters by city only when one is chosen", () => {
    const blank = recordingQuery();
    applySessionFilters(blank, { city: "" });
    expect(blank.calls).not.toContainEqual(["eq", "city", ""]);

    const real = recordingQuery();
    applySessionFilters(real, { city: "Kuala Lumpur" });
    expect(real.calls).toContainEqual(["eq", "city", "Kuala Lumpur"]);
  });

  it("applies both date bounds inclusively on start_at", () => {
    const q = recordingQuery();
    applySessionFilters(q, { from: "2026-10-01", to: "2026-10-31" });
    expect(q.calls).toContainEqual(["gte", "start_at", "2026-10-01"]);
    expect(q.calls).toContainEqual(["lte", "start_at", "2026-10-31"]);
  });
});

describe("T070 — the /admin/sessions page", () => {
  const Page = SessionsRoute.options.component as unknown as () => React.ReactElement;

  const row = {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Sunday Futsal @ RSX",
    status: "open",
    city: "Kuala Lumpur",
    capacity: 10,
    fee_cents: 2500,
    currency: "MYR",
    start_at: "2026-10-25T10:00:00.000Z",
    end_at: "2026-10-25T12:00:00.000Z",
    host_id: "22222222-2222-4222-8222-222222222222",
  };

  it("renders a session row with its status", async () => {
    listMock.mockResolvedValue({ rows: [row], total: 1, cities: ["Kuala Lumpur"] });
    const { rendered } = await renderInProbe(<Page />);
    const container = rendered.container;

    await waitFor(() =>
      expect(container.querySelectorAll('[data-testid="admin-session-row"]').length).toBe(1),
    );
    expect(container.textContent).toContain("Sunday Futsal @ RSX");
    expect(
      container.querySelector('[data-testid="admin-session-status"]')?.textContent,
    ).toContain("open");
    expect(container.textContent).toContain("1 session");
  });

  it("shows the empty state, not a blank list, when nothing matches", async () => {
    listMock.mockResolvedValue({ rows: [], total: 0, cities: [] });
    const { rendered } = await renderInProbe(<Page />);
    const container = rendered.container;

    await waitFor(() =>
      expect(
        container.querySelector('[data-testid="admin-sessions-empty"]'),
      ).not.toBeNull(),
    );
    expect(container.textContent).toContain("No sessions match these filters");
  });

  it("shows the roster and warns when participants already paid", async () => {
    listMock.mockResolvedValue({ rows: [row], total: 1, cities: [] });
    rosterMock.mockResolvedValue({
      session: row,
      participants: [
        { user_id: "u1", status: "joined", payment_status: "paid", profile: { display_name: "Aiman" } },
        { user_id: "u2", status: "joined", payment_status: "pending", profile: null },
      ],
      paidCount: 1,
    });
    const { rendered } = await renderInProbe(<Page />);
    const container = rendered.container;
    const getByText = rendered.getByText;

    await waitFor(() =>
      expect(container.querySelectorAll('[data-testid="admin-session-row"]').length).toBe(1),
    );
    fireEvent.click(getByText("Roster"));

    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-testid="admin-session-participant"]').length,
      ).toBe(2),
    );
    expect(container.textContent).toContain("1 already paid");
    expect(container.textContent).toContain("Aiman");
  });

  it("refuses to send a cancel with a reason shorter than 3 characters", async () => {
    listMock.mockResolvedValue({ rows: [row], total: 1, cities: [] });
    const { rendered } = await renderInProbe(<Page />);
    const container = rendered.container;
    const getByText = rendered.getByText;
    const getByLabelText = rendered.getByLabelText;

    await waitFor(() =>
      expect(container.querySelectorAll('[data-testid="admin-session-row"]').length).toBe(1),
    );
    fireEvent.click(getByText("Cancel"));

    // The dialog heading and the confirm button share this text — target the button.
    const confirm = rendered.getByRole("button", { name: /^Cancel session$/ }) as HTMLButtonElement;
    expect(confirm.disabled, "no reason yet — must be disabled").toBe(true);

    fireEvent.change(getByLabelText("Cancellation reason"), { target: { value: "no" } });
    expect(confirm.disabled, "2 characters is still too short").toBe(true);

    fireEvent.change(getByLabelText("Cancellation reason"), { target: { value: "venue flooded" } });
    expect(confirm.disabled).toBe(false);

    fireEvent.click(confirm);
    await waitFor(() => expect(cancelMock).toHaveBeenCalledTimes(1));
    expect(cancelMock).toHaveBeenCalledWith({
      data: { sessionId: row.id, reason: "venue flooded" },
    });
  });
});

describe("T070 — the admin denial branch (closes D3-F5 for /admin/users and /admin/roles)", () => {
  const Boundary = AdminRoute.options.errorComponent as unknown as React.ComponentType<{
    error: unknown;
    reset: () => void;
  }>;

  it("renders the denial notice for a server-side refusal", async () => {
    const { rendered } = await renderInProbe(
      <Boundary error={new Error("Admin access required")} reset={() => {}} />,
    );
    const container = rendered.container;
    expect(container.textContent).toContain("Access denied");
    expect(container.textContent).not.toContain("Admin unavailable");
  });

  it("keeps a real failure looking like a failure", async () => {
    const { rendered } = await renderInProbe(
      <Boundary error={new Error("socket hang up")} reset={() => {}} />,
    );
    const container = rendered.container;
    expect(container.textContent).toContain("Admin unavailable");
    expect(container.textContent).not.toContain("Access denied");
  });
});
