import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
type Query = {
  select(columns: string): Query;
  ilike(column: string, value: string): Query;
  eq(column: string, value: string): Query;
  maybeSingle(): Promise<{ data: Row | null; error: null }>;
};
type Client = { from(table: string): Query };

const h = vi.hoisted(() => ({
  service: null as unknown as Client,
  publicClient: null as unknown as Client,
  createClient: vi.fn(),
  selections: [] as Array<{ table: string; columns: string; source: string }>,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validate = (data: unknown) => data;
    const chain = {
      middleware: () => chain,
      inputValidator: (fn: typeof validate) => {
        validate = fn;
        return chain;
      },
      handler: (fn: (args: { data: unknown }) => unknown) => (args: { data: unknown }) =>
        fn({ ...args, data: validate(args.data) }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (table: string) => h.service.from(table) },
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: h.createClient }));

import { previewSessionBySlug, resolveSessionSlug, resolveUserHandle } from "@/lib/slug.functions";

const rows: Record<string, Row[]> = {
  sessions: [
    {
      id: "public-id",
      slug: "current-game",
      title: "Game",
      visibility: "public",
      host_id: "host",
      sport_id: "sport",
      start_at: "2026-11-03",
      capacity: 10,
      fee_cents: 0,
      currency: "MYR",
      payment_qr_url: "SECRET",
      phone: "SECRET",
    },
    {
      id: "private-id",
      slug: "private-game",
      title: "Private",
      visibility: "private",
      host_id: "host",
      sport_id: "sport",
    },
  ],
  session_slug_aliases: [
    { slug: "old-game", session_id: "public-id" },
    { slug: "private-old", session_id: "private-id" },
  ],
  profiles: [{ id: "host", username: "captain", display_name: "Captain" }],
  sports: [{ id: "sport", name: "Football" }],
};

function client(source: string, aliasesReadable: boolean): Client {
  return {
    from(table) {
      const filters: Array<[string, string]> = [];
      const q: Query = {
        select(columns) {
          h.selections.push({ table, columns, source });
          return q;
        },
        ilike(column, value) {
          filters.push([column, value.toLowerCase()]);
          return q;
        },
        eq(column, value) {
          filters.push([column, value]);
          return q;
        },
        async maybeSingle() {
          if (table === "session_slug_aliases" && !aliasesReadable)
            return { data: null, error: null };
          const data = (rows[table] ?? []).find((row) =>
            filters.every(
              ([key, value]) => String(row[key] ?? "").toLowerCase() === value.toLowerCase(),
            ),
          );
          return { data: data ?? null, error: null };
        },
      };
      return q;
    },
  };
}

beforeEach(() => {
  h.selections = [];
  h.service = client("service", true);
  h.publicClient = client("public", false);
  h.createClient.mockReset().mockReturnValue(h.publicClient);
  vi.stubEnv("SUPABASE_URL", "https://example.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "synthetic-test-key");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "synthetic-public-key");
});
afterEach(() => vi.unstubAllEnvs());

describe("public slug server entrypoints", () => {
  it("resolves current and historical public links without exposing private aliases or fields", async () => {
    expect(await resolveSessionSlug({ data: { slug: "CURRENT-GAME" } })).toMatchObject({
      id: "public-id",
      viaAlias: false,
    });
    expect(await resolveSessionSlug({ data: { slug: "old-game" } })).toMatchObject({
      id: "public-id",
      slug: "current-game",
      viaAlias: true,
    });
    const preview = await previewSessionBySlug({ data: { slug: "old-game" } });
    expect(preview).toMatchObject({
      found: true,
      id: "public-id",
      viaAlias: true,
      hostName: "Captain",
      sportName: "Football",
    });
    expect(preview).not.toHaveProperty("payment_qr_url");
    expect(preview).not.toHaveProperty("phone");
    expect(await resolveSessionSlug({ data: { slug: "private-game" } })).toMatchObject({
      id: null,
    });
    expect(await previewSessionBySlug({ data: { slug: "private-old" } })).toEqual({ found: false });
    const sessionSelections = h.selections.filter((entry) => entry.table === "sessions");
    expect(sessionSelections.length).toBeGreaterThan(0);
    expect(
      sessionSelections.every(
        ({ columns }) => !/payment_qr_url|qr_token|phone|session_participants|\*/.test(columns),
      ),
    ).toBe(true);
    expect(h.createClient).not.toHaveBeenCalled();
  });

  it("uses the public client when the service key is absent", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(await previewSessionBySlug({ data: { slug: "current-game" } })).toMatchObject({
      found: true,
      id: "public-id",
    });
    expect(await resolveUserHandle({ data: { handle: "captain" } })).toMatchObject({ id: "host" });
    expect(await previewSessionBySlug({ data: { slug: "private-old" } })).toEqual({ found: false });
    expect(h.createClient).toHaveBeenCalledWith("https://example.test", "synthetic-public-key", {
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    });
    expect(h.selections.every(({ source }) => source === "public")).toBe(true);
  });
});
