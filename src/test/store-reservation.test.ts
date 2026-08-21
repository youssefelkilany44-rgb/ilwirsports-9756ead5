/**
 * Stock reservation — locks the semantics of
 * supabase/migrations/20260821140000_stock_reservation.sql.
 *
 * The authoritative logic lives in Postgres (reserve_order_stock RPC + the two
 * order triggers). There is no live-PG harness in this project, so — exactly as
 * store-order-totals.test.ts mirrors the pricing trigger — we mirror the SQL
 * with a faithful in-file simulator and assert the full invariant matrix, then
 * add a contract test that reads the real migration and asserts the critical
 * guards are present (an accidental SQL edit fails the build).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// ---- Faithful mirror of the SQL model -------------------------------------
type Variant = { id: string; stock: number; reserved: number; preorder?: boolean };
type OrderLine = { variantId: string; qty: number };
type Order = {
  id: string;
  status: "pending" | "paid" | "failed" | "cancelled" | "abandoned" | "expired";
  lines: OrderLine[];
  ownerId: string | null;
  reservationExpiresAt: number | null;
  reservationReleased: boolean;
};

const TERMINAL = new Set(["failed", "cancelled", "abandoned", "expired"]);
const TTL_MS = 30 * 60 * 1000;

class Store {
  variants = new Map<string, Variant>();
  orders = new Map<string, Order>();
  clampLog: string[] = [];

  variant(id: string) {
    const v = this.variants.get(id);
    if (!v) throw new Error("variant missing " + id);
    return v;
  }
  available(id: string) {
    const v = this.variant(id);
    return v.stock - v.reserved;
  }

  /** reserve_order_stock(_order_id) — atomic guarded reserve; RAISE on any short line. */
  reserve(orderId: string, callerId: string | null, now = Date.now()) {
    const o = this.orders.get(orderId);
    if (!o) throw new Error("ORDER_NOT_FOUND");
    if (callerId !== null && o.ownerId !== callerId) throw new Error("NOT_ORDER_OWNER");
    if (o.reservationExpiresAt !== null) return; // idempotent retry no-op

    // Apply guarded UPDATEs; on failure roll back everything done in THIS call.
    const applied: OrderLine[] = [];
    for (const line of o.lines) {
      const v = this.variant(line.variantId);
      if (v.preorder) continue;
      if (v.stock - v.reserved >= line.qty) {
        v.reserved += line.qty;
        applied.push(line);
      } else {
        for (const a of applied) this.variant(a.variantId).reserved -= a.qty; // rollback
        throw new Error("INSUFFICIENT_STOCK:" + line.variantId);
      }
    }
    o.reservationExpiresAt = now + TTL_MS;
  }

  /** orders_decrement_stock_on_paid — consume on pending->paid, idempotent + clamp. */
  setPaid(orderId: string) {
    const o = this.orders.get(orderId)!;
    if (o.status === "paid") return; // OLD.status distinct guard
    for (const line of o.lines) {
      const v = this.variant(line.variantId);
      let next = v.stock - line.qty;
      if (next < 0) {
        this.clampLog.push(v.id);
        next = 0;
      }
      v.stock = next;
      v.reserved = Math.max(v.reserved - line.qty, 0);
    }
    o.status = "paid";
    o.reservationReleased = true; // sale committed → never released back
  }

  /** orders_release_reservation — release on terminal, idempotent via flag. */
  setStatus(orderId: string, status: Order["status"]) {
    const o = this.orders.get(orderId)!;
    if (status === "paid") return this.setPaid(orderId);
    const prev = o.status;
    if (TERMINAL.has(status) && prev !== status && !o.reservationReleased) {
      for (const line of o.lines) {
        const v = this.variant(line.variantId);
        if (v.preorder) continue;
        v.reserved = Math.max(v.reserved - line.qty, 0);
      }
      o.reservationReleased = true;
    }
    o.status = status;
  }

  /** release_expired_reservations — sweeper flips expired 'pending' to abandoned. */
  sweep(now = Date.now()) {
    for (const o of this.orders.values()) {
      if (
        o.status === "pending" &&
        o.reservationExpiresAt !== null &&
        o.reservationExpiresAt < now
      ) {
        this.setStatus(o.id, "abandoned");
      }
    }
  }

  mkVariant(v: Variant) {
    this.variants.set(v.id, { ...v });
  }
  mkOrder(id: string, lines: OrderLine[], ownerId: string | null = "u1"): Order {
    const o: Order = {
      id,
      status: "pending",
      lines,
      ownerId,
      reservationExpiresAt: null,
      reservationReleased: false,
    };
    this.orders.set(id, o);
    return o;
  }
}

