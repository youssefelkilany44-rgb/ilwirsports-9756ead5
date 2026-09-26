import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  actor: "actor-a" as string | null,
  read: vi.fn(), catalog: vi.fn(), save: vi.fn(), reset: vi.fn(), success: vi.fn(), error: vi.fn(),
  listeners: new Set<() => void>(),
}));
vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => state.actor }));
vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => state.actor }));
vi.mock("@/lib/auth-boot", () => ({ authBoot: { subscribe: (fn: () => void) => {
  state.listeners.add(fn); return () => state.listeners.delete(fn);
} } }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/i18n", () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock("sonner", () => ({ toast: { success: state.success, error: state.error } }));
vi.mock("@/lib/sport-prefs.functions", () => ({
  getMySportPrefs: () => state.read(),
  getSportsCatalog: () => state.catalog(),
  upsertMySportPrefs: (input: unknown) => state.save(input),
  resetMySportPrefs: (input: unknown) => state.reset(input),
  TIME_BANDS: ["morning", "afternoon", "evening", "late_night"],
  SKILL_LEVELS: ["any", "beginner", "intermediate", "advanced"],
}));
import { DiscoveryPrefsSheet } from "@/components/home/DiscoveryPrefsSheet";
import { sportPrefsKey } from "@/lib/sport-prefs-scope";

const prefs = { favorite_sport_ids: ["football"], skill_level: "any", preferred_distance_km: 15, preferred_time_bands: ["evening"], barakah_mode: false };
const response = (actorId = state.actor) => ({ actorId, prefs, sports: [] });
let qc: QueryClient;
const closed = vi.fn();
const view = () => <QueryClientProvider client={qc}><DiscoveryPrefsSheet open onOpenChange={closed} /></QueryClientProvider>;
const switchActor = (actor: string) => { state.actor = actor; state.listeners.forEach(fn => fn()); };
const saveButton = () => screen.getByRole("button", { name: "home.prefs.save" });
const reset = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "home.prefs.resetDefaults" }));
  fireEvent.click(screen.getByRole("button", { name: "home.prefs.confirmResetButton" }));
  await waitFor(() => expect(state.success).toHaveBeenCalledWith("home.prefs.cleared", expect.anything()));
};
beforeEach(() => {
  vi.clearAllMocks(); state.actor = "actor-a"; state.listeners.clear();
  state.read.mockReset().mockImplementation(async () => response());
  state.catalog.mockReset().mockResolvedValue({ sports: [{ id: "football", name: "Football", slug: "football" }] });
  state.save.mockReset().mockResolvedValue({ ok: true });
  state.reset.mockReset().mockImplementation(async () => {
    state.read.mockImplementation(async () => ({ ...response(), prefs: null }));
    return { ok: true };
  });
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); qc.clear(); });

describe("preference sheet actor-safe interactions", () => {
  it("shows catalogue failure separately from preferences and retries without false empty success", async () => {
    state.catalog.mockRejectedValueOnce(new Error("catalogue offline"));
    render(view());
    const retry = await screen.findByRole("button", { name: "home.retry" });
    expect(screen.queryByText("home.prefs.noSports")).toBeNull();
    fireEvent.click(retry);
    await screen.findByRole("button", { name: "Football" });
    expect(state.catalog).toHaveBeenCalledTimes(2);
  });
  it("blocks editing after a cold read failure and retries to the saved values", async () => {
    state.read.mockRejectedValueOnce(new Error("offline"));
    render(view());
    const retry = await screen.findByRole("button", { name: "home.retry" });
    expect(screen.queryByRole("button", { name: "home.prefs.save" })).toBeNull();
    expect(state.save).not.toHaveBeenCalled();
    fireEvent.click(retry);
    await waitFor(() => expect(saveButton()).not.toBeDisabled());
    expect(state.read).toHaveBeenCalledTimes(2);
  });

  it("submits the captured account intent, never a global preference mutation", async () => {
    render(view());
    await waitFor(() => expect(saveButton()).not.toBeDisabled());
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.save).toHaveBeenCalledWith({ data: expect.objectContaining({ expected_user_id: "actor-a", favorite_sport_ids: ["football"] }) }));
    await waitFor(() => expect(closed).toHaveBeenCalledWith(false));
    expect(qc.getQueryData(["my-sport-prefs"])).toBeUndefined();
  });

  it("rolls back failed A save without overwriting B or closing B's sheet", async () => {
    let rejectSave!: (reason: Error) => void;
    state.save.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectSave = reject; }));
    const { rerender } = render(view());
    await waitFor(() => expect(saveButton()).not.toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "home.prefs.skill.advanced" }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(state.save).toHaveBeenCalledTimes(1));
    expect(qc.getQueryData(sportPrefsKey("actor-a"))).toMatchObject({ prefs: { skill_level: "advanced" } });
    act(() => switchActor("actor-b")); rerender(view());
    await waitFor(() => expect(qc.getQueryData(sportPrefsKey("actor-b"))).toMatchObject({ actorId: "actor-b" }));
    await act(async () => rejectSave(new Error("write failed")));
    await waitFor(() => expect(qc.getQueryData(sportPrefsKey("actor-a"))).toMatchObject({ prefs: { skill_level: "any" } }));
    expect(qc.getQueryData(sportPrefsKey("actor-b"))).toMatchObject({ actorId: "actor-b", prefs: { skill_level: "any" } });
    expect(closed).not.toHaveBeenCalled();
    expect(state.success).not.toHaveBeenCalled();
  });

  it("does not restore A's reset snapshot through an old toast after switching to B", async () => {
    const { rerender } = render(view());
    await reset();
    const options = state.success.mock.calls.find(call => call[0] === "home.prefs.cleared")![1];
    expect(state.reset).toHaveBeenCalledWith({ data: { expected_user_id: "actor-a" } });
    act(() => switchActor("actor-b")); rerender(view());
    await waitFor(() => expect(qc.getQueryData(sportPrefsKey("actor-b"))).toMatchObject({ actorId: "actor-b", prefs: null }));
    await act(async () => options.action.onClick());
    expect(state.save).not.toHaveBeenCalled();
    expect(screen.queryByText("home.prefs.restoreNotice")).toBeNull();
    expect(qc.getQueryData(sportPrefsKey("actor-b"))).toMatchObject({ actorId: "actor-b", prefs: null });
  });

  it("restores the same account after reset", async () => {
    render(view());
    await reset();
    const options = state.success.mock.calls.find(call => call[0] === "home.prefs.cleared")![1];
    state.save.mockImplementationOnce(async () => {
      state.read.mockImplementation(async () => response());
      return { ok: true };
    });
    await act(async () => options.action.onClick());
    await waitFor(() => expect(state.success).toHaveBeenCalledWith("home.prefs.restored"));
    expect(state.save).toHaveBeenCalledWith({ data: { ...prefs, expected_user_id: "actor-a" } });
    expect(qc.getQueryData(sportPrefsKey("actor-a"))).toMatchObject(response("actor-a"));
  });

  it("rolls back a failed undo instead of retaining unsaved preferences", async () => {
    render(view());
    await reset();
    const options = state.success.mock.calls.find(call => call[0] === "home.prefs.cleared")![1];
    state.save.mockRejectedValueOnce(new Error("undo failed"));
    await act(async () => options.action.onClick());
    await waitFor(() => expect(state.error).toHaveBeenCalledWith("undo failed"));
    expect(state.save).toHaveBeenCalledWith({ data: { ...prefs, expected_user_id: "actor-a" } });
    expect(qc.getQueryData(sportPrefsKey("actor-a"))).toMatchObject({ actorId: "actor-a", prefs: null });
  });
});
