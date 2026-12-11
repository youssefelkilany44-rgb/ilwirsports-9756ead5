import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { shouldReturnSessionNotFound } from "@/lib/session-access-gate";

describe("session loader and unredeemed link invitations", () => {
  it("allows the page to redeem an invite after an RLS-hidden probe", () => {
    expect(shouldReturnSessionNotFound(false, true)).toBe(false);
  });

  it("still returns not found for a definitive miss without an invite", () => {
    expect(shouldReturnSessionNotFound(false, false)).toBe(true);
  });

  it("does not treat a successful or inconclusive probe as a missing session", () => {
    expect(shouldReturnSessionNotFound(true, false)).toBe(false);
    expect(shouldReturnSessionNotFound(null, false)).toBe(false);
  });
});

// Execute the owning handler without importing the session page's UI graph.
const routeSource = readFileSync("src/routes/sessions.$sessionId.tsx", "utf8");
const probeSource = routeSource.split("const sessionIdExists =")[1]?.split("function SessionSectionBoundary")[0];
const handlerBody = probeSource?.split(".handler(async ({ data }): Promise<boolean | null> => {")[1]?.replace(/\s*\}\);\s*$/, "");
if (!handlerBody) throw new Error("session access probe handler not found");
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor as new (
  ...args: string[]
) => (data: { id: string }, loadModule: (name: string) => Promise<unknown>) => Promise<boolean | null>;
const runProbe = new AsyncFunction("data", "loadModule", handlerBody.replace(/\bimport\(/g, "loadModule("));
const sessionId = "00000000-0000-4000-8000-000000000001";

function fixture(options: {
  visibility?: string;
  auth?: string;
  viewerId?: string;
  participant?: boolean;
  missing?: boolean;
  sessionError?: boolean;
  authError?: boolean;
  participantError?: boolean;
  throws?: boolean;
} = {}) {
  const sessionQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockImplementation(async () => {
      if (options.throws) throw new Error("probe unavailable");
      return {
        data: options.missing ? null : { id: sessionId, visibility: options.visibility ?? "private", host_id: "host" },
        error: options.sessionError ? new Error("read failed") : null,
      };
    }),
  };
  const participantQuery = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({
      data: options.participant ? { session_id: sessionId } : null,
      error: options.participantError ? new Error("participant read failed") : null,
    }),
  };
  const getUser = vi.fn().mockResolvedValue({
    data: { user: options.viewerId ? { id: options.viewerId } : null },
    error: options.authError ? new Error("auth failed") : null,
  });
  const admin = {
    from: vi.fn((table: string) => table === "sessions" ? sessionQuery : participantQuery),
    auth: { getUser },
  };
  const loadModule = async (name: string) => {
    if (name === "@tanstack/react-start/server") {
      return { getRequest: () => ({ headers: new Headers(options.auth ? { Authorization: options.auth } : {}) }) };
    }
    if (name === "@/integrations/supabase/client.server") return { supabaseAdmin: admin };
    throw new Error(`unexpected module: ${name}`);
  };
  return { run: () => runProbe({ id: sessionId }, loadModule), admin, sessionQuery, participantQuery, getUser };
}

describe("private session viewer access probe", () => {
  it("denies a signed-out viewer and produces the loader's not-found verdict", async () => {
    const probe = fixture();
    const verdict = await probe.run();
    expect(verdict).toBe(false);
    expect(shouldReturnSessionNotFound(verdict, false)).toBe(true);
    expect(probe.getUser).not.toHaveBeenCalled();
  });

  it("allows the verified host", async () => {
    const probe = fixture({ auth: "Bearer test-token", viewerId: "host" });
    expect(await probe.run()).toBe(true);
    expect(probe.getUser).toHaveBeenCalledWith("test-token");
    expect(probe.admin.from).toHaveBeenCalledTimes(1);
  });

  it("allows a participant using the exact session and verified viewer ids", async () => {
    const probe = fixture({ auth: "Bearer test-token", viewerId: "player", participant: true });
    expect(await probe.run()).toBe(true);
    expect(probe.participantQuery.eq.mock.calls).toEqual([["session_id", sessionId], ["user_id", "player"]]);
  });

  it("denies a verified outsider", async () => {
    expect(await fixture({ auth: "Bearer test-token", viewerId: "outsider" }).run()).toBe(false);
  });

  it("preserves the pending invite exemption for a denied viewer", async () => {
    const verdict = await fixture().run();
    expect(verdict).toBe(false);
    expect(shouldReturnSessionNotFound(verdict, true)).toBe(false);
  });

  it.each(["public", "unlisted", "club"])("preserves non-private %s access", async (visibility) => {
    expect(await fixture({ visibility }).run()).toBe(true);
  });

  it("denies a bearer with no resolved user", async () => {
    expect(await fixture({ auth: "Bearer test-token" }).run()).toBe(false);
  });

  it.each(["sessionError", "authError", "participantError", "throws"] as const)(
    "keeps %s inconclusive, never 404",
    async (failure) => {
      const verdict = await fixture({ auth: "Bearer test-token", viewerId: "player", [failure]: true }).run();
      expect(verdict).toBeNull();
      expect(shouldReturnSessionNotFound(verdict, false)).toBe(false);
    },
  );

  it("keeps the previous missing-row behavior", async () => {
    expect(await fixture({ missing: true }).run()).toBeNull();
    expect(await fixture({ missing: true, auth: "Bearer test-token" }).run()).toBe(false);
  });
});
