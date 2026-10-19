// 021 T029 / FR-015 — exact admin KPI totals. The fixture exceeds the former 5000-profile,
// 10000-event and 1000-order caps. An independent JavaScript oracle computes every expected value
// from the same generated rows, so a SQL count that silently truncates cannot pass.
// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ADMIN_ACTOR,
  USER_ACTOR,
  bootstrapAdminAggregateDb,
  insertChunked,
} from "./support/021-admin-aggregate-pglite";

const ROOT = join(__dirname, "..", "..");
const TRUTH_SRC = readFileSync(join(ROOT, "src/lib/admin-truth.functions.ts"), "utf8");
const STORE_SRC = readFileSync(join(ROOT, "src/lib/mcp/tools/admin-store-overview.ts"), "utf8");

const N = 6000;
const HOUR = 3_600_000;
const BASE = Date.UTC(2026, 0, 1);
const uid = (i: number) => `00000000-0000-4000-8000-${i.toString(16).padStart(12, "0")}`;
const kindOf = (i: number): string | null =>
  i % 13 === 0 ? null : i % 7 === 0 ? "internal" : i % 11 === 0 ? "test" : "real";

type Profile = {
  i: number;
  id: string;
  ms: number;
  kind: string | null;
  onboarded: boolean;
  display: string | null;
  username: string | null;
};
type Evt = { i: number; name: string; ms: number };

const profiles: Profile[] = Array.from({ length: N }, (_, k) => {
  const i = k + 1;
  return {
    i,
    id: uid(i),
    ms: BASE + i * HOUR,
    kind: kindOf(i),
    onboarded: i % 2 === 0,
    display: i % 5 === 0 ? null : `player ${i}`,
    username: i % 5 === 0 ? `handle${i}` : null,
  };
});

const events: Evt[] = [];
for (const p of profiles) {
  const { i, ms } = p;
  if (i % 3 === 0) events.push({ i, name: "onboarding_completed", ms: ms + HOUR });
  if (i % 6 === 0) events.push({ i, name: "onboarding_completed", ms: ms + 2 * HOUR });
  if (i % 5 === 0) for (const h of [3, 4, 5]) events.push({ i, name: "onboarding_completed", ms: ms + h * HOUR });
  if (i % 2 === 1) events.push({ i, name: "onboarding_completed", ms: ms + 6 * HOUR });
  if (i % 10 === 0) events.push({ i, name: "onboarding_completed", ms: ms + 400 * 24 * HOUR });
  if (i % 4 === 0) events.push({ i, name: "page_view", ms: ms + HOUR });
}

const ORDER_N = 1500;
const orders = Array.from({ length: ORDER_N }, (_, k) => {
  const i = k + 1;
  return { id: uid(100_000 + i), total: i % 50 === 0 ? null : (i * 37) % 5000 };
});

const PRODUCT_N = 2500;
const products = Array.from({ length: PRODUCT_N }, (_, k) => {
  const i = k + 1;
  // Real store_entity_status values only (live column is an enum; '' and 'Published' cannot exist).
  // null covers the "no status" branch the coalesce exists for; 'scheduled' matches no bucket.
  const statuses: (string | null)[] = ["published", "draft", "archived", null, "scheduled"];
  return {
    id: uid(200_000 + i),
    is_active: i % 2 === 0 ? true : i % 3 === 0 ? null : false,
    status: statuses[i % 5],
    archived_at: i % 9 === 0 ? "2026-05-01T00:00:00.000Z" : null,
  };
});

/** Oracle mirrors summariseOverviewProducts (admin-store-overview.ts) predicate for predicate. */
function expectedProductTotals() {
  const norm = (s: string | null) => String(s ?? "").toLowerCase();
  return {
    total: products.length,
    live: products.filter((p) => p.is_active === true && norm(p.status) === "published" && !p.archived_at).length,
    published: products.filter((p) => norm(p.status) === "published" && !p.archived_at).length,
    draft: products.filter((p) => norm(p.status) === "draft" && !p.archived_at).length,
    archived: products.filter((p) => Boolean(p.archived_at) || norm(p.status) === "archived").length,
  };
}

