// 021 T029 / PIP 10-07 — account cohort rules. Only classified `real` accounts count by default;
// `internal` and `test` labels and unclassified profiles are reported separately, never deleted or
// relabelled, and the includeInternal toggle is explicit. Proven on PGlite with a small fixture.
// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { ADMIN_ACTOR, bootstrapAdminAggregateDb } from "./support/021-admin-aggregate-pglite";

const uid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const FROM = "2026-01-01T00:00:00.000Z";
const TO = "2026-12-31T23:59:59.000Z";

describe("021 T029 account eligibility", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = await bootstrapAdminAggregateDb();
    // 1–3 real, 4 internal, 5 test, 6 unclassified (orphan), 7 real but not onboarded.
    await db.exec(`
      insert into public.profiles(id, display_name, created_at, onboarded) values
        ('${uid(1)}','a','2026-02-01T00:00:00Z',true),
        ('${uid(2)}','b','2026-02-02T00:00:00Z',true),
        ('${uid(3)}','c','2026-02-03T00:00:00Z',false),
        ('${uid(4)}','d','2026-02-04T00:00:00Z',true),
        ('${uid(5)}','e','2026-02-05T00:00:00Z',true),
        ('${uid(6)}','f','2026-02-06T00:00:00Z',true),
        ('${uid(7)}','g','2026-02-07T00:00:00Z',false);
      insert into public.account_classifications(user_id, account_kind) values
        ('${uid(1)}','real'),('${uid(2)}','real'),('${uid(3)}','real'),('${uid(4)}','internal'),('${uid(5)}','test'),('${uid(7)}','real');
    `);
  });

  afterAll(async () => {
    await db?.close();
  });

  async function truth(includeInternal: boolean) {
    const res = await db.query<{ truth: any }>(
      `select public.admin_account_truth($1::uuid, $2::timestamptz, $3::timestamptz, $4::boolean, 50) as truth`,
      [ADMIN_ACTOR, FROM, TO, includeInternal],
    );
    return res.rows[0].truth;
  }

  it("counts only classified real accounts by default", async () => {
    const t = await truth(false);
    expect(t.accounts_created).toBe(4); // uid 1,2,3,7
    expect(t.onboarding_complete).toBe(2); // uid 1,2
  });

  it("reports internal, test and unclassified rows distinctly instead of counting them as real", async () => {
    const t = await truth(false);
    expect(t.total_in_window).toBe(7);
    expect(t.unclassified_in_window).toBe(1); // the orphan, uid 6
    expect(t.total_in_window - t.accounts_created).toBe(3); // internal + test + orphan
  });

  it("includes every row, orphans included, only when the toggle is explicitly on", async () => {
    const t = await truth(true);
    expect(t.accounts_created).toBe(7);
    expect(t.unclassified_in_window).toBe(1);
  });

  it("never relabels or deletes an orphan: the orphan stays unclassified after the reads", async () => {
    await truth(true);
    const r = await db.query<{ n: number }>(
      `select count(*)::int as n from public.account_classifications where user_id = $1`,
      [uid(6)],
    );
    expect(r.rows[0].n).toBe(0);
    const p = await db.query<{ n: number }>(`select count(*)::int as n from public.profiles`);
    expect(p.rows[0].n).toBe(7);
  });

  it("is reversible: reclassifying a real account to internal moves it out, and back restores it", async () => {
    await db.exec(`update public.account_classifications set account_kind='internal' where user_id='${uid(1)}';`);
    expect((await truth(false)).accounts_created).toBe(3);
    await db.exec(`update public.account_classifications set account_kind='real' where user_id='${uid(1)}';`);
    expect((await truth(false)).accounts_created).toBe(4);
  });
});
