/**
 * A paid competition must be payable.
 *
 * Both registration screens promised "You'll be redirected to HitPay after
 * submitting" and then navigated to the competition page instead. The entry was
 * written `pending_payment`, no order and no payment request existed, and the
 * captain had no way to pay — the entry stayed pending forever. Flex entry had
 * done this correctly the whole time; league and tournament entry had the copy
 * without the code.
 *
 * These tests pin the two halves of the contract: the checkout call itself, and
 * the server-owned `order_entitlements` binding the webhook settles the entry
 * from (P1-1: `orders.notes` is customer-controlled display text, never
 * fulfilment authority). The last block is a ratchet on the screens, because
 * the defect was never in a helper — it was a submit handler that simply did
 * not call one.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// The HitPay runtime resolver (C2-05) imports the service-role client at load. That client throws when
// SUPABASE_SERVICE_ROLE_KEY is absent, which is the case on a developer PC. This double answers the
// runtime RPCs as "not deployed", so the resolver falls back to the sandbox env keys these tests pin.
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: async () => ({ data: null, error: { code: "PGRST202", message: "not deployed in this test" } }),
  },
}));
import {
  startEntryCheckout,
  parseEntryTag,
  entryTag,
  appOrigin,
  ENTRY_TAG_LEAGUE,
  ENTRY_TAG_TOURNAMENT,
} from "@/lib/entry-checkout.server";

function makeAdmin(overrides: { orderId?: string; orderError?: string } = {}) {
  const inserts: Record<string, any[]> = {};
  const admin = {
    from(table: string) {
      inserts[table] ??= [];
      return {
        insert(row: any) {
          inserts[table].push(row);
          return {
            select() {
              return {
                single: async () =>
                  overrides.orderError
                    ? { data: null, error: { message: overrides.orderError } }
                    : { data: { id: overrides.orderId ?? "order-1" }, error: null },
              };
            },
          };
        },
      };
    },
    _inserts: inserts,
  };
  return admin as any;
}

const BASE = {
  userId: "user-1",
  customerEmail: "  Captain@Example.COM ",
  amountCents: 5000,
  currency: "myr",
  notesTag: "league_entry:team-1",
  name: "League Entry · KL Futsal · Team A",
  redirectPath: "/leagues/l1?entry_paid=team-1",
  auditAction: "league_entry_checkout_started",
};

describe("startEntryCheckout", () => {
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.HITPAY_API_KEY = "test-key";
    // Entry checkout now resolves credentials the way the Store does, and the
    // Store requires a webhook salt as well as an API key. That is deliberate:
    // an entry paid through a provider whose webhook cannot be verified is a
    // customer whose money is taken and whose place in the competition is never
    // confirmed. Refusing before the payment page is the only safe answer.
    process.env.HITPAY_SALT = "test-salt";
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
    process.env.HITPAY_API_KEY = "test-key";
    process.env.HITPAY_SALT = "test-salt";
    vi.restoreAllMocks();
  });

  it("creates the order, calls HitPay, and returns the payment url", async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: "pr-9", url: "https://pay.test/pr-9" }),
    })) as any;

    const admin = makeAdmin();
    const res = await startEntryCheckout(admin, BASE);

    expect(res.url).toBe("https://pay.test/pr-9");
    expect(res.order_id).toBe("order-1");
    expect(res.payment_request_id).toBe("pr-9");
  });

  it("writes the entry tag into orders.notes as display text (not authority)", async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: "pr-9", url: "https://pay.test/pr-9" }),
    })) as any;

    const admin = makeAdmin();
    await startEntryCheckout(admin, BASE);

    expect(admin._inserts.orders[0].notes).toBe("league_entry:team-1");
    expect(admin._inserts.orders[0].total_cents).toBe(5000);
    expect(admin._inserts.orders[0].currency).toBe("MYR");
  });

  it("records a pending payment row and an audit log", async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: "pr-9", url: "https://pay.test/pr-9" }),
    })) as any;

    const admin = makeAdmin();
    await startEntryCheckout(admin, BASE);

    expect(admin._inserts.payments[0]).toMatchObject({
      provider: "hitpay",
      status: "pending",
      provider_ref: "pr-9",
      amount_cents: 5000,
    });
    expect(admin._inserts.payment_audit_logs[0].action).toBe("league_entry_checkout_started");
  });

  it("normalises the payer email and formats the amount as major units", async () => {
    const fetchSpy = vi.fn(async (_url: any, _init: any) => ({
      ok: true,
      status: 200,
      text: async () => JSON.stringify({ id: "pr-9", url: "https://pay.test/pr-9" }),
    }));
    globalThis.fetch = fetchSpy as any;

    await startEntryCheckout(makeAdmin(), BASE);

    const body = String((fetchSpy.mock.calls[0]![1] as any).body);
    expect(body).toContain("email=captain%40example.com");
    expect(body).toContain("amount=50.00");
    expect(body).toContain("reference_number=order-1");
  });

  it("refuses a free entry rather than creating a zero-value order", async () => {
    await expect(startEntryCheckout(makeAdmin(), { ...BASE, amountCents: 0 })).rejects.toThrow(
      "entry_is_free",
    );
  });

  it("refuses when HitPay has no API key", async () => {
    delete process.env.HITPAY_API_KEY;
    // The message names the variables an operator must set, and never a value.
    await expect(startEntryCheckout(makeAdmin(), BASE)).rejects.toThrow(/HITPAY_SANDBOX_API_KEY/);
  });

  it("refuses when HitPay has no webhook salt, before any money is requested", async () => {
    // The tightening above, pinned. Without a salt every delivery for this
    // payment is rejected or 500s, so the entry can never be confirmed — the
    // outage shape this app has already lived through once.
    delete process.env.HITPAY_SALT;
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as any;
    await expect(startEntryCheckout(makeAdmin(), BASE)).rejects.toThrow(/HITPAY_SANDBOX_SALT/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("refuses without a payer email, which HitPay would reject anyway", async () => {
    await expect(
      startEntryCheckout(makeAdmin(), { ...BASE, customerEmail: "   " }),
    ).rejects.toThrow(/email required/i);
  });

  it("surfaces a HitPay failure instead of returning an undefined url", async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 422,
      text: async () => JSON.stringify({ message: "payment method not provisioned" }),
    })) as any;

    await expect(startEntryCheckout(makeAdmin(), BASE)).rejects.toThrow(
      "payment method not provisioned",
    );
  });

  it("does not create a payment row when the provider call fails", async () => {
    globalThis.fetch = vi.fn(async () => ({
      ok: false,
      status: 500,
      text: async () => "boom",
    })) as any;

    const admin = makeAdmin();
    await expect(startEntryCheckout(admin, BASE)).rejects.toThrow();
    // A stray pending order reconciles to nothing; a payment with no order is
    // money that cannot be matched back to an entry.
    expect(admin._inserts.payments ?? []).toHaveLength(0);
  });

  it("stops if the order cannot be written, before contacting the provider", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as any;

    await expect(
      startEntryCheckout(makeAdmin({ orderError: "db down" }), BASE),
    ).rejects.toThrow("db down");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("entry tags", () => {
  it("round-trips both competition kinds", () => {
    expect(parseEntryTag(entryTag(ENTRY_TAG_LEAGUE, "abc"))).toEqual({
      kind: "league_entry",
      entityId: "abc",
    });
    expect(parseEntryTag(entryTag(ENTRY_TAG_TOURNAMENT, "xyz"))).toEqual({
      kind: "tournament_entry",
      entityId: "xyz",
    });
  });

  it("ignores an ordinary store order, so it is never mistaken for an entry", () => {
    expect(parseEntryTag(null)).toBeNull();
    expect(parseEntryTag("")).toBeNull();
    expect(parseEntryTag("just some notes")).toBeNull();
    expect(parseEntryTag("cart checkout")).toBeNull();
  });

  it("ignores the flex tag, which has its own three-part shape and handler", () => {
    expect(parseEntryTag("flex_entry:season-1:A")).toBeNull();
  });

  it("rejects an unknown kind and an empty id", () => {
    expect(parseEntryTag("club_entry:abc")).toBeNull();
    expect(parseEntryTag("league_entry:")).toBeNull();
  });
});

describe("appOrigin", () => {
  const prev = process.env.PUBLIC_APP_ORIGIN;
  afterEach(() => {
    if (prev === undefined) delete process.env.PUBLIC_APP_ORIGIN;
    else process.env.PUBLIC_APP_ORIGIN = prev;
  });

  it("strips a trailing slash so paths do not double up", () => {
    process.env.PUBLIC_APP_ORIGIN = "https://staging.example.com/";
    expect(appOrigin()).toBe("https://staging.example.com");
  });

  it("falls back to production rather than building a relative webhook url", () => {
    delete process.env.PUBLIC_APP_ORIGIN;
    expect(appOrigin()).toBe("https://ilwirsports.app");
  });
});

describe("ratchet: the paid rail actually starts a payment", () => {
  const screens: [string, string][] = [
    ["src/routes/leagues.$leagueId.register.$seasonId.tsx", "startLeagueTeamCheckout"],
    ["src/routes/tournaments.$tournamentId_.register.tsx", "startTournamentEntryCheckout"],
  ];

  it.each(screens)("%s calls %s on the hitpay rail", (file, fn) => {
    const src = readFileSync(resolve(process.cwd(), file), "utf8");
    expect(src).toContain(fn);
    // The promise the screen makes to the payer.
    expect(src).toMatch(/redirected to HitPay/i);
    // And the code that keeps it.
    expect(src).toMatch(/window\.location\.href\s*=/);
  });

  it("the webhook settles both entry kinds from the server-owned binding", () => {
    const src = readFileSync(
      resolve(process.cwd(), "src/routes/api.public.webhooks.hitpay.ts"),
      "utf8",
    );
    // P1-1: notes are customer-controlled display text; the webhook NEVER
    // parses them for authority. The only competition handle is the
    // order_entitlements claim RPC.
    expect(src).toContain("fulfil_order_entitlement");
    expect(src).not.toContain("parseEntryTag(");
    expect(src).not.toContain('startsWith("flex_entry:")');
    expect(src).toContain("league_teams");
    expect(src).toContain("tournament_registrations");
  });

  it("the webhook scopes each confirmation to the payer", () => {
    const src = readFileSync(
      resolve(process.cwd(), "src/routes/api.public.webhooks.hitpay.ts"),
      "utf8",
    );
    // A binding alone must never be enough to confirm someone else's entry:
    // the binding payer is matched against the paid order's payer, and the
    // confirm UPDATE is additionally scoped to the owner/captain.
    expect(src).toMatch(/payer !== bindingUser/);
    expect(src).toMatch(/\.eq\("captain_user_id", payer\)/);
    expect(src).toMatch(/\.eq\("user_id", payer\)/);
  });
});