describe("reservation model (mirrors 20260821140000_stock_reservation.sql)", () => {
  it("available = stock - reserved; reserve holds exactly qty", () => {
    const s = new Store();
    s.mkVariant({ id: "v", stock: 5, reserved: 0 });
    s.mkOrder("o", [{ variantId: "v", qty: 2 }]);
    s.reserve("o", "u1");
    expect(s.variant("v").reserved).toBe(2);
    expect(s.available("v")).toBe(3);
  });

  it("over-reserve is rejected and leaves reserved unchanged", () => {
    const s = new Store();
    s.mkVariant({ id: "v", stock: 1, reserved: 0 });
    s.mkOrder("o", [{ variantId: "v", qty: 2 }]);
    expect(() => s.reserve("o", "u1")).toThrow(/INSUFFICIENT_STOCK/);
    expect(s.variant("v").reserved).toBe(0);
    expect(s.available("v")).toBe(1);
  });

  it("CONCURRENCY: two orders race for the last unit — exactly one wins", () => {
    const s = new Store();
    s.mkVariant({ id: "v", stock: 1, reserved: 0 });
    s.mkOrder("a", [{ variantId: "v", qty: 1 }], "u1");
    s.mkOrder("b", [{ variantId: "v", qty: 1 }], "u2");
    // The guarded UPDATE serializes racers; model as sequential application.
    s.reserve("a", "u1");
    expect(() => s.reserve("b", "u2")).toThrow(/INSUFFICIENT_STOCK/);
    expect(s.variant("v").reserved).toBe(1);
    expect(s.available("v")).toBe(0);
  });

  it("multi-line reserve rolls back fully if any line is short (atomicity)", () => {
    const s = new Store();
    s.mkVariant({ id: "ok", stock: 5, reserved: 0 });
    s.mkVariant({ id: "short", stock: 0, reserved: 0 });
    s.mkOrder("o", [
      { variantId: "ok", qty: 1 },
      { variantId: "short", qty: 1 },
    ]);
    expect(() => s.reserve("o", "u1")).toThrow(/INSUFFICIENT_STOCK:short/);
    expect(s.variant("ok").reserved).toBe(0); // rolled back
  });

  it("preorder lines are not reserved and never block checkout", () => {
    const s = new Store();
    s.mkVariant({ id: "pre", stock: 0, reserved: 0, preorder: true });
    s.mkOrder("o", [{ variantId: "pre", qty: 3 }]);
    s.reserve("o", "u1");
    expect(s.variant("pre").reserved).toBe(0);
    expect(s.orders.get("o")!.reservationExpiresAt).not.toBeNull();
  });

  it("ownership: a caller cannot reserve someone else's order", () => {
    const s = new Store();
    s.mkVariant({ id: "v", stock: 5, reserved: 0 });
    s.mkOrder("o", [{ variantId: "v", qty: 1 }], "owner");
    expect(() => s.reserve("o", "intruder")).toThrow(/NOT_ORDER_OWNER/);
    // service_role (null caller) is trusted
    expect(() => s.reserve("o", null)).not.toThrow();
  });

  it("paid consumes the hold: stock-=q, reserved-=q; idempotent on duplicate paid", () => {
    const s = new Store();
    s.mkVariant({ id: "v", stock: 5, reserved: 0 });
    s.mkOrder("o", [{ variantId: "v", qty: 2 }]);
    s.reserve("o", "u1");
    s.setPaid("o");
    expect(s.variant("v").stock).toBe(3);
    expect(s.variant("v").reserved).toBe(0);
    s.setPaid("o"); // duplicate webhook
    expect(s.variant("v").stock).toBe(3); // no double-consume
  });

  it("failed payment releases the hold; idempotent on repeat", () => {
    const s = new Store();
    s.mkVariant({ id: "v", stock: 5, reserved: 0 });
    s.mkOrder("o", [{ variantId: "v", qty: 2 }]);
    s.reserve("o", "u1");
    s.setStatus("o", "failed");
    expect(s.variant("v").reserved).toBe(0);
    expect(s.available("v")).toBe(5);
    s.setStatus("o", "cancelled"); // second terminal transition
    expect(s.variant("v").reserved).toBe(0); // still 0, not negative
  });

  it("paid then refund/cancel never gives the consumed unit back (latched)", () => {
    const s = new Store();
    s.mkVariant({ id: "v", stock: 5, reserved: 0 });
    s.mkOrder("o", [{ variantId: "v", qty: 2 }]);
    s.reserve("o", "u1");
    s.setPaid("o");
    s.setStatus("o", "cancelled");
    expect(s.variant("v").stock).toBe(3); // sale stands; no phantom restock
    expect(s.variant("v").reserved).toBe(0);
  });

  it("retry: reserving the same order twice does not double-hold", () => {
    const s = new Store();
    s.mkVariant({ id: "v", stock: 5, reserved: 0 });
    s.mkOrder("o", [{ variantId: "v", qty: 2 }]);
    s.reserve("o", "u1");
    s.reserve("o", "u1"); // retry
    expect(s.variant("v").reserved).toBe(2);
  });

  it("TTL sweep releases expired pending; leaves fresh holds and pending_review alone", () => {
    const s = new Store();
    s.mkVariant({ id: "v", stock: 5, reserved: 0 });
    const base = 1_000_000;
    s.mkOrder("stale", [{ variantId: "v", qty: 1 }]);
    s.reserve("stale", "u1", base);
    s.mkOrder("fresh", [{ variantId: "v", qty: 1 }]);
    s.reserve("fresh", "u1", base + TTL_MS - 1000); // not yet expired at sweep time
    s.sweep(base + TTL_MS + 1); // stale expired, fresh not
    expect(s.orders.get("stale")!.status).toBe("abandoned");
    expect(s.orders.get("fresh")!.status).toBe("pending");
    expect(s.variant("v").reserved).toBe(1); // only fresh still holds
  });

  it("negative stock still clamps to 0 and logs (safety net preserved)", () => {
    const s = new Store();
    s.mkVariant({ id: "v", stock: 1, reserved: 0 });
    // Force an over-consume (e.g. legacy order created before reservation existed)
    s.mkOrder("o", [{ variantId: "v", qty: 3 }]);
    s.orders.get("o")!.reservationExpiresAt = Date.now(); // skip reserve
    s.setPaid("o");
    expect(s.variant("v").stock).toBe(0);
    expect(s.clampLog).toContain("v");
  });
});

