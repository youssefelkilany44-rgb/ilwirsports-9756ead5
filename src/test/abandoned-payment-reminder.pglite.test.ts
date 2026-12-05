// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sql = readFileSync("supabase/migrations/20261205150000_abandoned_payment_reminder_v1.sql", "utf8");
const o = (n: number) => "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
let db: PGlite;

async function seed(n: number, opts: { minsLeft: number; mode?: string; status?: string; payStatus?: string; attempt?: string; released?: boolean; paid?: boolean }) {
  await db.exec(`INSERT INTO public.orders(id,user_id,guest_email,shipping_name,status,payment_mode,total_cents,currency,reservation_released,reservation_expires_at)
    VALUES ('${o(n)}',NULL,'g${n}@example.com','Aisha Khan','${opts.status ?? "pending"}','${opts.mode ?? "live"}',4900,'MYR',${opts.released ? "true" : "false"}, now() + interval '${opts.minsLeft} minutes')`);
  await db.exec(`INSERT INTO public.payments(id,order_id,status) VALUES ('${o(n + 100)}','${o(n)}','${opts.payStatus ?? "pending"}')`);
  await db.exec(`INSERT INTO public.store_payment_attempts(order_id,mode,state,url,payment_id)
    VALUES ('${o(n)}','${opts.mode ?? "live"}','${opts.attempt ?? "ready"}','https://securecheckout.hit-pay.com/pr/${n}','${o(n + 100)}')`);
  if (opts.paid) await db.exec(`INSERT INTO public.payments(order_id,status) VALUES ('${o(n)}','succeeded')`);
}
const due = async () => (await db.query<{ order_id: string }>("SELECT order_id FROM public.store_payment_reminder_due_v1(50)")).rows.map((r) => r.order_id);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE SCHEMA IF NOT EXISTS public;
    CREATE TABLE public.orders(id uuid PRIMARY KEY, user_id uuid, guest_email text, shipping_name text, status text, payment_mode text,
      total_cents int, currency text, reservation_released boolean, reservation_expires_at timestamptz);
    CREATE TABLE public.payments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid, status text);
    CREATE TABLE public.store_payment_attempts(order_id uuid, mode text, state text, url text, payment_id uuid, PRIMARY KEY(order_id, mode));
    DO $$ BEGIN CREATE ROLE service_role; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE anon; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
  `);
  await db.exec(sql);
  await db.exec(sql); // idempotent: second run must not fail
});
afterAll(async () => { await db.close(); });
beforeEach(async () => {
  await db.exec("TRUNCATE public.store_payment_reminders, public.store_payment_attempts, public.payments, public.orders CASCADE");
});

describe("store_payment_reminder_due_v1 timing (SQL)", () => {
  it("fires 25-28 min in (2-5 min left), not earlier, not in the last 2 minutes", async () => {
    await seed(1, { minsLeft: 20 }); // 10 min in: too early
    await seed(2, { minsLeft: 4 });  // 26 min in: due
    await seed(3, { minsLeft: 1 });  // 29 min in: too late
    await seed(4, { minsLeft: 5 });  // 25 min in: due (boundary)
    expect((await due()).sort()).toEqual([o(2), o(4)].sort());
  });
  it("skips sandbox, paid, released, non-pending, non-ready attempts", async () => {
    await seed(5, { minsLeft: 4, mode: "sandbox" });
    await seed(6, { minsLeft: 4, paid: true });
    await seed(7, { minsLeft: 4, released: true });
    await seed(8, { minsLeft: 4, status: "paid" });
    await seed(9, { minsLeft: 4, attempt: "creating" });
    await seed(10, { minsLeft: 4, payStatus: "succeeded" });
    await seed(11, { minsLeft: 4 });
    expect(await due()).toEqual([o(11)]);
  });
  it("claim is once-only: a second claim returns false and the order is no longer due", async () => {
    await seed(12, { minsLeft: 4 });
    expect(await due()).toEqual([o(12)]);
    expect((await db.query<{ c: boolean }>(`SELECT public.store_payment_reminder_claim_v1('${o(12)}') c`)).rows[0].c).toBe(true);
    expect((await db.query<{ c: boolean }>(`SELECT public.store_payment_reminder_claim_v1('${o(12)}') c`)).rows[0].c).toBe(false);
    expect(await due()).toEqual([]);
  });
  it("does not touch payment tables", async () => {
    await seed(13, { minsLeft: 4 });
    const before = JSON.stringify((await db.query("SELECT * FROM public.payments ORDER BY id")).rows) + JSON.stringify((await db.query("SELECT * FROM public.store_payment_attempts")).rows);
    await db.query(`SELECT public.store_payment_reminder_claim_v1('${o(13)}')`);
    await db.query(`SELECT public.store_payment_reminder_settle_v1('${o(13)}','sent')`);
    const after = JSON.stringify((await db.query("SELECT * FROM public.payments ORDER BY id")).rows) + JSON.stringify((await db.query("SELECT * FROM public.store_payment_attempts")).rows);
    expect(after).toBe(before);
  });
});

// Runner: fake DB layer + fake mail sender.
const h = vi.hoisted(() => ({
  claimed: new Set<string>(), sent: [] as any[], settled: [] as any[], due: [] as any[], sendOk: true,
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async (name: string, args: any) => {
      if (name === "store_payment_reminder_due_v1") return { data: h.due.filter((d) => !h.claimed.has(d.order_id)), error: null };
      if (name === "store_payment_reminder_claim_v1") {
        if (h.claimed.has(args.p_order)) return { data: false, error: null };
        h.claimed.add(args.p_order); return { data: true, error: null };
      }
      if (name === "store_payment_reminder_settle_v1") { h.settled.push(args); return { data: null, error: null }; }
      return { data: null, error: { code: "x" } };
    },
    auth: { admin: { getUserById: async () => ({ data: { user: { email: "member@example.com" } } }) } },
  },
}));
vi.mock("@/lib/email/send.server", () => ({
  sendTransactionalEmailServer: async (a: any) => { h.sent.push(a); return h.sendOk ? { sent: true, messageId: "m" } : { sent: false, reason: "send_failed" }; },
}));

describe("runAbandonedPaymentReminders", () => {
  const base = { user_id: null, guest_email: "g@example.com", shipping_name: "Aisha Khan", pay_url: "https://securecheckout.hit-pay.com/pr/1", total_cents: 4900, currency: "MYR" };
  beforeEach(() => { h.claimed.clear(); h.sent.length = 0; h.settled.length = 0; h.sendOk = true; });

  it("sends one email with the pay link, and never twice across repeated runs", async () => {
    const { runAbandonedPaymentReminders } = await import("@/lib/store/abandoned-payment-reminder.server");
    const now = Date.now();
    h.due = [{ ...base, order_id: o(1), reservation_expires_at: new Date(now + 4 * 60_000).toISOString() }];
    const a = await runAbandonedPaymentReminders(50, now);
    const b = await runAbandonedPaymentReminders(50, now + 60_000);
    expect(a.sent).toBe(1);
    expect(b.sent).toBe(0);
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0].templateName).toBe("payment-reminder");
    expect(h.sent[0].recipientEmail).toBe("g@example.com");
    expect(h.sent[0].idempotencyKey).toBe(`payment-reminder:${o(1)}`);
    expect(h.sent[0].templateData.payUrl).toBe(base.pay_url);
    expect(h.sent[0].templateData.minutesLeft).toBe(4);
    expect(h.sent[0].templateData.customerName).toBe("Aisha");
  });
  it("a concurrent run that loses the claim does not send", async () => {
    const { runAbandonedPaymentReminders } = await import("@/lib/store/abandoned-payment-reminder.server");
    h.due = [{ ...base, order_id: o(2), reservation_expires_at: new Date(Date.now() + 240_000).toISOString() }];
    h.claimed.add(o(2));
    // simulate the stale list a racing worker would hold
    const stale = h.due.slice();
    h.due = stale;
    const r = await runAbandonedPaymentReminders();
    expect(h.sent).toHaveLength(0);
    expect(r.sent).toBe(0);
  });
  it("a failed send is settled as failed and is not retried", async () => {
    const { runAbandonedPaymentReminders } = await import("@/lib/store/abandoned-payment-reminder.server");
    h.sendOk = false;
    h.due = [{ ...base, order_id: o(3), reservation_expires_at: new Date(Date.now() + 240_000).toISOString() }];
    const a = await runAbandonedPaymentReminders();
    const b = await runAbandonedPaymentReminders();
    expect(a.failed).toBe(1);
    expect(h.settled[0]).toEqual({ p_order: o(3), p_status: "failed" });
    expect(h.sent).toHaveLength(1);
    expect(b.due).toBe(0);
  });
  it("uses the member's account email when there is no guest email", async () => {
    const { runAbandonedPaymentReminders } = await import("@/lib/store/abandoned-payment-reminder.server");
    h.due = [{ ...base, order_id: o(4), user_id: "u1", guest_email: null, reservation_expires_at: new Date(Date.now() + 240_000).toISOString() }];
    await runAbandonedPaymentReminders();
    expect(h.sent[0].recipientEmail).toBe("member@example.com");
  });
});
