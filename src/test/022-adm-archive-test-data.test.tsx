import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
const h = vi.hoisted(() => ({ archive: vi.fn(), list: vi.fn(), seed: vi.fn(), toast: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options, Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/admin-leagues.functions", () => ({ adminListLeagues: h.list, seedSeasonOneLeagues: h.seed, archiveCompetitionTestData: h.archive }));
vi.mock("@/lib/flex-leagues.functions", () => ({ createFlexLeague: vi.fn() }));
vi.mock("@/components/admin/AdminSurfaceGuide", () => ({ AdminSurfaceGuide: () => null }));
vi.mock("sonner", () => ({ toast: { success: h.toast, error: h.toast } }));
import { Route } from "@/routes/admin.leagues.index";
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
beforeEach(() => {
  h.list.mockReset().mockResolvedValue({ leagues: [] });
  h.archive.mockReset().mockResolvedValue({ preview: { league_teams: [], tournament_teams: [], tournament_registrations: [] }, archived: null });
});
function mount() {
  const Page = (Route as unknown as { component: React.ComponentType }).component;
  return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Page /></QueryClientProvider>);
}
describe("T073 existing archive UI remains dry-run first", () => {
  it("does not call the archive function on mount and disables confirmation until preview", async () => {
    mount();
    const confirm = screen.getByRole("button", { name: "Archive test entries", hidden: true }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    expect(h.archive).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Preview matches", hidden: true }));
    await waitFor(() => expect(h.archive).toHaveBeenCalledWith({ data: { confirm: false } }));
    await waitFor(() => expect(confirm.disabled).toBe(false));
  });
  it("requires explicit owner confirmation even after preview", async () => {
    const owner = vi.spyOn(window, "confirm").mockReturnValue(false);
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Preview matches", hidden: true }));
    const confirm = screen.getByRole("button", { name: "Archive test entries", hidden: true }) as HTMLButtonElement;
    await waitFor(() => expect(confirm.disabled).toBe(false));
    fireEvent.click(confirm);
    expect(owner).toHaveBeenCalledOnce();
    expect(h.archive).toHaveBeenCalledTimes(1);
    owner.mockReturnValue(true);
    fireEvent.click(confirm);
    await waitFor(() => expect(h.archive).toHaveBeenCalledWith({ data: { confirm: true } }));
  });
});
