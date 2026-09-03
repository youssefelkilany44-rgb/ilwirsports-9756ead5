import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getRequestMock = vi.fn();
const createClientMock = vi.fn();
const fetchMock = vi.fn();

vi.mock("@tanstack/react-start", () => {
  const chain: any = {
    middleware: () => chain,
    inputValidator: () => chain,
    handler: (fn: any) => fn,
  };
  return { createServerFn: () => chain };
});
vi.mock("@tanstack/react-start/server", () => ({ getRequest: getRequestMock }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  process.env.SUPABASE_URL = "https://example.test";
  process.env.SUPABASE_PUBLISHABLE_KEY = "publishable";
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_PUBLISHABLE_KEY;
  delete process.env.PERSONAL_MOTIVATION_ALERT_WEBHOOK_URL;
  vi.unstubAllGlobals();
});

function authedRequest(token = "expired.jwt.token") {
  return new Request("https://ilwir.test/_serverFn/personal-motivation", {
    method: "POST",
    headers: {
      "x-request-id": "req-test",
      "user-agent": "vitest",
      authorization: `Bearer ${token}`,
    },
  });
}

describe("personal-motivation expired/invalid session", () => {
  it("returns the safe AUTH_CLAIMS_INVALID fallback without throwing", async () => {
    getRequestMock.mockReturnValue(authedRequest());
    createClientMock.mockReturnValue({
      auth: {
        getClaims: vi.fn().mockResolvedValue({
          data: null,
          error: { message: "JWT expired" },
        }),
      },
      from: vi.fn(),
    });

    const mod = await import("@/lib/personal-motivation.functions");
    mod.__resetPersonalMotivationRuntimeStateForTests();
    const result = await (mod.getPersonalMotivation as any)({ data: { surface: "home" } });

    expect(result.fallback).toBe(true);
    expect(result.error.code).toBe("AUTH_CLAIMS_INVALID");
    expect(result.message).toContain("Stay ready");
  });
});

describe("personal-motivation webhook alert", () => {
  it("posts an alert to PERSONAL_MOTIVATION_ALERT_WEBHOOK_URL once the threshold is crossed", async () => {
    process.env.PERSONAL_MOTIVATION_ALERT_WEBHOOK_URL = "https://hooks.example.test/alert";
    fetchMock.mockResolvedValue(new Response("ok", { status: 200 }));
    // Force SERVICE_FAILED by making createClient throw inside the handler try-block.
    createClientMock.mockImplementation(() => {
      throw new Error("forced failure");
    });
    getRequestMock.mockReturnValue(authedRequest("forced.error.token"));

    const mod = await import("@/lib/personal-motivation.functions");
    mod.__resetPersonalMotivationRuntimeStateForTests();

    for (let i = 0; i < 3; i++) {
      const r = await (mod.getPersonalMotivation as any)({ data: { surface: "home" } });
      expect(r.fallback).toBe(true);
      expect(r.error.code).toBe("SERVICE_FAILED");
    }

    const alertCalls = fetchMock.mock.calls.filter(
      ([url]) => typeof url === "string" && url === "https://hooks.example.test/alert",
    );
    expect(alertCalls.length).toBeGreaterThanOrEqual(1);
    const body = JSON.parse((alertCalls[0][1] as RequestInit).body as string);
    expect(body.type).toBe("personal_motivation.runtime_spike");
    expect(body.reason).toBe("service_failed");
    expect(body.count).toBeGreaterThanOrEqual(3);
  }, 15000);

  it("does not post when the webhook env var is unset", async () => {
    fetchMock.mockResolvedValue(new Response("ok", { status: 200 }));
    createClientMock.mockImplementation(() => {
      throw new Error("forced failure");
    });
    getRequestMock.mockReturnValue(authedRequest("forced.error.token"));

    const mod = await import("@/lib/personal-motivation.functions");
    mod.__resetPersonalMotivationRuntimeStateForTests();
    for (let i = 0; i < 3; i++) {
      await (mod.getPersonalMotivation as any)({ data: { surface: "home" } });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  }, 15000);
});

