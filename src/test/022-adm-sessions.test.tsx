import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const h = vi.hoisted(() => ({ allowed: true, reads: vi.fn(), filters: [] as unknown[][], columns: [] as string[], detail: vi.fn(), preview: vi.fn(), cancel: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn, createServerFn: () => {
  const chain = { middleware: () => chain, inputValidator: () => chain,
    handler: (fn: any) => Object.assign((args: any) => fn({ ...args, context: { userId: "admin", supabase: {} } }), { handler: fn }) };
  return chain;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/require-admin.server", () => ({ assertAdmin: async () => { if (!h.allowed) throw new Error("Admin access required"); } }));
vi.mock("@/lib/admin-guard", () => ({ requireAdminSession: vi.fn() }));
vi.mock("@/lib/staff-surfaces.functions", () => ({ getStaffSessionDetail: h.detail, previewCancelStaffSession: h.preview, cancelStaffSession: h.cancel }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: (table: string) => {
  h.reads(table);
  let selected = "";
  const q: any = { select: (columns: string) => { selected = columns; h.columns.push(columns); return q; }, order: () => q, range: () => q,
    eq: (...args: unknown[]) => { h.filters.push(args); return q; },
    ilike: (...args: unknown[]) => { h.filters.push(args); return q; },
    gte: (...args: unknown[]) => { h.filters.push(args); return q; },
    lte: (...args: unknown[]) => { h.filters.push(args); return q; },
    maybeSingle: async () => selected.includes("starts_at")
      ? { data: null, error: { message: "column starts_at does not exist" } }
      : { data: { id: "s1", title: "QA session", status: "scheduled", start_at: "2026-11-01T12:00:00Z" }, error: null },
    then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [{ id: "s1", title: "QA session", status: "scheduled", city: "Kuala Lumpur", start_at: "2026-11-01T12:00:00Z", capacity: 10, fee_cents: 0, currency: "MYR" }], error: null, count: 1 }).then(resolve),
  }; return q;
} } }));
import { AdminSessionsPage, listAdminSessions } from "@/routes/admin.sessions";
afterEach(cleanup);
beforeEach(() => {
  h.allowed = true; h.reads.mockClear(); h.filters = []; h.columns = [];
  h.detail.mockResolvedValue({ session: { id: "s1", title: "QA session", status: "scheduled" }, roster: [], joinerCount: 0 });
  h.preview.mockReset().mockResolvedValue({ sessionId: "s1", title: "QA session", affectedCount: 0, notificationCount: 0, status: "scheduled" });
  h.cancel.mockReset().mockResolvedValue({ ok: true });
});
describe("T070 admin session list and guarded actions", () => {
  it("the reused cancellation preview reads the real start_at column", async () => {
    const actual = await vi.importActual<typeof import("@/lib/staff-surfaces.functions")>("@/lib/staff-surfaces.functions");
    const result = await (actual.previewCancelStaffSession as any).handler({
      context: { userId: "admin", supabase: { rpc: vi.fn(async () => ({ data: true, error: null })) } },
      data: { sessionId: "s1" },
    });
    expect(result.sessionId).toBe("s1");
    expect(h.columns).toContain("id, title, status, start_at");
  });
  it("refuses a player before any privileged session read", async () => {
    h.allowed = false;
    await expect((listAdminSessions as any)({ data: { limit: 25, offset: 0 } })).rejects.toThrow("Admin access required");
    expect(h.reads).not.toHaveBeenCalled();
  });
  it("sends search, lifecycle, city and date filters to the authorized read", async () => {
    await (listAdminSessions as any)({ data: { search: "QA", status: "scheduled", city: "Kuala Lumpur", from: "2026-10-01T00:00:00Z", to: "2026-12-01T00:00:00Z", limit: 25, offset: 0 } });
    expect(h.filters).toEqual(expect.arrayContaining([["title", "%QA%"], ["status", "scheduled"], ["city", "%Kuala Lumpur%"], ["start_at", "2026-10-01T00:00:00Z"], ["start_at", "2026-12-01T00:00:00Z"]]));
  });
  it("requires a preview and reason before cancelling through the existing server action", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><AdminSessionsPage /></QueryClientProvider>);
    fireEvent.click(await screen.findByRole("button", { name: "Manage QA session" }));
    await screen.findByLabelText("Cancellation reason");
    expect(h.cancel).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Cancellation reason"), { target: { value: "Venue unavailable" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview cancellation" }));
    await screen.findByRole("button", { name: "Confirm cancellation" });
    expect(h.cancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
    await waitFor(() => expect(h.cancel).toHaveBeenCalledWith({ data: { sessionId: "s1", reason: "Venue unavailable" } }));
  });
});