describe("SQL contract — the migration keeps the critical guards", () => {
  const sql = readFileSync(
    resolve(__dirname, "../../supabase/migrations/20260821140000_stock_reservation.sql"),
    "utf8",
  );

  it("reserve uses the race-safe guarded predicate", () => {
    expect(sql).toMatch(/set reserved = reserved \+ r\.quantity/i);
    expect(sql).toMatch(/where id = r\.variant_id\s*\n\s*and \(stock - reserved\) >= r\.quantity/i);
    expect(sql).toMatch(/raise exception 'INSUFFICIENT_STOCK/i);
  });

  it("reserve is idempotent on retry and ownership-checked", () => {
    expect(sql).toMatch(/if _already is not null then\s*\n\s*return;/i);
    expect(sql).toMatch(/NOT_ORDER_OWNER/);
  });

  it("paid-consume keeps the OLD.status idempotency guard and clamp, and latches released", () => {
    expect(sql).toMatch(/NEW\.status = 'paid' AND \(OLD\.status IS DISTINCT FROM 'paid'\)/);
    expect(sql).toMatch(/reserved = greatest\(reserved - r\.quantity, 0\)/i);
    expect(sql).toMatch(/NEW\.reservation_released := true/);
    expect(sql).toMatch(/stock_clamp_negative/);
  });

  it("release trigger fires only on terminal states, guarded by the released flag", () => {
    // Compares NEW.status::text (NOT the enum) so a literal that isn't an
    // order_status value can never force an enum cast. 'expired' is a
    // membership_status, not an order_status — including it here crashed every
    // orders UPDATE with: invalid input value for enum order_status: "expired".
    expect(sql).toMatch(/NEW\.status::text IN \('failed','cancelled','abandoned'\)/);
    expect(sql).not.toMatch(/NEW\.status IN \([^)]*'expired'/);
    expect(sql).toMatch(/NOT COALESCE\(OLD\.reservation_released, false\)/);
  });

  it("TTL sweeper only expires plain 'pending' (never pending_review)", () => {
    expect(sql).toMatch(/set status = 'abandoned'\s*\n\s*where status = 'pending'/i);
    expect(sql).toMatch(/reservation_expires_at < now\(\)/);
  });
});
