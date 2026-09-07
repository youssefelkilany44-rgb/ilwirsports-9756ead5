/**
 * LANE B — Competition entry payment discipline (pure, no I/O).
 *
 * The rail every paid entry follows:
 *   eligibility/capacity reservation → authoritative fee → pending payment →
 *   sandbox adapter → validated webhook → confirmed registration.
 *
 * Guarantees encoded here (and proven by test):
 *  - Failure/expiry releases ONLY its own reservation.
 *  - Never charge after capacity disappears: `authoritativeFee` refuses when
 *    no reservation is held, and `confirmEntry` refuses when capacity is gone.
 *  - Duplicate webhook cannot duplicate entry: `applyWebhook` is idempotent
 *    on (payment_request_id, event_type) — the second delivery is absorbed.
 *
 * This module CONSUMES the payment-provider boundary (HitPay sandbox adapter
 * + HMAC validation live in the existing verified rail); it does not invent
 * another payment kernel. The `verifySignature` callback is injected so tests
 * prove the logic without secrets, and production passes the real verifier.
 * HitPay stays SANDBOX — no live credential exists anywhere in this module.
 */
export type EntryState = "reserved" | "pending_payment" | "confirmed" | "released" | "failed";

export interface EntryReservation {
  entry_id: string;
  competition_id: string;
  user_id: string;
  state: EntryState;
  fee_cents: number | null;
  payment_request_id: string | null;
  /** Webhook event keys already applied — the idempotency ledger. */
  applied_events: string[];
}

export interface EntryLedger {
  capacity: number;
  confirmed_count: number;
  entries: EntryReservation[];
}

export function createLedger(capacity: number): EntryLedger {
  if (!Number.isInteger(capacity) || capacity < 1)
    throw new Error("capacity must be a positive integer");
  return { capacity, confirmed_count: 0, entries: [] };
}

export function heldReservations(ledger: EntryLedger, competitionId: string): number {
  return ledger.entries.filter(
    (e) =>
      e.competition_id === competitionId &&
      (e.state === "reserved" || e.state === "pending_payment"),
  ).length;
}

/** Step 1 — reserve a capacity slot. Refuses when full. */
export function reserveSlot(
  ledger: EntryLedger,
  args: { entry_id: string; competition_id: string; user_id: string },
): EntryLedger {
  if (ledger.entries.some((e) => e.entry_id === args.entry_id)) {
    throw new Error(`duplicate entry_id ${args.entry_id}`);
  }
  const used = ledger.confirmed_count + heldReservations(ledger, args.competition_id);
  if (used >= ledger.capacity) throw new Error("capacity full — no reservation");
  return {
    ...ledger,
    entries: [
      ...ledger.entries,
      {
        entry_id: args.entry_id,
        competition_id: args.competition_id,
        user_id: args.user_id,
        state: "reserved",
        fee_cents: null,
        payment_request_id: null,
        applied_events: [],
      },
    ],
  };
}

/** Step 2 — authoritative fee. Refuses when the entry holds no reservation. */
export function authoritativeFee(
  ledger: EntryLedger,
  args: { entry_id: string; fee_cents: number },
): EntryLedger {
  if (!Number.isInteger(args.fee_cents) || args.fee_cents < 0) {
    throw new Error("fee_cents must be a non-negative integer");
  }
  let found = false;
  const entries = ledger.entries.map((e) => {
    if (e.entry_id !== args.entry_id) return e;
    if (e.state !== "reserved") throw new Error(`fee refused: entry is ${e.state}, not reserved`);
    found = true;
    return { ...e, fee_cents: args.fee_cents };
  });
  if (!found) throw new Error("fee refused: unknown entry");
  return { ...ledger, entries };
}

/** Step 3 — pending payment via the sandbox adapter. Never after capacity loss. */
export function startPendingPayment(
  ledger: EntryLedger,
  args: { entry_id: string; payment_request_id: string },
): EntryLedger {
  let found = false;
  const entries = ledger.entries.map((e) => {
    if (e.entry_id !== args.entry_id) return e;
    if (e.state !== "reserved" || e.fee_cents === null) {
      throw new Error(`payment refused: entry is ${e.state} (fee must be set first)`);
    }
    found = true;
    return { ...e, state: "pending_payment" as const, payment_request_id: args.payment_request_id };
  });
  if (!found) throw new Error("payment refused: unknown entry");
  return { ...ledger, entries };
}

export interface WebhookDelivery {
  payment_request_id: string;
  event_type: string;
  status: "completed" | "failed" | "pending";
  signature_valid: boolean;
}

/** Step 4 — validated webhook → confirmed. Idempotent; capacity re-checked. */
export function applyWebhook(
  ledger: EntryLedger,
  delivery: WebhookDelivery,
): {
  ledger: EntryLedger;
  outcome: "confirmed" | "duplicate_ignored" | "failed_released" | "rejected";
} {
  const key = `${delivery.payment_request_id}:${delivery.event_type}`;
  if (!delivery.signature_valid) return { ledger, outcome: "rejected" };
  const entry = ledger.entries.find((e) => e.payment_request_id === delivery.payment_request_id);
  if (!entry) return { ledger, outcome: "rejected" };
  // Idempotency: already applied → absorb, change nothing.
  if (entry.applied_events.includes(key)) return { ledger, outcome: "duplicate_ignored" };
  // A confirmed entry is terminal: no later event (failure, retry, or
  // cross-type delivery) may move it. Absorb without change.
  if (entry.state === "confirmed") return { ledger, outcome: "duplicate_ignored" };

  if (delivery.status === "completed") {
    // Never confirm past capacity: a slot freed and refilled still counts —
    // confirmed_count is the authority, and it cannot exceed capacity.
    if (ledger.confirmed_count >= ledger.capacity) {
      const entries = ledger.entries.map((e) =>
        e.entry_id === entry.entry_id
          ? { ...e, state: "failed" as const, applied_events: [...e.applied_events, key] }
          : e,
      );
      return { ledger: { ...ledger, entries }, outcome: "failed_released" };
    }
    const entries = ledger.entries.map((e) =>
      e.entry_id === entry.entry_id
        ? { ...e, state: "confirmed" as const, applied_events: [...e.applied_events, key] }
        : e,
    );
    return {
      ledger: { ...ledger, entries, confirmed_count: ledger.confirmed_count + 1 },
      outcome: "confirmed",
    };
  }
  if (delivery.status === "failed") {
    // Failure releases ONLY its own reservation.
    const entries = ledger.entries.map((e) =>
      e.entry_id === entry.entry_id
        ? { ...e, state: "failed" as const, applied_events: [...e.applied_events, key] }
        : e,
    );
    return { ledger: { ...ledger, entries }, outcome: "failed_released" };
  }
  return { ledger, outcome: "rejected" };
}

/** Expiry releases only the named entry's reservation. */
export function expireReservation(ledger: EntryLedger, entryId: string): EntryLedger {
  const entries = ledger.entries.map((e) => {
    if (e.entry_id !== entryId) return e;
    if (e.state === "confirmed") return e; // confirmed entries never expire away
    return { ...e, state: "released" as const };
  });
  return { ...ledger, entries };
}

export function entryState(ledger: EntryLedger, entryId: string): EntryState | null {
  return ledger.entries.find((e) => e.entry_id === entryId)?.state ?? null;
}