/** Independent oracle: plain JavaScript over the same generated rows, never the SQL. */
function oracle(fromMs: number | null, toMs: number | null, includeInternal: boolean, recentLimit: number) {
  const inWindow = (ms: number) => (fromMs === null || ms >= fromMs) && (toMs === null || ms <= toMs);
  const window = profiles.filter((p) => inWindow(p.ms));
  const cohort = window.filter((p) => includeInternal || p.kind === "real");
  const cohortIds = new Set(cohort.map((p) => p.i));
  const observed = new Set(
    events
      .filter((e) => e.name === "onboarding_completed" && inWindow(e.ms) && cohortIds.has(e.i))
      .map((e) => e.i),
  );
  const recent = [...cohort].sort((a, b) => b.ms - a.ms || b.i - a.i).slice(0, recentLimit);
  return {
    total_in_window: window.length,
    accounts_created: cohort.length,
    onboarding_complete: cohort.filter((p) => p.onboarded).length,
    observed_onboarding_users: observed.size,
    unclassified_in_window: window.filter((p) => p.kind === null).length,
    recent_ids: recent.map((p) => p.i),
  };
}

const idIndex = (uuid: string) => parseInt(uuid.slice(-12), 16);
const iso = (ms: number) => new Date(ms).toISOString();
const FULL_FROM = Date.UTC(2026, 0, 1);
const FULL_TO = Date.UTC(2026, 11, 31, 23, 59, 59);

