import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { ToolContext } from "@lovable.dev/mcp-js";
import createSession from "@/lib/mcp/tools/host-create-session";

// 022 Phase C M3: host_create_session runs the real _confirm-token helper (no mock here).
const h = vi.hoisted(() => ({
  actorId: "00000000-0000-4000-8000-000000000050",
  usedNonces: new Set<string>(),
  ledgerActors: [] as string[],
  serviceRoleUsed: false,
  createSessionCore: vi.fn(),
}));

vi.mock("@/lib/sessions.functions", () => ({ createSessionCore: h.createSessionCore }));

vi.mock("@/lib/mcp/tools/_admin", () => {
  const query = (table: string) => {
    const result = () => {
      if (table === "sports") return { data: [{ id: "sport-futsal", slug: "futsal", name: "Futsal" }], error: null };
      if (table === "session_participants") return { data: [], error: null };
      return { data: null, error: null };
    };
    const chain: Record<string, unknown> = {
      select: () => chain,
      order: () => chain,
      eq: () => chain,
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(result()).then(resolve, reject),
    };
    return chain;
  };
  // Phase C T025: the host's nonce is spent through the host's OWN client (RLS: actor_id =
  // auth.uid(), migration 20261022099200). The service role must never be touched.
  return {
    errorResult: (message: string, code: string) => ({ isError: true, structuredContent: { error: { code, message } } }),
    jsonResult: (value: unknown) => ({ structuredContent: value }),
    supabaseForUser: () => ({
      from: (table: string) => {
        if (table !== "mcp_confirm_token_uses") return query(table);
        return {
          insert: async (row: { nonce: string; actor_id: string }) => {
            h.ledgerActors.push(row.actor_id);
            if (h.usedNonces.has(row.nonce)) return { data: null, error: { code: "23505", message: "duplicate key" } };
            h.usedNonces.add(row.nonce);
            return { data: null, error: null };
          },
        };
      },
    }),
    supabaseServiceRole: () => {
      h.serviceRoleUsed = true;
      throw new Error("host_create_session must not use the service role");
    },
  };
});

function ctx(authenticated = true): ToolContext {
  return {
    isAuthenticated: () => authenticated,
    getUserId: () => h.actorId,
    getToken: () => "host-token",
  } as unknown as ToolContext;
}

function freeAnswers() {
  const start = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const end = new Date(Date.parse(start) + 60 * 60_000).toISOString();
  return {
    title: "Friday Futsal",
    sport: "Futsal",
    start_at: start,
    end_at: end,
    venue_name: "ILWIR QA Court",
    venue_address: "Kuala Lumpur",
    venue_confirmed: true,
    venue_type: "indoor" as const,
    lat: 3.139,
    lng: 101.6869,
    capacity: 12,
    host_plays: false,
    fee_mode: "free" as const,
    play_format: "5v5",
    game_template: "casual" as const,
    gender: "mixed" as const,
    min_skill: "any" as const,
    visibility: "public" as const,
  };
}

const handler = (createSession as unknown as { handler: (input: unknown, c: ToolContext) => Promise<any> }).handler;

async function previewToken(answers = freeAnswers()): Promise<string> {
  const res = await handler(answers, ctx());
  const token = res.structuredContent?.confirm_token;
  if (typeof token !== "string") throw new Error("host_create_session preview did not return a confirm_token");
  return token;
}

beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "host-test-" + "service-" + "key");
  h.actorId = "00000000-0000-4000-8000-000000000050";
  h.usedNonces = new Set();
  h.ledgerActors = [];
  h.serviceRoleUsed = false;
  h.createSessionCore.mockReset().mockResolvedValue({
    id: "00000000-0000-4000-8000-000000000060",
    slug: "friday-futsal",
    start_at: null,
    end_at: null,
  });
});

describe("022 M3 host_create_session confirm token", () => {
  it("defaults access to open and exposes that choice in the confirmation summary", async () => {
    const answers = freeAnswers();

    const preview: any = await handler(answers, ctx());
    expect(preview.structuredContent.summary.access).toBe("open");

    const created: any = await handler(
      { ...answers, confirm_token: preview.structuredContent.confirm_token },
      ctx(),
    );
    expect(created.structuredContent.status).toBe("created");
    expect(h.createSessionCore).toHaveBeenCalledWith(
      expect.anything(),
      h.actorId,
      expect.objectContaining({ access: "open" }),
    );
  });

  it("accepts private access and binds it to preview, confirmation, and final payload", async () => {
    const answers = { ...freeAnswers(), access: "private" as const };
    const preview: any = await handler(answers, ctx());
    expect(preview.structuredContent.summary.access).toBe("private");

    const created: any = await handler(
      { ...answers, confirm_token: preview.structuredContent.confirm_token },
      ctx(),
    );
    expect(created.structuredContent.status).toBe("created");
    expect(h.createSessionCore).toHaveBeenCalledWith(
      expect.anything(),
      h.actorId,
      expect.objectContaining({ access: "private" }),
    );
  });

  it("rejects an invalid access value at the tool boundary", async () => {
    const shape = (createSession as unknown as { inputSchema: Record<string, z.ZodTypeAny> }).inputSchema;
    expect(shape.access).toBeDefined();
    expect(z.object(shape).safeParse({ ...freeAnswers(), access: "secret" }).success).toBe(false);

    const result: any = await handler({ ...freeAnswers(), access: "secret" }, ctx());
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("invalid_access");
    expect(h.createSessionCore).not.toHaveBeenCalled();
  });

  it("does not let changed access reuse a confirmation token", async () => {
    const answers = freeAnswers();
    const token = await previewToken(answers);

    const changed: any = await handler(
      { ...answers, access: "private", confirm_token: token },
      ctx(),
    );
    expect(changed.isError).toBe(true);
    expect(changed.structuredContent.error.code).toBe("confirm_token_stale");
    expect(h.createSessionCore).not.toHaveBeenCalled();
  });

  it("requires authentication before preview or create", async () => {
    const result: any = await handler(freeAnswers(), ctx(false));
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error.code).toBe("unauthenticated");
    expect(h.createSessionCore).not.toHaveBeenCalled();
  });

  it("creates once on confirm and refuses a replay with confirm_token_used", async () => {
    const answers = freeAnswers();
    const token = await previewToken(answers);
    expect(token.split(".")).toHaveLength(6);

    const first: any = await handler({ ...answers, confirm_token: token }, ctx());
    expect(first.isError).toBeFalsy();
    expect(first.structuredContent.status).toBe("created");
    expect(h.createSessionCore).toHaveBeenCalledTimes(1);

    const replay: any = await handler({ ...answers, confirm_token: token }, ctx());
    expect(replay.isError).toBe(true);
    expect(replay.structuredContent.error.code).toBe("confirm_token_used");
    expect(h.createSessionCore).toHaveBeenCalledTimes(1);
    // The nonce is recorded as the host's own, through the host's client.
    expect(h.ledgerActors).toEqual([h.actorId, h.actorId]);
    expect(h.serviceRoleUsed).toBe(false);
  });

  it("refuses a token minted for another host before any session is created", async () => {
    const answers = freeAnswers();
    const token = await previewToken(answers);
    h.actorId = "00000000-0000-4000-8000-000000000051";

    const res: any = await handler({ ...answers, confirm_token: token }, ctx());

    expect(res.isError).toBe(true);
    expect(res.structuredContent.error.code).toBe("confirm_token_invalid");
    expect(h.createSessionCore).not.toHaveBeenCalled();
  });
});
