// 021 T017 / FR-042 — worship activity is never instrumented.
// Two independent boundaries: the client never emits/buffers/persists it, and the
// database refuses the row even if a caller bypasses the client.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ insert: vi.fn(async () => ({ error: null })) }) },
}));
vi.mock("@/lib/current-user", () => ({ currentUserId: async () => null }));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: { getState: () => ({ authConfirmed: true, actorRevision: 0, user: null }) },
}));

import {
  __getPendingAnalyticsForTests,
  __resetAnalyticsBufferForTests,
  getAnalyticsBuffer,
  track,
} from "@/lib/analytics";

const ROOT = join(__dirname, "..", "..");

describe("021 T017 client worship analytics exclusion", () => {
  beforeEach(() => {
    __resetAnalyticsBufferForTests();
    window.history.pushState({}, "", "/deen");
  });
  afterEach(() => {
    __resetAnalyticsBufferForTests();
    window.history.pushState({}, "", "/");
  });

  it("drops every event emitted while on a worship route, including page events", () => {
    for (const path of ["/deen", "/deen/prayer-times", "/ar/deen", "/ur/deen", "/settings/barakah"]) {
      window.history.pushState({}, "", path);
      track("page_view", { path });
      track("nav_click", { to: "/sessions" });
      track("prayer_location_saved", { source: "initial" });
    }
    expect(getAnalyticsBuffer()).toEqual([]);
    expect(__getPendingAnalyticsForTests()).toEqual([]);
  });

  it("still records ordinary sports events outside worship context", () => {
    window.history.pushState({}, "", "/sessions");
    track("page_view", { path: "/sessions" });
    expect(getAnalyticsBuffer()).toHaveLength(1);
  });

  it("refuses a worship event name even when emitted from a sports route", () => {
    window.history.pushState({}, "", "/store");
    track("prayer_location_cleared");
    track("settings.barakah_toggled", { key: "prayer", enabled: true });
    expect(getAnalyticsBuffer()).toEqual([]);
  });

  it("the worship routes no longer contain analytics calls", () => {
    for (const file of ["src/routes/_tabs.deen.tsx", "src/routes/settings.barakah.tsx"]) {
      const src = readFileSync(join(ROOT, file), "utf8");
      expect(src, file).not.toMatch(/(?<![A-Za-z0-9_])track(Once)?\(/);
      expect(src, file).not.toContain("@/lib/analytics");
    }
  });
});

describe("021 T017 database write boundary", () => {
  it("rejects worship paths and prayer events while accepting sports rows", async () => {
    const db = new PGlite();
    try {
      await db.exec(`create role anon; create role authenticated;
        create table public.analytics_events(id serial primary key, name text not null, path text);`);
      await db.exec(readFileSync(join(ROOT, "supabase/migrations/20261017093000_reject_worship_analytics.sql"), "utf8"));
      const insert = (name: string, path: string | null) =>
        db.query("insert into public.analytics_events(name, path) values ($1,$2)", [name, path]);

      for (const [name, path] of [
        ["page_view", "/deen"], ["page_view", "/ar/deen/prayer-times"],
        ["page_view", "/ur/settings/barakah"], ["prayer_location_saved", "/sessions"],
        ["settings.barakah_toggled", "/store"],
      ] as const) {
        await expect(insert(name, path), `${name} ${path}`).rejects.toThrow(/worship_analytics_forbidden/);
      }
      await insert("page_view", "/sessions");
      await insert("page_view", "/ar-sa/store");
      expect((await db.query<{ n: number }>("select count(*)::int as n from public.analytics_events")).rows[0].n).toBe(2);
    } finally {
      await db.close();
    }
  });
});
