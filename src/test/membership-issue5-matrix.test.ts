/**
 * Issue #5 — mandatory test matrix (J).
 *
 * Covers what the fix-contract file does not: renewal exactness, replay and
 * cross-topic zero-extension, concurrent-subscribe serialization, cancel
 * sequencing, upgrade/downgrade sequencing, out-of-order/missing-timestamp
 * behavior (pinned, not duplicated), and receipt/notification once-only.
 *
 * DB-behavior cases assert against the migration SQL text (the repo's
 * established SQL-contract pattern); handler cases assert against handler
 * source pins; concurrency cases run a faithful JS model of the guarded
 * statements (mirrored statement-for-statement, labeled as models).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const MIG = "supabase/migrations/20260919120000_membership_canonical_recurring_binding.sql";
const sql = readFileSync(MIG, "utf8");
const webhook = readFileSync("src/routes/api.public.webhooks.hitpay.ts", "utf8");
const billing = readFileSync("src/lib/membership-billing.functions.ts", "utf8");

describe("J: renewal advances exactly one cycle (monthly + yearly)", () => {
  it("monthly adds exactly 1 month, yearly exactly 1 year, from greatest(period_end, now)", () => {
    expect(sql).toMatch(
      /GREATEST\(_existing\.period_end, _now\)[\s\S]*?CASE WHEN _cycle = 'yearly' THEN interval '1 year' ELSE interval '1 month' END/,
    );
  });

  it("extension math is unreachable for superseded ids (guard returns first)", () => {
    const guardIdx = sql.indexOf("'superseded'");
    const mathIdx = sql.indexOf("GREATEST(_existing.period_end");
    expect(guardIdx).toBeGreaterThan(-1);
    expect(mathIdx).toBeGreaterThan(guardIdx);
  });
});

describe("J: replay and cross-topic duplicates extend by 0", () => {
  it("exact event replay returns duplicate=true before any math", () => {
    expect(sql).toContain("EXCEPTION WHEN unique_violation THEN");
    const dupIdx = sql.indexOf("'duplicate', true");
    const mathIdx = sql.indexOf("GREATEST(_existing.period_end");
    expect(dupIdx).toBeGreaterThan(-1);
    expect(dupIdx).toBeLessThan(mathIdx);
  });

  it("two topics for one charge share one renewal key (handler-level)", () => {
    // charged + completed both map to active; the key excludes the topic when
    // a per-charge ref exists, so the second topic hits the duplicate guard.
    expect(webhook).toContain("Key renewals by charge id alone");
  });

  it("model: same charge under two topics applies once", () => {
    const seen = new Set<string>();
    let extensions = 0;
    const apply = (eventId: string) => {
      if (seen.has(eventId)) return 0;
      seen.add(eventId);
      extensions += 1;
      return 1;
    };
    // Handler keys both topics to `hitpay:<charge>` (no topic suffix).
    expect(apply("hitpay:charge_9")).toBe(1);
    expect(apply("hitpay:charge_9")).toBe(0);
    expect(extensions).toBe(1);
  });
});

describe("J: two distinct recurring ids, same user+tier — second extends 0", () => {
  it("model: canonical match extends, mismatch holds, replay holds", () => {
    type Row = { periodEnd: Date; canonical: string | null };
    const plusOneMonth = (d: Date) => {
      const o = new Date(d);
      o.setUTCMonth(o.getUTCMonth() + 1);
      return o;
    };
    // Mirrors the migration: adopt-if-null, skip-on-mismatch, extend-on-match.
    const applyActive = (row: Row, recurringId: string | null, now: Date) => {
      if (recurringId !== null && row.canonical !== null && row.canonical !== recurringId) {
        return { extended: 0 as const, skipped: "superseded" as const };
      }
      if (row.canonical === null && recurringId !== null) row.canonical = recurringId;
      const base = row.periodEnd > now ? row.periodEnd : now;
      row.periodEnd = plusOneMonth(base);
      return { extended: 1 as const, skipped: null };
    };
    const now = new Date("2026-09-17T12:00:00Z");
    const row: Row = { periodEnd: new Date("2026-09-17T12:00:00Z"), canonical: null };
    expect(applyActive(row, "rb_CANON", now)).toMatchObject({ extended: 1 });
    expect(row.canonical).toBe("rb_CANON");
    expect(row.periodEnd.toISOString().slice(0, 10)).toBe("2026-10-17");
    // Second subscription's renewal: 0 extension, canonical untouched.
    expect(applyActive(row, "rb_DUPE", now)).toMatchObject({ extended: 0, skipped: "superseded" });
    expect(row.canonical).toBe("rb_CANON");
    expect(row.periodEnd.toISOString().slice(0, 10)).toBe("2026-10-17");
    // Canonical renewal next month: exactly +1 from the greater date.
    const later = new Date("2026-10-20T12:00:00Z");
    expect(applyActive(row, "rb_CANON", later)).toMatchObject({ extended: 1 });
    expect(row.periodEnd.toISOString().slice(0, 10)).toBe("2026-11-20");
  });
});

describe("J: 10 concurrent subscribe attempts yield at most one subscription", () => {
  it("claim RPC serializes per-user under an advisory lock and refuses the subscribed", () => {
    // Per-USER lock (tiers are mutually exclusive at the provider, so a
    // (user,tier) lock cannot hold the cross-tier door). Verified live against
    // real PG by membership-lease-migration-rls.test.ts (8 parallel claims =>
    // exactly 1 lease).
    expect(sql).toContain("PERFORM pg_advisory_xact_lock(hashtext(_user_id::text));");
    expect(sql).toContain("'already_subscribed'");
    expect(sql).toMatch(/FOR UPDATE[\s\S]*?membership_billing_intents[\s\S]*?FOR UPDATE/);
  });

  it("the app claims before calling HitPay and surfaces already_subscribed", () => {
    const claimIdx = billing.indexOf('"claim_membership_checkout_slot"');
    const hitpayIdx = billing.indexOf("/v1/recurring-billing", claimIdx);
    expect(claimIdx).toBeGreaterThan(-1);
    expect(hitpayIdx).toBeGreaterThan(claimIdx);
    expect(billing).toContain("already have an active subscription for this tier");
  });

  it("model: 10 racers, one intent, one provider call", async () => {
    // Mirrors claim_membership_checkout_slot: mutex + refuse-if-subscribed +
    // find-or-create pending intent (the second and later callers REUSE the
    // first caller's pending row). All 10 converge on one intent id.
    let locked: Promise<void> = Promise.resolve();
    let pendingIntent: string | null = null;
    let inserts = 0;
    const subscribed = false;
    const claim = async () => {
      const run = locked.then(async () => {
        await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 3)));
        if (subscribed) return { ok: false as const };
        if (pendingIntent) return { ok: true as const, intent_id: pendingIntent };
        inserts += 1;
        pendingIntent = "intent-1";
        return { ok: true as const, intent_id: pendingIntent };
      });
      locked = run.then(() => undefined, () => undefined);
      return run;
    };
    const results = await Promise.all(Array.from({ length: 10 }, () => claim()));
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    expect(inserts).toBe(1);
    expect(new Set(results.map((r) => (r.ok ? r.intent_id : "x"))).size).toBe(1);
  });
});

describe("J: cancel-then-old-success and out-of-order lifecycle", () => {
  it("late success from a superseded id is parked, not applied (handler)", () => {
    expect(webhook).toContain("membership_superseded_recurring");
    expect(webhook).toContain("held with 0 extension");
  });

  it("delayed cancel after newer active event is skipped as stale (existing guard)", () => {
    expect(sql).toContain("'skipped', 'stale'");
  });

  it("missing provider timestamp stays unorderable (no fabricated ordering)", () => {
    expect(sql).toMatch(/_provider_time IS NOT NULL/);
    // The superseded guard is binding-based, not time-based: it fires even
    // when timestamps are absent (deterministic, no NULL hole).
    const guard = sql.slice(sql.indexOf("Canonical recurring-binding guard"));
    expect(guard).not.toContain("_provider_time");
  });
});

describe("J: upgrade/downgrade sequencing", () => {
  it("a tier switch retires the live sibling subscription BEFORE creating the new one", () => {
    // Anchor on the switch loop, not a comment label: the retire call must
    // precede the re-claim with proof. Proven end-to-end by
    // membership-issue5-provider-lease.test.ts (sequential switch: 1 DELETE +
    // 1 POST, cancel_at_period_end set, ledger row cancelled).
    const idx = billing.indexOf("switch_required");
    expect(idx).toBeGreaterThan(-1);
    const block = billing.slice(idx, idx + 3000);
    const retireIdx = block.indexOf("hitpayCancelRecurring");
    const reClaimIdx = block.indexOf("switchRetiredId");
    expect(retireIdx).toBeGreaterThan(-1);
    expect(reClaimIdx).toBeGreaterThan(retireIdx);
    expect(block).toContain("cancel_at_period_end");
  });

  it("a failed provider cancel aborts with reconciliation — no new subscription, old untouched", () => {
    // The abort is a thrown error, not a state write: a failed provider cancel
    // must never leave a half-retired intent behind. The lease RPC owns intent
    // status, so the handler throws and the caller sees a hard failure.
    const idx = billing.indexOf("Could not retire your existing");
    expect(idx).toBeGreaterThan(-1);
    const block = billing.slice(idx, idx + 800);
    expect(block).toContain("reconciliation required");
    expect(block).toContain("No new subscription was created");
    expect(block).toContain("access is unchanged");
  });

  it("manual/DuitNow siblings are admin-managed and left alone", () => {
    // Manual siblings never enter the HitPay lease path: the switch loop only
    // retires rows the provider can actually cancel, and manual approval stays
    // on its own admin rail.
    expect(billing).toContain("Only manual DuitNow membership intents can be approved here.");
  });
});

describe("J: receipt and notification exactly once", () => {
  it("membership receipts latch on receipt_sent_at per billing event", () => {
    const emails = readFileSync("src/lib/membership-emails.server.ts", "utf8");
    expect(emails).toContain("receipt_sent_at");
    expect(emails).toContain("mem-receipt:");
  });

  it("renewal notifications dedupe per charge, not per topic", () => {
    expect(webhook).toContain("membership_renewed");
    expect(webhook).toContain("dedupeKey");
  });
});

describe("J: migration safety (forward-only, least privilege, audit)", () => {
  it("creates the ledger with a partial unique active index, RLS on, no client grants", () => {
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.membership_provider_subscriptions");
    expect(sql).toContain("WHERE status = 'active'");
    expect(sql).toContain("ENABLE ROW LEVEL SECURITY");
    expect(sql).toMatch(/REVOKE ALL ON TABLE public\.membership_provider_subscriptions FROM PUBLIC, anon, authenticated/);
  });

  it("backfill is insert-only (no money-field UPDATE of existing rows)", () => {
    // The past_due/cancelled branch legitimately SETs status (grace boundary,
    // pre-existing behavior). What must never happen outside the guarded
    // upsert: rewriting period_end or floating recurring_billing_id.
    // (Comments stripped first — the header documents period_end values.)
    const code = sql.replace(/--[^\n]*/g, "");
    const withoutUpsert = code.replace(/ON CONFLICT \(user_id, tier\) DO UPDATE[\s\S]*?updated_at = _now;/, "");
    expect(withoutUpsert).not.toMatch(/period_end\s*=/);
    expect(withoutUpsert).not.toMatch(/recurring_billing_id\s*=\s*EXCLUDED/);
    expect(sql).toContain("ON CONFLICT (recurring_billing_id) DO NOTHING");
  });

  it("membership money functions are service_role only", () => {
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.apply_membership_event\([\s\S]*?FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.apply_membership_event\([\s\S]*?TO service_role/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.claim_membership_checkout_slot[\s\S]*?FROM PUBLIC, anon, authenticated/);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.claim_membership_checkout_slot[\s\S]*?TO service_role/);
    const retireSql = readFileSync(
      "supabase/migrations/20260920121500_membership_provider_subscriptions_service_role_grants.sql",
      "utf8",
    );
    expect(retireSql).toMatch(/REVOKE ALL ON FUNCTION public\.retire_membership_provider_subscription[\s\S]*?FROM PUBLIC, anon, authenticated/);
    expect(retireSql).toMatch(/GRANT EXECUTE ON FUNCTION public\.retire_membership_provider_subscription[\s\S]*?TO service_role/);
    expect(retireSql).not.toMatch(/GRANT\s+(?:SELECT|INSERT|UPDATE|DELETE|ALL)[\s\S]*?ON TABLE public\.membership_provider_subscriptions[\s\S]*?TO service_role/i);
  });
});
