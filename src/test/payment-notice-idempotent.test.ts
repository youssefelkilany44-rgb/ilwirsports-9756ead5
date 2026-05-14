/**
 * Integration test: postPaymentNotice (the helper invoked by submitReceipt
 * after a receipt upload) inserts exactly one structured system message
 * into the participant's private payment thread, idempotently across
 * re-uploads, and renders the participant's reference_id verbatim.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { postPaymentNotice } from "@/lib/payments-notice.server";
import { __resetProfileCacheForTests } from "@/lib/profile-cache.server";

type Row = Record<string, any>;

/**
 * Tiny PostgREST-shaped fake. Supports the operators postPaymentNotice
 * uses: select(...).eq(...).single(), .eq().eq().eq().ilike().limit(),
 * insert(row), and the foreign-key style "sessions:session_id(...)" join
 * column on participant_payments.
 */
function makeSupabase() {
  const tables: Record<string, Row[]> = {
    participant_payments: [],
    payment_messages: [],
    sessions: [],
    profiles: [],
  };

  function builder(table: string, mode: "select" | "insert", cols?: string) {
    const filters: Array<(r: Row) => boolean> = [];
    let limitN: number | null = null;

    const api: any = {
      eq(col: string, val: any) {
        filters.push((r) => r[col] === val);
        return api;
      },
      ilike(col: string, pattern: string) {
        // Postgres ILIKE is case-insensitive substring/wildcard matching
        // across the entire string (newlines included). Build an
        // equivalent JS regex with the `s` flag so `.` matches \n.
        const re = new RegExp(
          "^" + pattern.replace(/%/g, ".*").replace(/_/g, ".") + "$",
          "is",
        );
        filters.push((r) => typeof r[col] === "string" && re.test(r[col]));
        return api;
      },
      limit(n: number) {
        limitN = n;
        return api;
      },
      in(col: string, vals: any[]) {
        filters.push((r) => vals.includes(r[col]));
        return Promise.resolve({
          data: tables[table].filter((r) => filters.every((f) => f(r))),
          error: null,
        });
      },
      then(resolve: any, reject: any) {
        // Allow `await builder` to materialize (used by .ilike().limit() chain).
        const out = tables[table].filter((r) => filters.every((f) => f(r)));
        const sliced = limitN != null ? out.slice(0, limitN) : out;
        return Promise.resolve({ data: sliced, error: null }).then(resolve, reject);
      },
      async single() {
        const out = tables[table].filter((r) => filters.every((f) => f(r)));
        const row = out[0] ?? null;
        if (!row) return { data: null, error: null };
        // Hydrate the foreign-row join `sessions:session_id(...)`.
        if (cols && /sessions:session_id\(/.test(cols)) {
          const sess = tables.sessions.find((s) => s.id === row.session_id) ?? null;
          return { data: { ...row, sessions: sess }, error: null };
        }
        return { data: row, error: null };
      },
    };
    void mode;
    return api;
  }

  return {
    tables,
    from(table: string) {
      return {
        select: (cols: string) => builder(table, "select", cols),
        insert: (row: Row | Row[]) => {
          const rows = Array.isArray(row) ? row : [row];
          for (const r of rows) tables[table].push({ ...r });
          return Promise.resolve({ data: rows, error: null });
        },
      };
    },
  };
}

beforeEach(() => __resetProfileCacheForTests());

describe("postPaymentNotice — idempotent system message with reference_id", () => {
  function seed() {
    const sb = makeSupabase();
    sb.tables.profiles.push(
      { id: "host-1", display_name: "Coach Salim", username: "salim", avatar_url: null },
      { id: "user-1", display_name: "Idris", username: "idris", avatar_url: null },
    );
    sb.tables.sessions.push({
      id: "sess-1",
      title: "Sunday Futsal",
      venue_name: "Court A, KL",
      start_at: "2026-06-07T10:00:00Z",
      fee_cents: 1500,
      currency: "MYR",
      host_id: "host-1",
    });
    sb.tables.participant_payments.push({
      id: "pay-1",
      session_id: "sess-1",
      user_id: "user-1",
      amount_cents: 1500,
      reference_id: "SU-0607-K7QM",
      status: "pending",
    });
    return sb;
  }

  it("posts exactly one system message containing the reference_id", async () => {
    const sb = seed();

    const r1 = await postPaymentNotice(sb as any, "pay-1", "user-1");
    expect(r1.posted).toBe(true);
    expect(r1.reference_id).toBe("SU-0607-K7QM");

    expect(sb.tables.payment_messages).toHaveLength(1);
    const msg = sb.tables.payment_messages[0];
    expect(msg.session_id).toBe("sess-1");
    expect(msg.participant_id).toBe("user-1");
    expect(msg.sender_id).toBe("user-1");
    expect(msg.kind).toBe("system");
    expect(msg.body).toContain("Reference ID: SU-0607-K7QM");
    expect(msg.body).toContain("Coach Salim"); // host display name resolved
    expect(msg.body).toContain("Idris");        // player display name resolved
    expect(msg.body).toContain("Sunday Futsal");
    expect(msg.body).toContain("MYR 15.00");
  });

  it("is idempotent — a re-upload does NOT post a second notice", async () => {
    const sb = seed();
    await postPaymentNotice(sb as any, "pay-1", "user-1");
    const r2 = await postPaymentNotice(sb as any, "pay-1", "user-1");
    expect(r2.posted).toBe(false);
    expect(r2.reason).toBe("already_posted");
    expect(r2.reference_id).toBe("SU-0607-K7QM");
    expect(sb.tables.payment_messages).toHaveLength(1);
  });

  it("returns posted:false when the payment row is missing", async () => {
    const sb = seed();
    const r = await postPaymentNotice(sb as any, "pay-missing", "user-1");
    expect(r.posted).toBe(false);
    expect(r.reason).toBe("payment_not_found");
    expect(sb.tables.payment_messages).toHaveLength(0);
  });

  it("falls back to '—' when reference_id is null but still posts the notice", async () => {
    const sb = seed();
    sb.tables.participant_payments[0].reference_id = null;
    const r = await postPaymentNotice(sb as any, "pay-1", "user-1");
    expect(r.posted).toBe(true);
    expect(sb.tables.payment_messages[0].body).toContain("Reference ID: —");
  });
});
