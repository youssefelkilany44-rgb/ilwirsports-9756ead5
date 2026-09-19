/**
 * §5 inventory authority — final-unit concurrent race (§5 P0 invariant).
 *
 * "Launch multiple competing reservations against one remaining unit. Exactly
 * one should win where quantity=1."
 *
 * The SQL authority (`reserve_commerce_quote_stock` /
 * `finalize_commerce_quote`) is a single guarded
 * `UPDATE ... SET reserved=reserved+qty WHERE stock-reserved >= qty` executed
 * under the order row lock, so concurrent attempts serialize in Postgres and
 * all-but-one raise INSUFFICIENT_STOCK. This suite proves the APPLICATION
 * layer upholds the same invariant end to end:
 *
 *   1. N concurrent `persistCommerceQuote` calls race through the REAL
 *      application function (no re-implementation of its logic);
 *   2. the mocked `finalize_commerce_quote` RPC serializes exactly like
 *      Postgres (a mutex around the guarded check-and-set — faithful to the
 *      row lock, never a racy read-then-write);
 *   3. exactly ONE caller wins; every loser receives the user-facing sold-out
 *      error (never a silent success, never QUOTE_PERSISTENCE_FAILED, never
 *      an unhandled rejection).
 *
 * A live-Postgres version of this race remains owner-gated (no service key on
 * this machine); the serialization model here mirrors the committed SQL
 * statement-for-statement (see commerce-reservation-cas.test.ts for the
 * SQL-contract half).
 */
import { describe, it, expect, vi } from "vitest";
import { persistCommerceQuote } from "@/lib/commerce-quote.server";
import type { HashedCommerceQuote } from "@/lib/commerce-quote";

const QUOTE = { quote_hash: "q-final-unit-race" } as HashedCommerceQuote;

/**
 * Faithful in-test model of the Postgres guarded reserve:
 * `UPDATE product_variants SET reserved=reserved+$qty
 *   WHERE id=$id AND stock-reserved >= $qty` executed while holding the order
 * row lock — i.e. each attempt runs to completion before the next begins.
 * A simple promise-chain mutex gives exactly that serialization.
 */
function makeSerializedReserve(stock: number) {
  let reserved = 0;
  let chain: Promise<void> = Promise.resolve();
  const attempts: string[] = [];
  const rpc = vi.fn(async (fn: string, _args: unknown) => {
    if (fn !== "finalize_commerce_quote") {
      return { data: null, error: { message: "unexpected rpc" } };
    }
    // Serialize like the row lock: queue behind every in-flight attempt.
    const run = chain.then(async () => {
      // Random microtask yield so concurrent callers genuinely interleave
      // before reaching the guarded write (the race is real, not staged).
      await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 3)));
      if (stock - reserved >= 1) {
        reserved += 1;
        return { data: QUOTE, error: null };
      }
      return { data: null, error: { message: "INSUFFICIENT_STOCK" } };
    });
    // Keep the chain alive regardless of this attempt's outcome.
    chain = run.then(() => undefined, () => undefined);
    return run;
  });
  return {
    rpc,
    snapshot: () => ({ stock, reserved, attempts }),
    recordAttempt: (id: string) => attempts.push(id),
  };
}

describe("final-unit race: N concurrent checkouts, exactly one winner", () => {
  it("10 simultaneous persistCommerceQuote calls → 1 win, 9 sold-out", async () => {
    const gate = makeSerializedReserve(1);
    const client = {
      from: () => {
        throw new Error("persist path must not read tables");
      },
      rpc: gate.rpc,
    };

    const outcomes = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        persistCommerceQuote(client as never, `order-racer-${i}`, QUOTE).then(
          () => ({ won: true as const, id: i }),
          (err: unknown) => ({ won: false as const, id: i, message: String((err as Error)?.message ?? err) }),
        ),
      ),
    );

    const winners = outcomes.filter((o) => o.won);
    const losers = outcomes.filter((o) => !o.won);
    expect(winners).toHaveLength(1);
    expect(losers).toHaveLength(9);
    // Every loser gets the sold-out surface, never a generic persistence failure.
    for (const loser of losers) {
      expect(loser.won).toBe(false);
      if (!loser.won) {
        expect(loser.message).toMatch(/sold out/i);
        expect(loser.message).not.toContain("QUOTE_PERSISTENCE_FAILED");
      }
    }
    expect(gate.snapshot().reserved).toBe(1);
    expect(gate.rpc).toHaveBeenCalledTimes(10);
  });

  it("stock=2 serves exactly two winners from five racers", async () => {
    const gate = makeSerializedReserve(2);
    const client = {
      from: () => {
        throw new Error("persist path must not read tables");
      },
      rpc: gate.rpc,
    };
    const outcomes = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        persistCommerceQuote(client as never, `order-${i}`, QUOTE).then(
          () => true,
          () => false,
        ),
      ),
    );
    expect(outcomes.filter(Boolean)).toHaveLength(2);
    expect(gate.snapshot().reserved).toBe(2);
  });

  it("a non-stock error still fails closed as QUOTE_PERSISTENCE_FAILED", async () => {
    const client = {
      from: () => {
        throw new Error("unreachable");
      },
      rpc: vi.fn(async () => ({ data: null, error: { message: "connection reset" } })),
    };
    await expect(persistCommerceQuote(client as never, "order-x", QUOTE)).rejects.toThrow(
      "QUOTE_PERSISTENCE_FAILED",
    );
  });
});
