import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const OWNER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";

const fixture = vi.hoisted(() => ({
  admin: true,
  dbReads: 0,
  fail: false,
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: (validate: (data: unknown) => unknown) => {
        builder._validate = validate;
        return builder;
      },
      _validate: (input: unknown) => input,
      handler: (fn: (...args: unknown[]) => unknown) => {
        return (args: { data: unknown; context: unknown }) =>
          fn({ ...args, data: builder._validate(args.data) });
      },
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/require-admin.server", () => ({
  assertAdmin: async () => {
    if (!fixture.admin) throw new Error("admin required");
  },
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table !== "profiles") throw new Error("Unexpected source");
      fixture.dbReads++;
      const q = {
        select: (value: string) => {
          if (value !== "id,display_name,username") throw new Error("PII overfetch");
          return q;
        },
        in: (_column: string, _ids: string[]) => q,
        limit: (_limit: number) =>
          Promise.resolve({
            data: [
              { id: OWNER, display_name: "Sports Player", username: "player1" },
              { id: OTHER, display_name: null, username: "guest_user" },
            ],
            error: fixture.fail ? new Error("DB rejected") : null,
          }),
      };
      return q;
    },
  },
}));

async function lookup(ids: string[]) {
  const { getAdminErrorPeopleNames } = await import("@/lib/admin-error-people.functions");
  return (
    getAdminErrorPeopleNames as unknown as (input: unknown) => Promise<Record<string, string>>
  )({ data: { ids }, context: { userId: OWNER } });
}

beforeEach(() => {
  vi.resetModules();
  fixture.admin = true;
  fixture.dbReads = 0;
  fixture.fail = false;
});

describe("Spec036 A52 protected incident identity drilldown", () => {
  it("denies non-admin before reading profiles", async () => {
    fixture.admin = false;
    await expect(lookup([OWNER])).rejects.toThrow("admin required");
    expect(fixture.dbReads).toBe(0);
  });

  it("rejects invalid, excessive or unexpected ids before querying", async () => {
    await expect(lookup(["not-a-uuid"])).rejects.toThrow();
    await expect(lookup(Array.from({ length: 81 }, () => OWNER))).rejects.toThrow();
    expect(fixture.dbReads).toBe(0);
  });

  it("returns only public display labels for authorized, bounded input", async () => {
    const labels = await lookup([OWNER, OTHER]);
    expect(labels).toEqual({
      [OWNER]: "Sports Player",
      [OTHER]: "guest_user",
    });
    expect(Object.values(labels).join(" ")).not.toContain("@");
    expect(fixture.dbReads).toBe(1);
  });

  it("does not query when no user ids exist and fails closed on DB errors", async () => {
    expect(await lookup([])).toEqual({});
    expect(fixture.dbReads).toBe(0);
    fixture.fail = true;
    await expect(lookup([OWNER])).rejects.toThrow("Admin profile labels unavailable");
  });

  it("keeps details on the admin surface, never in the staff-wide count response", () => {
    const home = readFileSync("src/components/home/HomeFeedDiagnosticsPanel.tsx", "utf8");
    const error = readFileSync("src/routes/admin.errors.tsx", "utf8");
    const counts = readFileSync("src/lib/staff-pulse.functions.ts", "utf8");
    expect(home).toContain("showAdminLink={isAdmin}");
    expect(home).toContain('href="/admin/errors"');
    expect(error).toContain("getAdminErrorPeopleNames");
    expect(error).toContain("people[r.user_id]");
    expect(counts).not.toContain("userIds:");
  });
});
