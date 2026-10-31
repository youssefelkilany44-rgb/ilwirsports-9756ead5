/**
 * 027 US2 (T017): a failed lineup read must not look like an empty lineup.
 *
 * `loadSessionLineup` / `loadPublicSessionLineup` return null only when the
 * session row is genuinely absent. A read error on the session, settings or
 * spots throws, so the query shows its error + retry state instead of the
 * "lineup is off" fallback.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/admin-audit.server", () => ({ writeAdminAudit: async () => {} }));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: async () => ({ ok: true }) }));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { rpc: async () => ({ data: null, error: null }) },
}));

import {
  loadPublicSessionLineup,
  loadSessionLineup,
} from "@/lib/lineup/lineup.server";

const SESSION = "11111111-1111-4111-8111-111111111111";
const HOST = "22222222-2222-4222-8222-222222222222";
const PLAYER = "33333333-3333-4333-8333-333333333333";

type Row = Record<string, unknown>;

function makeDb(opts: {
  tables: Record<string, Row[]>;
  errors?: Record<string, { message: string }>;
}) {
  const client = {
    from(table: string) {
      const filters: Array<(r: Row) => boolean> = [];
      let single = false;
      const q: any = {
        select() {
          return q;
        },
        eq(col: string, val: unknown) {
          filters.push((r) => r[col] === val);
          return q;
        },
        in(col: string, vals: unknown[]) {
          filters.push((r) => vals.includes(r[col]));
          return q;
        },
        maybeSingle() {
          single = true;
          return q;
        },
        then(resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) {
          const error = opts.errors?.[table] ?? null;
          if (error) return Promise.resolve({ data: null, error }).then(resolve, reject);
          const rows = (opts.tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
          const out = single ? { data: rows[0] ?? null, error: null } : { data: rows, error: null };
          return Promise.resolve(out).then(resolve, reject);
        },
      };
      return q;
    },
    async rpc() {
      return { data: false, error: null };
    },
    auth: { getUser: async () => ({ data: { user: null }, error: null }) },
  };
  return client;
}

function tables(over: { settings?: Row[] } = {}): Record<string, Row[]> {
  return {
    sessions: [
      {
        id: SESSION,
        host_id: HOST,
        visibility: "public",
        access: "open",
        fee_cents: 0,
        capacity: 22,
        play_format: "11v11",
        sport_id: "66666666-6666-4666-8666-666666666666",
      },
    ],
    sports: [{ id: "66666666-6666-4666-8666-666666666666", name: "Football" }],
    session_lineup_settings:
      over.settings === undefined
        ? [
            {
              session_id: SESSION,
              enabled: true,
              team_count: 2,
              formation: "4-3-3",
              position_limits: { GK: 1, SUB: 2 },
              teams: [],
            },
          ]
        : over.settings,
    session_lineup_spots: [
      { session_id: SESSION, user_id: PLAYER, team_index: 0, slot_key: "GK" },
    ],
    profiles: [{ id: PLAYER, display_name: "Amir" }],
    session_participants: [{ session_id: SESSION, user_id: PLAYER, status: "joined" }],
    participant_payments: [],
  };
}

describe("027 T017 member lineup read states", () => {
  it("returns null only when the session row is genuinely absent", async () => {
    const client = makeDb({ tables: { ...tables(), sessions: [] } });
    await expect(loadSessionLineup(client, SESSION, PLAYER)).resolves.toBeNull();
  });

  it("throws when the session read fails", async () => {
    const client = makeDb({
      tables: tables(),
      errors: { sessions: { message: "connection reset" } },
    });
    await expect(loadSessionLineup(client, SESSION, PLAYER)).rejects.toThrow(
      "LINEUP_SESSION_READ_FAILED",
    );
  });

  it("throws when the settings read fails instead of reporting the lineup as off", async () => {
    const client = makeDb({
      tables: tables(),
      errors: { session_lineup_settings: { message: "connection reset" } },
    });
    await expect(loadSessionLineup(client, SESSION, PLAYER)).rejects.toThrow(
      "LINEUP_SETTINGS_READ_FAILED",
    );
  });

  it("throws when the spots read fails instead of reporting an empty pitch", async () => {
    const client = makeDb({
      tables: tables(),
      errors: { session_lineup_spots: { message: "connection reset" } },
    });
    await expect(loadSessionLineup(client, SESSION, PLAYER)).rejects.toThrow(
      "LINEUP_SPOTS_READ_FAILED",
    );
  });

  it("keeps a genuinely missing settings row as a real empty lineup", async () => {
    const client = makeDb({ tables: tables({ settings: [] }) });
    const view = await loadSessionLineup(client, SESSION, PLAYER);
    expect(view).toMatchObject({ enabled: false, spots: [] });
  });
});

describe("027 T017 public lineup read states", () => {
  it("throws when the public settings read fails", async () => {
    const client = makeDb({
      tables: tables(),
      errors: { session_lineup_settings: { message: "connection reset" } },
    });
    await expect(loadPublicSessionLineup(client, SESSION)).rejects.toThrow(
      "LINEUP_SETTINGS_READ_FAILED",
    );
  });

  it("throws when the public spots read fails", async () => {
    const client = makeDb({
      tables: tables(),
      errors: { session_lineup_spots: { message: "connection reset" } },
    });
    await expect(loadPublicSessionLineup(client, SESSION)).rejects.toThrow(
      "LINEUP_SPOTS_READ_FAILED",
    );
  });

  it("still returns null for an absent session", async () => {
    const client = makeDb({ tables: { ...tables(), sessions: [] } });
    await expect(loadPublicSessionLineup(client, SESSION)).resolves.toBeNull();
  });
});
