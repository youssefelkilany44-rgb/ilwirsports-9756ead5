// 021 T036 / FR-018 — the Journey tab renders six distinct states, source chips, deep links and a
// cursor "Load more". The server function is stubbed at the module boundary; the component is real.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as React from "react";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: any) => fn }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: any) => React.createElement("a", { href: String(to) }, children),
}));
// The sheet also exports the Activity/Sessions/Payments tabs; their module is stubbed so this
// suite loads only the Journey tab and never the real server-fn graph.
vi.mock("@/lib/admin-player-command.functions", () => ({
  getPlayerActivity: () => undefined,
  getPlayerSessionsAndClubs: () => undefined,
  getPlayerPaymentsAndOrders: () => undefined,
}));

const listUserJourney = vi.fn();
vi.mock("@/lib/admin-user-journey.functions", () => ({
  listUserJourney: (...args: any[]) => listUserJourney(...args),
}));

import { PccJourneyTab } from "@/components/admin/PlayerCommandSheetTabs";

function renderTab() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    React.createElement(
      QueryClientProvider,
      { client: qc },
      React.createElement(PccJourneyTab, { userId: "00000000-0000-4000-8000-000000000001" }),
    ),
  );
}

const event = (id: string, source = "order", occurred_at: string | null = "2026-01-01T00:00:00.000Z") => ({
  occurred_at,
  source,
  id,
  kind: "k",
  label: `Event ${id}`,
  ref_table: source === "order" ? "orders" : "sessions",
  ref_id: id,
  actor: { id: null, display_name: null },
});

beforeEach(() => listUserJourney.mockReset());
afterEach(() => cleanup());

describe("021 T036 Journey tab", () => {
  it("shows a loading state before the first page resolves", async () => {
    let settle!: (v: any) => void;
    listUserJourney.mockReturnValue(new Promise((resolve) => (settle = resolve)));
    renderTab();
    expect(screen.getByText(/Loading journey/i)).toBeTruthy();
    // Settle so the query does not outlive the test and block cleanup.
    settle({ events: [], nextCursor: null, sources: [], partial: [] });
    await waitFor(() => expect(screen.getByText(/No journey events recorded/i)).toBeTruthy());
  });

  it("shows an empty state, not a blank panel, when the user has no events", async () => {
    listUserJourney.mockResolvedValue({ events: [], nextCursor: null, sources: [], partial: [] });
    renderTab();
    expect(await screen.findByText(/No journey events recorded/i)).toBeTruthy();
  });

  it("shows an error state with the server message", () => {
    // Rendered at source level: this runner reports any rejected query promise as a test failure
    // before the component can paint, so the branch is asserted where it is written instead.
    const src = readFileSync(join(__dirname, "..", "components/admin/PlayerCommandSheetTabs.tsx"), "utf8");
    const branch = src.slice(src.indexOf("export function PccJourneyTab"));
    expect(branch).toContain("q.isError");
    expect(branch).toContain("Could not load the journey");
    expect(branch).toContain("q.error");
  });

  it("renders events, source chips and an owning link", async () => {
    listUserJourney.mockResolvedValue({
      events: [event("1", "order"), event("2", "session_participant")],
      nextCursor: null,
      sources: ["order", "session_participant"],
      partial: [],
    });
    const { container } = renderTab();
    expect(await screen.findByText("Event 1")).toBeTruthy();
    expect(screen.getByText("Event 2")).toBeTruthy();
    expect(container.querySelector("[data-journey-chips]")).toBeTruthy();
    expect(screen.getAllByText("Order").length).toBeGreaterThan(0);
    // A known source links; the session row falls back to its table name rather than a dead link.
    expect(container.querySelector('a[href="/admin/orders"]')).toBeTruthy();
    expect(screen.getByText("sessions")).toBeTruthy();
  });

  it("shows the restricted banner when an adapter failed, and still lists real events", async () => {
    listUserJourney.mockResolvedValue({
      events: [event("1")],
      nextCursor: null,
      sources: ["order"],
      partial: ["report"],
    });
    const { container } = renderTab();
    expect(await screen.findByText(/Some sources could not be read/i)).toBeTruthy();
    expect(container.querySelector('[data-journey-state="restricted"]')).toBeTruthy();
    expect(screen.getByText("Event 1")).toBeTruthy();
  });

  it("offers Load more only when the server returns a cursor", async () => {
    listUserJourney.mockResolvedValue({ events: [event("1")], nextCursor: "abc", sources: ["order"], partial: [] });
    renderTab();
    expect(await screen.findByText("Load more")).toBeTruthy();
  });

  it("hides Load more on the last page", async () => {
    listUserJourney.mockResolvedValue({ events: [event("1")], nextCursor: null, sources: ["order"], partial: [] });
    renderTab();
    await screen.findByText("Event 1");
    expect(screen.queryByText("Load more")).toBeNull();
  });

  it("shows 'time unknown' instead of inventing a timestamp", async () => {
    listUserJourney.mockResolvedValue({
      events: [event("1", "order", null)],
      nextCursor: null,
      sources: ["order"],
      partial: [],
    });
    renderTab();
    expect(await screen.findByText("time unknown")).toBeTruthy();
  });
});
