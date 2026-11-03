import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/admin-audit.server", () => ({ writeAdminAudit: async () => {} }));
vi.mock("@/lib/notify.server", () => ({ notifyUsers: async () => ({ ok: true }) }));

import { loadSessionLineup } from "@/lib/lineup/lineup.server";

const SESSION = "11111111-1111-4111-8111-111111111111";
const HOST = "22222222-2222-4222-8222-222222222222";
const PLAYER = "33333333-3333-4333-8333-333333333333";
const SPORT = "44444444-4444-4444-8444-444444444444";

type Row = Record<string, unknown>;

function makeDb(hostStatus = "joined") {
  const tables: Record<string, Row[]> = {
    sessions: [{
      id: SESSION,
      host_id: HOST,
      visibility: "public",
      access: "open",
      fee_cents: 2500,
      capacity: 10,
      play_format: "5v5",
      sport_id: SPORT,
    }],
    sports: [{ id: SPORT, name: "Futsal" }],
    session_lineup_settings: [{
      session_id: SESSION,
      enabled: true,
      team_count: 2,
      formation: "1-2-1",
      position_limits: { SUB: 2 },
      teams: [],
    }],
    session_lineup_spots: [
      { session_id: SESSION, user_id: HOST, team_index: 0, slot_key: "GK" },
      { session_id: SESSION, user_id: PLAYER, team_index: 0, slot_key: "ALA" },
    ],
    profiles: [
      { id: HOST, display_name: "Host" },
      { id: PLAYER, display_name: "Player" },
    ],
    session_participants: [
      { session_id: SESSION, user_id: HOST, status: hostStatus },
      { session_id: SESSION, user_id: PLAYER, status: "joined" },
    ],
    participant_payments: [
      {
        session_id: SESSION,
        user_id: HOST,
        status: "pending",
        receipt_path: null,
        receipt_url: null,
        receipt_ocr_status: "idle",
        receipt_flags: null,
        manual_review_status: "none",
        created_at: "2026-11-03T00:00:00.000Z",
      },
      {
        session_id: SESSION,
        user_id: PLAYER,
        status: "pending",
        receipt_path: "receipts/player.jpg",
        receipt_url: null,
        receipt_ocr_status: "done",
        receipt_flags: {
          amount_mismatch: false,
          looks_ai_generated: false,
          tamper_suspected: false,
          low_confidence: false,
          suspicious: false,
        },
        manual_review_status: "needs_review",
        created_at: "2026-11-03T00:00:00.000Z",
      },
    ],
  };

  return {
    from(table: string) {
      const filters: Array<(row: Row) => boolean> = [];
      let single = false;
      const query: any = {
        select: () => query,
        eq(column: string, value: unknown) {
          filters.push((row) => row[column] === value);
          return query;
        },
        in(column: string, values: unknown[]) {
          filters.push((row) => values.includes(row[column]));
          return query;
        },
        maybeSingle() {
          single = true;
          return query;
        },
        then(resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) {
          const rows = (tables[table] ?? []).filter((row) => filters.every((filter) => filter(row)));
          const result = single
            ? { data: rows[0] ?? null, error: null }
            : { data: rows, error: null };
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return query;
    },
    rpc: async () => ({ data: false, error: null }),
  };
}

describe("028 join repair: server-derived host lineup tick", () => {
  it("shows the active session host as Host and leaves player payment ticks truthful", async () => {
    const view = await loadSessionLineup(makeDb(), SESSION, PLAYER);

    expect(view?.spots.find((spot) => spot.userId === HOST)?.tick).toEqual({
      symbol: "✅",
      label: "Host",
    });
    expect(view?.spots.find((spot) => spot.userId === PLAYER)?.tick).toEqual({
      symbol: "✅",
      label: "Pending host approval",
    });
  });

  it("does not give an inactive host a lineup tick", async () => {
    const view = await loadSessionLineup(makeDb("left"), SESSION, PLAYER);

    expect(view?.spots.find((spot) => spot.userId === HOST)?.tick).toBeNull();
  });
});
