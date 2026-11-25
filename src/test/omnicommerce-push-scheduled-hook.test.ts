import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  auth: vi.fn(),
  secret: vi.fn(),
  config: vi.fn(),
  from: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
vi.mock("@/lib/cron-auth.server", () => ({
  requireCronAuth: state.auth,
  getCronSecret: state.secret,
}));
vi.mock("@/lib/fcm.server", () => ({ fcmConfigStatus: state.config }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: state.from } }));

import { Route } from "@/routes/api.public.hooks.dispatch-scheduled-campaigns";

type Hook = (input: { request: Request }) => Promise<Response>;
const handlers = (Route.options as unknown as { server: { handlers: { POST: Hook; GET: Hook } } })
  .server.handlers;
const request = () =>
  new Request("https://ilwirsports.app/api/public/hooks/dispatch-scheduled-campaigns", {
    method: "POST",
  });
beforeEach(() => {
  state.auth.mockReset().mockResolvedValue(null);
  state.secret.mockReset().mockResolvedValue("fixture-cron-secret");
  state.config.mockReset().mockReturnValue({ serviceAccount: false });
  state.fetch.mockReset().mockResolvedValue(new Response("{}", { status: 200 }));
  state.from.mockReset().mockImplementation(() => {
    throw new Error("Campaign promotion is forbidden by the approved state contract");
  });
  vi.stubGlobal("fetch", state.fetch);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("actual scheduled campaign cron entry point", () => {
  it.each(["POST", "GET"] as const)(
    "%s always calls the canonical dispatcher without rewriting approved schedules, even without FCM",
    async (method) => {
      const response = await handlers[method]({ request: request() });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        ok: true,
        promoted: 0,
        dispatchPing: 200,
        fcmConfigured: false,
      });
      expect(state.fetch).toHaveBeenCalledExactlyOnceWith(
        "https://ilwirsports.app/api/public/push-dispatch",
        {
          method: "POST",
          headers: { authorization: "Bearer fixture-cron-secret" },
        },
      );
      expect(state.from).not.toHaveBeenCalled();
    },
  );
  it("retains cron authorization before any dispatcher call", async () => {
    state.auth.mockResolvedValue(Response.json({ error: "unauthorized" }, { status: 401 }));
    expect((await handlers.POST({ request: request() })).status).toBe(401);
    expect(state.fetch).not.toHaveBeenCalled();
    expect(state.secret).not.toHaveBeenCalled();
  });
  it("does not claim a successful tick when the dispatcher fails", async () => {
    state.fetch.mockResolvedValue(new Response("unavailable", { status: 503 }));
    const response = await handlers.POST({ request: request() });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ok: false, dispatchPing: 503 });
  });
  it("returns unavailable after an uncertain transport result without retrying", async () => {
    state.fetch.mockRejectedValue(new Error("fixture transport failure"));
    const response = await handlers.POST({ request: request() });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ok: false, dispatchPing: null });
    expect(state.fetch).toHaveBeenCalledTimes(1);
  });
  it("does not substitute credentials or claim success when the cron secret is unavailable", async () => {
    state.secret.mockResolvedValue(null);
    const response = await handlers.POST({ request: request() });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ ok: false, dispatchPing: null });
    expect(state.fetch).not.toHaveBeenCalled();
  });
});