describe("021 T029 exact admin aggregates", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await bootstrapAdminAggregateDb();
    await insertChunked(
      db,
      `insert into public.profiles(id, display_name, username, created_at, onboarded)`,
      profiles.map(
        (p) =>
          `('${p.id}', ${p.display ? `'${p.display}'` : "null"}, ${p.username ? `'${p.username}'` : "null"}, '${iso(p.ms)}', ${p.onboarded})`,
      ),
    );
    await insertChunked(
      db,
      `insert into public.account_classifications(user_id, account_kind)`,
      profiles.filter((p) => p.kind !== null).map((p) => `('${p.id}', '${p.kind}')`),
    );
    await insertChunked(
      db,
      `insert into public.analytics_events(user_id, name, created_at)`,
      events.map((e) => `('${uid(e.i)}', '${e.name}', '${iso(e.ms)}')`),
    );
    await insertChunked(
      db,
      `insert into public.orders(id, total_cents)`,
      orders.map((o) => `('${o.id}', ${o.total === null ? "null" : o.total})`),
    );
    await insertChunked(
      db,
      `insert into public.products(id, is_active, status, archived_at)`,
      products.map(
        (p) =>
          `('${p.id}', ${p.is_active === null ? "null" : p.is_active}, ${p.status === null ? "null" : `'${p.status}'`}, ${p.archived_at ? `'${p.archived_at}'` : "null"})`,
      ),
    );
  });

  afterAll(async () => {
    await db?.close();
  });

  async function truth(actor: string, from: string | null, to: string | null, includeInternal: boolean, limit: number) {
    const res = await db.query<{ truth: any }>(
      `select public.admin_account_truth($1::uuid, $2::timestamptz, $3::timestamptz, $4::boolean, $5::integer) as truth`,
      [actor, from, to, includeInternal, limit],
    );
    return res.rows[0].truth;
  }

  it("refuses a caller without admin authority and a missing actor", async () => {
    await expect(truth(USER_ACTOR, null, null, false, 10)).rejects.toThrow(/admin authority required/);
    await expect(truth("00000000-0000-4000-8000-000000000000", null, null, false, 10)).rejects.toThrow(
      /admin authority required/,
    );
  });

  it("counts real accounts exactly beyond the former 5000-profile cap", async () => {
    const got = await truth(ADMIN_ACTOR, iso(FULL_FROM), iso(FULL_TO), false, 100);
    const want = oracle(FULL_FROM, FULL_TO, false, 100);
    expect(want.total_in_window).toBe(N);
    expect(got.total_in_window).toBe(want.total_in_window);
    expect(got.accounts_created).toBe(want.accounts_created);
    expect(got.onboarding_complete).toBe(want.onboarding_complete);
    expect(got.unclassified_in_window).toBe(want.unclassified_in_window);
  });

  it("includes every classification when the toggle is on, exact above 5000", async () => {
    const got = await truth(ADMIN_ACTOR, iso(FULL_FROM), iso(FULL_TO), true, 100);
    const want = oracle(FULL_FROM, FULL_TO, true, 100);
    expect(want.accounts_created).toBeGreaterThan(5000);
    expect(got.accounts_created).toBe(want.accounts_created);
    expect(got.onboarding_complete).toBe(want.onboarding_complete);
  });

  it("counts distinct observed onboarding users exactly beyond the former 10000-event cap", async () => {
    const onboardingEvents = events.filter((e) => e.name === "onboarding_completed").length;
    expect(onboardingEvents).toBeGreaterThan(10000);
    const got = await truth(ADMIN_ACTOR, iso(FULL_FROM), iso(FULL_TO), false, 100);
    const want = oracle(FULL_FROM, FULL_TO, false, 100);
    expect(got.observed_onboarding_users).toBe(want.observed_onboarding_users);
  });

  it("applies the event window to observed events and the profile window to cohorts", async () => {
    const from = Date.UTC(2026, 2, 1);
    const to = Date.UTC(2026, 5, 30, 23, 59, 59);
    const got = await truth(ADMIN_ACTOR, iso(from), iso(to), false, 100);
    const want = oracle(from, to, false, 100);
    expect(got.accounts_created).toBe(want.accounts_created);
    expect(got.onboarding_complete).toBe(want.onboarding_complete);
    expect(got.observed_onboarding_users).toBe(want.observed_onboarding_users);
    expect(got.total_in_window).toBe(want.total_in_window);
  });

  it("returns the newest 100 cohort rows in created_at order with observed flags", async () => {
    const got = await truth(ADMIN_ACTOR, iso(FULL_FROM), iso(FULL_TO), false, 100);
    const want = oracle(FULL_FROM, FULL_TO, false, 100);
    expect(got.recent).toHaveLength(100);
    expect(got.recent.map((r: any) => idIndex(r.id))).toEqual(want.recent_ids);
    const firstObserved = got.recent[0];
    expect(typeof firstObserved.observed_event).toBe("boolean");
  });

  it("gives exact store overview totals beyond the former 1000-row caps for staff", async () => {
    const storeManager = "00000000-0000-4000-8000-0000000000a3";
    await db.exec(`insert into public.user_roles(user_id, role) values ('${storeManager}', 'store_manager');`);
    const expectedCount = orders.length;
    const expectedGross = orders.reduce((s, o) => s + (o.total ?? 0), 0);
    expect(expectedCount).toBeGreaterThan(1000);
    expect(products.length).toBeGreaterThan(2000);
    const expectedProducts = expectedProductTotals();
    for (const actor of [ADMIN_ACTOR, storeManager]) {
      const res = await db.query<{ totals: any }>(`select public.staff_store_overview_totals($1::uuid) as totals`, [actor]);
      expect(res.rows[0].totals.products).toEqual(expectedProducts);
      expect(res.rows[0].totals.orders.count).toBe(expectedCount);
      expect(res.rows[0].totals.orders.gross_cents).toBe(expectedGross);
    }
  });

  it("refuses a plain user for store overview totals", async () => {
    await expect(
      db.query(`select public.staff_store_overview_totals($1::uuid)`, [USER_ACTOR]),
    ).rejects.toThrow(/staff authority required/);
  });

  it("removes the capped reads from the admin handlers and uses the exact aggregates", () => {
    expect(TRUTH_SRC).toContain('"admin_account_truth"');
    expect(TRUTH_SRC).not.toContain("limit(5000)");
    expect(TRUTH_SRC).not.toContain("limit(10000)");
    expect(STORE_SRC).toContain('"staff_store_overview_totals"');
    expect(STORE_SRC).not.toContain(".limit(1000)");
  });
});
