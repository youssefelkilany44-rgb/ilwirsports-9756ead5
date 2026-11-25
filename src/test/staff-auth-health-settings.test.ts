import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readAuthMethodSettings } from "@/lib/staff-auth-health.server";

describe("Public auth settings probe", () => {
  const unknown = { email: null, google: null, apple: null };
  beforeEach(() => {
    vi.stubEnv("SUPABASE_URL", "https://example.invalid");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "synthetic-public-key");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it("returns only strict provider flags and refuses redirect forwarding", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            external: { email: true, google: true, apple: false },
            ignored: "private@example.invalid",
          }),
        ),
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await readAuthMethodSettings()).toEqual({ email: true, google: true, apple: false });
    expect(fetchMock).toHaveBeenCalledWith(
      new URL("https://example.invalid/auth/v1/settings"),
      expect.objectContaining({
        redirect: "error",
        cache: "no-store",
        signal: expect.any(AbortSignal),
      }),
    );
  });
  it("does not treat malformed flags or network failures as enabled", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ external: { email: "true", google: 1, apple: { enabled: true } } }),
          ),
      ),
    );
    expect(await readAuthMethodSettings()).toEqual(unknown);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("unavailable");
      }),
    );
    expect(await readAuthMethodSettings()).toEqual(unknown);
  });
  it("does not make a request when HTTPS or configuration is missing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("SUPABASE_URL", "http://example.invalid");
    expect(await readAuthMethodSettings()).toEqual(unknown);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
