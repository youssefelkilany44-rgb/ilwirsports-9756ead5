import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AdminSignupsPage } from "@/routes/admin.signups";
import { AdminPromoCodesPage } from "@/routes/admin.promo-codes";
const h = vi.hoisted(() => ({ listUsers: vi.fn(), codes: vi.fn(), save: vi.fn(), remove: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/admin-users.functions", () => ({ listAdminUsers: h.listUsers }));
vi.mock("@/lib/store-offers.functions", () => ({ listDiscountCodes: h.codes, upsertDiscountCode: h.save, deleteDiscountCode: h.remove }));
vi.mock("@/lib/admin-guard", () => ({ requireAdminSession: vi.fn() }));
afterEach(cleanup);
beforeEach(() => {
  h.listUsers.mockReset().mockResolvedValue({ rows: [{ id: "p1", display_name: "Player One", username: "playerone", city: "Kuala Lumpur", created_at: "2026-10-20T10:00:00Z" }], total: 1, limit: 25, offset: 0 });
  h.codes.mockReset().mockResolvedValue({ codes: [] });
});
function mount(component: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{component}</QueryClientProvider>);
}
describe("T071 admin routes reuse the existing authorized functions", () => {
  it("shows actual signups and sends changed filters back to the server", async () => {
    mount(<AdminSignupsPage />);
    await screen.findByText("Player One");
    expect(screen.queryByText("p1")).toBeNull();
    fireEvent.change(screen.getByLabelText("Search signups"), { target: { value: "playerone" } });
    await waitFor(() => expect(h.listUsers).toHaveBeenLastCalledWith({ data: expect.objectContaining({ search: "playerone", offset: 0, limit: 25 }) }));
    fireEvent.change(screen.getByLabelText("Signed up since"), { target: { value: "2026-10-01" } });
    await waitFor(() => expect(h.listUsers).toHaveBeenLastCalledWith({ data: expect.objectContaining({ signupSince: "2026-10-01T00:00:00.000Z" }) }));
  });
  it("distinguishes a failed read from an empty signup list and offers retry", async () => {
    h.listUsers.mockRejectedValue(new Error("private database detail"));
    mount(<AdminSignupsPage />);
    await screen.findByRole("alert");
    expect(screen.queryByText(/private database/)).toBeNull();
    expect(screen.queryByText("No signups match these filters.")).toBeNull();
    h.listUsers.mockResolvedValue({ rows: [], total: 0, limit: 25, offset: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Retry signups" }));
    await screen.findByText("No signups match these filters.");
  });
  it("renders the existing promo-code editor and calls its list authority", async () => {
    mount(<AdminPromoCodesPage />);
    expect(screen.getByRole("heading", { name: "Promo codes", level: 1 })).toBeTruthy();
    await waitFor(() => expect(h.codes).toHaveBeenCalled());
    expect(await screen.findByRole("button", { name: "Create code" })).toBeTruthy();
    expect(h.save).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
  });
  it("keeps the promo editor hidden after a failed read and recovers on retry", async () => {
    h.codes.mockRejectedValue(new Error("private relation detail"));
    mount(<AdminPromoCodesPage />);
    await screen.findByRole("alert");
    expect(screen.queryByText(/private relation/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Create code" })).toBeNull();
    h.codes.mockResolvedValue({ codes: [] });
    fireEvent.click(screen.getByRole("button", { name: "Retry promo codes" }));
    expect(await screen.findByRole("button", { name: "Create code" })).toBeTruthy();
  });
});
