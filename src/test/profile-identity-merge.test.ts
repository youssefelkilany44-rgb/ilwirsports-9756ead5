/**
 * Integration-style test for `fetchIdentityCore`: verifies that public
 * `profiles` rows are merged with the new `profiles_private` row so the
 * returned `profile` object still exposes phone/location/reminder fields
 * after the security-hardening migration that split the table.
 *
 * Uses an in-memory fake Supabase client that mimics the shape consumed
 * by the function (.from().select().eq().maybeSingle() / .in() / etc.).
 */
import { describe, it, expect } from "vitest";
import { fetchIdentityCore } from "@/lib/profile.functions";

type Row = Record<string, any>;
type Store = Record<string, Row[]>;

function makeFakeSupabase(initial: Store) {
  const store: Store = JSON.parse(JSON.stringify(initial));
  const builder = (table: string) => {
    let rows = [...(store[table] ?? [])];
    let head = false;
    let countMode: "exact" | null = null;
    const api: any = {
      select(_cols: string, opts?: { count?: "exact"; head?: boolean }) {
        head = !!opts?.head;
        countMode = opts?.count ?? null;
        return api;
      },
      eq(col: string, val: any) {
        rows = rows.filter((r) => r[col] === val);
        return api;
      },
      neq(col: string, val: any) {
        rows = rows.filter((r) => r[col] !== val);
        return api;
      },
      in(col: string, vals: any[]) {
        rows = rows.filter((r) => vals.includes(r[col]));
        return api;
      },
      gte(col: string, val: any) {
        rows = rows.filter((r) => r[col] >= val);
        return api;
      },
      order() {
        return api;
      },
      limit() {
        return api;
      },
      maybeSingle() {
        return Promise.resolve({ data: rows[0] ?? null, error: null });
      },
      then(resolve: any) {
        const result = head
          ? { data: null, count: countMode === "exact" ? rows.length : null, error: null }
          : { data: rows, error: null };
        return Promise.resolve(result).then(resolve);
      },
    };
    return api;
  };
  return {
    from: (t: string) => builder(t),
    rpc: async (fn: string) => {
      if (fn === "get_my_total_xp" || fn === "get_my_honours_total") {
        const rows = (store.xp_events ?? []).filter((r) =>
          fn === "get_my_total_xp" ? r.reason !== "flex_honours" : r.reason === "flex_honours",
        );
        const total = rows.reduce((a, r) => a + Number(r.amount ?? 0), 0);
        return { data: total, error: null };
      }
      return { data: null, error: { message: `unknown rpc ${fn}` } };
    },
    __store: store,
    __update(table: string, id: string, patch: Row) {
      const arr = store[table] ?? [];
      const i = arr.findIndex((r) => r.id === id);
      if (i >= 0) arr[i] = { ...arr[i], ...patch };
      else arr.push({ id, ...patch });
    },
  };
}

const USER_ID = "11111111-1111-1111-1111-111111111111";

function seed(privateOverrides: Row = {}): Store {
  return {
    profiles: [
      {
        id: USER_ID,
        display_name: "Yusuf",
        username: "yusuf",
        avatar_url: null,
        bio: "Athlete",
      },
    ],
    profiles_private: [
      {
        id: USER_ID,
        location: "Kuala Lumpur",
        jersey_size: "L",
        reminder_time: "09:00",
        reminder_timezone: "Asia/Kuala_Lumpur",
        reminders_enabled: true,
        reminder_frequency: "daily",
        expiry_alert_days: 7,
        reward_expiry_alerts_enabled: true,
        expiry_alert_channel: "in_app",
        ...privateOverrides,
      },
    ],
    session_participants: [],
    sessions: [],
    tournament_matches: [],
    prayer_logs: [],
    club_members: [],
    club_rankings: [],
    xp_events: [],
    dua_bookmarks: [],
  };
}

describe("fetchIdentityCore merges profiles_private into profile", () => {
  it("includes private fields in the returned profile after the migration", async () => {
    const sb = makeFakeSupabase(seed());
    const out = await fetchIdentityCore(sb, USER_ID);
    expect(out.profile).toMatchObject({
      id: USER_ID,
      display_name: "Yusuf",
      location: "Kuala Lumpur",
      jersey_size: "L",
      reminder_time: "09:00",
      reminder_timezone: "Asia/Kuala_Lumpur",
      reminders_enabled: true,
      reminder_frequency: "daily",
      expiry_alert_days: 7,
      reward_expiry_alerts_enabled: true,
      expiry_alert_channel: "in_app",
    });
  });

  it("reflects subsequent updates to profiles_private", async () => {
    const sb = makeFakeSupabase(seed());
    sb.__update("profiles_private", USER_ID, {
      reminder_timezone: "Europe/London",
      reminder_time: "06:30",
      reminders_enabled: false,
      expiry_alert_days: 14,
    });
    const out = await fetchIdentityCore(sb, USER_ID);
    expect(out.profile?.reminder_timezone).toBe("Europe/London");
    expect(out.profile?.reminder_time).toBe("06:30");
    expect(out.profile?.reminders_enabled).toBe(false);
    expect(out.profile?.expiry_alert_days).toBe(14);
  });

  it("returns the public profile when the private row is missing (legacy users)", async () => {
    const s = seed();
    s.profiles_private = [];
    const sb = makeFakeSupabase(s);
    const out = await fetchIdentityCore(sb, USER_ID);
    expect(out.profile).toMatchObject({ id: USER_ID, display_name: "Yusuf" });
    // Public columns must NOT carry sensitive defaults from the old schema.
    expect(out.profile).not.toHaveProperty("phone");
  });

  it("reads XP and flex honours through the server-side aggregates", async () => {
    const s = seed();
    s.xp_events = [
      { id: "xp1", user_id: USER_ID, amount: 120, reason: "session_joined" },
      { id: "xp2", user_id: USER_ID, amount: 30, reason: "flex_honours" },
      { id: "xp3", user_id: USER_ID, amount: 10, reason: "session_joined" },
    ];
    const sb = makeFakeSupabase(s);
    const out = await fetchIdentityCore(sb, USER_ID);
    expect(out.identity.xp).toBe(130);
    expect(out.stats.honours).toBe(30);
  });

  it("returns null profile when the user has no public row", async () => {
    const s = seed();
    s.profiles = [];
    const sb = makeFakeSupabase(s);
    const out = await fetchIdentityCore(sb, USER_ID);
    expect(out.profile).toBeNull();
  });
});
