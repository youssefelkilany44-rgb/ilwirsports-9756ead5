import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start", () => {
  type Builder = { middleware: () => Builder; inputValidator: () => Builder; handler: (handler: unknown) => unknown };
  const builder: Builder = {
    middleware: () => builder,
    inputValidator: () => builder,
    handler: (handler: unknown) => handler,
  };
  return { createServerFn: () => builder };
});
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

import { generateSessionMotivations } from "@/lib/session-motivation.functions";

type Response = { labels: Record<string, string> };
const run = generateSessionMotivations as unknown as (input: {
  data: { sessions: Array<{ id: string }> };
  context: { userId: string; supabase: { from: () => unknown } };
}) => Promise<Response>;

type Query = {
  select: () => Query;
  eq: () => Query;
  limit: () => Promise<{ data: never[] }>;
  maybeSingle: () => Promise<{ data: null }>;
};
const query: Query = {
  select: () => query,
  eq: () => query,
  limit: async () => ({ data: [] }),
  maybeSingle: async () => ({ data: null }),
};
const context = { userId: "synthetic-viewer", supabase: { from: () => query } };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("session motivation handler", () => {
  it("does not fabricate occupancy or host trust when the AI provider is unavailable", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "");
    const sessions = Array.from({ length: 100 }, (_, i) => ({ id: `session-${i}` }));
    const result = await run({ data: { sessions }, context });
    expect(Object.keys(result.labels)).toHaveLength(100);
    expect(Object.values(result.labels)).not.toContain("Squad is almost complete");
    expect(Object.values(result.labels)).not.toContain("Host's attendance trust is high");
  });

  it("does not publish unverified facts returned by the AI provider", async () => {
    vi.stubEnv("LOVABLE_API_KEY", "synthetic-key");
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({
        labels: { a: "Everyone has paid", b: "Only one spot left", c: "Play with purpose" },
      }) } }] }),
    })));
    const result = await run({ data: { sessions: [{ id: "a" }, { id: "b" }, { id: "c" }] }, context });
    expect(result.labels.a).not.toBe("Everyone has paid");
    expect(result.labels.b).not.toBe("Only one spot left");
    expect(result.labels.c).toBe("Play with purpose");
  });
});
