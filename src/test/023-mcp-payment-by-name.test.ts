/* eslint-disable @typescript-eslint/no-explicit-any -- the test fakes model an untyped Supabase client and the tool results are read as JSON */
/**
 * 023 T18 (FR-017, SC-7): payment-by-name and the 10-minute receipt link.
 *
 * The REAL session-payment-ops and session-host-ops guards run here. The database is a small in-memory
 * client. Rules under test: a name resolves to exactly one participant of THAT session; an ambiguous name
 * lists display names only; a receipt link is host or admin only, lasts 600 seconds, is audited before it
 * is returned, and is refused when the audit cannot be written; no phone, email or payment reference is
 * ever in an output.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import hostFindPayment from "@/lib/mcp/tools/host-find-payment";
import hostGetPaymentReceipt from "@/lib/mcp/tools/host-get-payment-receipt";
import hostListPayments from "@/lib/mcp/tools/host-list-payments";

const H = vi.hoisted(() => ({
  db: {} as Record<string, any[]>,
  clientFor: (_key: string, _opts: unknown): any => ({}),
  signedCalls: [] as Array<{ bucket: string; path: string; ttl: number }>,
  failAudit: false,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, key: string, opts: any) => H.clientFor(key, opts),
}));

const HOST = "00000000-0000-4000-8000-000000000001";
const ADMIN = "00000000-0000-4000-8000-000000000002";
const STRANGER = "00000000-0000-4000-8000-000000000003";
const PAYER_A = "00000000-0000-4000-8000-0000000000a1";
const SITI_1 = "00000000-0000-4000-8000-0000000000c1";
const SITI_2 = "00000000-0000-4000-8000-0000000000c2";
const SESSION = "11111111-1111-4111-8111-111111111111";
const PAY_A = "55555555-5555-4555-8555-555555555551";
const PAY_SITI = "55555555-5555-4555-8555-555555555552";
const RECEIPT_PATH = `${SESSION}/${PAYER_A}/receipt-secret-ref-778899.jpg`;

function seed(): Record<string, any[]> {
  return {
    sessions: [
      {
        id: SESSION,
        host_id: HOST,
        title: "Futsal Night",
        fee_cents: 2500,
        currency: "MYR",
        status: "upcoming",
        start_at: "2099-01-01T19:00:00+08:00",
        slug: "futsal-night",
      },
    ],
    session_participants: [
      { session_id: SESSION, user_id: PAYER_A, status: "joined" },
      { session_id: SESSION, user_id: SITI_1, status: "joined" },
      { session_id: SESSION, user_id: SITI_2, status: "joined" },
    ],
    profiles: [
      {
        id: PAYER_A,
        display_name: "Ahmad",
        phone: "+60123456789",
        email: "ahmad@example.com",
        username: "ahmad",
      },
      {
        id: SITI_1,
        display_name: "Siti",
        phone: "+60111111111",
        email: "siti1@example.com",
        username: "siti1",
      },
      {
        id: SITI_2,
        display_name: "Siti",
        phone: "+60122222222",
        email: "siti2@example.com",
        username: "siti2",
      },
    ],
    participant_payments: [
      {
        id: PAY_A,
        session_id: SESSION,
        user_id: PAYER_A,
        method: "receipt",
        status: "pending",
        receipt_path: RECEIPT_PATH,
        receipt_url: "https://storage.example/raw-receipt.jpg",
        receipt_ocr_status: "done",
        receipt_flags: { amount_mismatch: false, suspicious: false },
        manual_review_status: "needs_review",
        rejection_reason: null,
        created_at: "2099-01-01T10:00:00Z",
        approved_at: null,
      },
      {
        id: PAY_SITI,
        session_id: SESSION,
        user_id: SITI_1,
        method: "pay_at_venue",
        status: "approved",
        receipt_path: null,
        receipt_url: null,
        receipt_ocr_status: null,
        receipt_flags: null,
        manual_review_status: "none",
        rejection_reason: null,
        created_at: "2099-01-01T11:00:00Z",
        approved_at: "2099-01-01T11:30:00Z",
      },
    ],
    user_roles: [{ user_id: ADMIN, role: "admin" }],
    store_audit_log: [],
    admin_audit_log: [],
  };
}

function makeClient(actor: string | null, service: boolean) {
  const rpc = async (name: string, args: Record<string, any> = {}) => {
    if (name === "has_role") {
      return {
        data: (H.db.user_roles ?? []).some(
          (r) => r.user_id === args._user_id && r.role === args._role,
        ),
        error: null,
      };
    }
    return { data: null, error: { message: `unknown rpc ${name}` } };
  };
  const from = (table: string) => {
    const filters: Array<(r: any) => boolean> = [];
    let pending: any = null;
    const run = (): { data: any; error: any } => {
      const rows = (H.db[table] ??= []);
      if (pending?.kind === "insert") {
        if (table === "store_audit_log" && H.failAudit)
          return { data: null, error: { message: "audit down" } };
        rows.push({ ...pending.payload });
        return { data: pending.payload, error: null };
      }
      const matches = rows.filter((r) => filters.every((f) => f(r)));
      return { data: matches, error: null };
    };
    const api: any = {
      select: () => api,
      eq: (col: string, value: unknown) => {
        filters.push((r) => r[col] === value);
        return api;
      },
      in: (col: string, values: unknown[]) => {
        filters.push((r) => values.includes(r[col]));
        return api;
      },
      order: () => api,
      limit: () => api,
      insert: (payload: any) => {
        pending = { kind: "insert", payload };
        return api;
      },
      maybeSingle: async () => {
        const r = run();
        return { data: Array.isArray(r.data) ? (r.data[0] ?? null) : r.data, error: r.error };
      },
      then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
        Promise.resolve(run()).then(resolve, reject),
    };
    return api;
  };
  return {
    from,
    rpc,
    auth: { getUser: async () => ({ data: { user: actor ? { id: actor } : null }, error: null }) },
    storage: {
      from: (bucket: string) => ({
        createSignedUrl: async (path: string, ttl: number) => {
          H.signedCalls.push({ bucket, path, ttl });
          return {
            data: { signedUrl: `https://storage.example/${bucket}/${path}?token=t-${ttl}` },
            error: null,
          };
        },
      }),
    },
    _service: service,
  };
}

function ctxFor(userId: string | null): ToolContext {
  return {
    isAuthenticated: () => userId !== null,
    getUserId: () => userId,
    getToken: () => userId ?? "",
  } as unknown as ToolContext;
}

function body(result: any): any {
  const sc = result.structuredContent;
  if (result.isError) return { error: true, code: sc?.error?.code, message: sc?.error?.message };
  return sc[Object.keys(sc)[0]];
}

function errorCode(result: any): string | null {
  return result.isError ? result.structuredContent.error.code : null;
}

function allText(result: any): string {
  return JSON.stringify(result.structuredContent) + JSON.stringify(result.content ?? []);
}

/** Any phone, email, storage path, raw receipt URL or reference string must never leave the tool. */
const FORBIDDEN_OUTPUT = [
  /\+60\d/,
  /@example\.com/,
  /receipt-secret-ref/,
  /raw-receipt/,
  /manual-payments/,
  /\bphone\b/i,
  /\bemail\b/i,
  /receipt_path/,
  /receipt_url/,
  /receipt_ocr\b/,
];

beforeEach(() => {
  process.env.SUPABASE_URL = "https://example.supabase.test";
  process.env.SUPABASE_PUBLISHABLE_KEY = "publishable-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-key";
  H.db = seed();
  H.signedCalls = [];
  H.failAudit = false;
  H.clientFor = (key: string, opts: any) => {
    if (key === "service-key") return makeClient(null, true);
    const auth: string = opts?.global?.headers?.Authorization ?? "";
    return makeClient(auth.replace("Bearer ", "") || null, false);
  };
});

describe("host_find_payment: a player is found by name, inside this session", () => {
  it("an exact name returns that player's payment with the check, flags and review state", async () => {
    const result = await (hostFindPayment as any).handler(
      { session_id: SESSION, player_name: "Ahmad" },
      ctxFor(HOST),
    );
    const data = body(result);
    expect(data.status).toBe("found");
    expect(data.player).toBe("Ahmad");
    expect(data.payments).toHaveLength(1);
    expect(data.payments[0]).toMatchObject({
      payment_id: PAY_A,
      status: "pending",
      approved: false,
      uploaded: true,
      needs_review: true,
      ai_receipt_check: "done",
    });
  });

  it("an approved, pay-at-venue payment reads as approved and not uploaded", async () => {
    const result = await (hostFindPayment as any).handler(
      { session_id: SESSION, user_id: SITI_1 },
      ctxFor(HOST),
    );
    const [pay] = body(result).payments;
    expect(pay).toMatchObject({
      payment_id: PAY_SITI,
      approved: true,
      uploaded: false,
      needs_review: false,
    });
  });

  it("an ambiguous name returns the candidate display names only and picks nobody", async () => {
    const result = await (hostFindPayment as any).handler(
      { session_id: SESSION, player_name: "siti" },
      ctxFor(HOST),
    );
    const data = body(result);
    expect(data.status).toBe("ambiguous");
    expect(data.candidates).toEqual(["Siti", "Siti"]);
    expect(data.payments).toBeUndefined();
    expect(allText(result)).not.toContain(SITI_1);
    expect(allText(result)).not.toContain(SITI_2);
  });

  it("a name that is not in this session is refused", async () => {
    const result = await (hostFindPayment as any).handler(
      { session_id: SESSION, player_name: "Nobody" },
      ctxFor(HOST),
    );
    expect(errorCode(result)).toBe("player_not_found");
  });

  it("a name from another session is not matched (a player only counts in THAT session)", async () => {
    H.db.profiles.push({
      id: STRANGER,
      display_name: "Outsider",
      phone: "+60199999999",
      email: "x@example.com",
    });
    const result = await (hostFindPayment as any).handler(
      { session_id: SESSION, player_name: "Outsider" },
      ctxFor(HOST),
    );
    expect(errorCode(result)).toBe("player_not_found");
  });

  it("no name and no user_id is refused", async () => {
    expect(errorCode(await (hostFindPayment as any).handler({ session_id: SESSION }, ctxFor(HOST)))).toBe(
      "player_required",
    );
  });

  it("a non-host player cannot look up payments, even their own", async () => {
    const result = await (hostFindPayment as any).handler(
      { session_id: SESSION, player_name: "Ahmad" },
      ctxFor(PAYER_A),
    );
    expect(errorCode(result)).toBe("forbidden");
  });

  it("an admin may look up a payment on another host's session", async () => {
    const result = await (hostFindPayment as any).handler(
      { session_id: SESSION, player_name: "Ahmad" },
      ctxFor(ADMIN),
    );
    expect(body(result).status).toBe("found");
  });

  it("the output never carries a phone, an email, a receipt path, a raw receipt URL or an OCR text", async () => {
    const result = await (hostFindPayment as any).handler(
      { session_id: SESSION, player_name: "Ahmad" },
      ctxFor(HOST),
    );
    const text = allText(result);
    for (const pattern of FORBIDDEN_OUTPUT) expect(text).not.toMatch(pattern);
  });
});

describe("host_list_payments: the console has no receipt images or links", () => {
  it("lists payments without personal data or receipt locations", async () => {
    const result = await (hostListPayments as any).handler({ session_id: SESSION }, ctxFor(HOST));
    expect(body(result).payments).toHaveLength(2);
    const text = allText(result);
    for (const pattern of FORBIDDEN_OUTPUT) expect(text).not.toMatch(pattern);
  });

  it("its description points to the receipt tool for a link", () => {
    expect(hostListPayments.description).toContain("host_get_payment_receipt");
    expect(hostListPayments.description).not.toContain(
      "Never returns phone numbers, emails or receipt images. Use",
    );
  });
});

describe("host_get_payment_receipt: a 10-minute link for host or admin only", () => {
  it("the host gets a signed link that expires in 600 seconds", async () => {
    const before = Date.now();
    const result = await (hostGetPaymentReceipt as any).handler({ payment_id: PAY_A }, ctxFor(HOST));
    const data = body(result);
    expect(data.receipt_link).toContain("https://storage.example/manual-payments/");
    expect(data.expires_in_seconds).toBe(600);
    const expiresMs = Date.parse(data.expires_at);
    expect(expiresMs - before).toBeGreaterThanOrEqual(600_000 - 2_000);
    expect(expiresMs - before).toBeLessThanOrEqual(600_000 + 5_000);
    expect(H.signedCalls).toEqual([{ bucket: "manual-payments", path: RECEIPT_PATH, ttl: 600 }]);
  });

  it("the read is audited before the link is returned, and the audit holds no link", async () => {
    await (hostGetPaymentReceipt as any).handler({ payment_id: PAY_A }, ctxFor(HOST));
    const audit = H.db.store_audit_log.find((r) => r.action === "mcp.host_get_payment_receipt");
    expect(audit).toMatchObject({ actor: HOST, entity_id: PAY_A });
    expect(audit.after).toMatchObject({ expires_in_seconds: 600, as_admin: false });
    expect(JSON.stringify(H.db.store_audit_log)).not.toContain("token=t-600");
    expect(JSON.stringify(H.db.store_audit_log)).not.toContain(RECEIPT_PATH);
  });

  it("an admin may open a receipt on another host's session, and the audit says so", async () => {
    const result = await (hostGetPaymentReceipt as any).handler({ payment_id: PAY_A }, ctxFor(ADMIN));
    expect(body(result).expires_in_seconds).toBe(600);
    expect(
      H.db.store_audit_log.find((r) => r.action === "mcp.host_get_payment_receipt").after.as_admin,
    ).toBe(true);
  });

  it("the paying player is refused, and so is any other signed-in user", async () => {
    expect(
      errorCode(await (hostGetPaymentReceipt as any).handler({ payment_id: PAY_A }, ctxFor(PAYER_A))),
    ).toBe("forbidden");
    expect(
      errorCode(await (hostGetPaymentReceipt as any).handler({ payment_id: PAY_A }, ctxFor(STRANGER))),
    ).toBe("forbidden");
    expect(H.signedCalls).toHaveLength(0);
  });

  it("no link is given when the audit row cannot be written (fail closed)", async () => {
    H.failAudit = true;
    const result = await (hostGetPaymentReceipt as any).handler({ payment_id: PAY_A }, ctxFor(HOST));
    expect(errorCode(result)).toBe("audit_failed");
    expect(allText(result)).not.toContain("https://storage.example");
  });

  it("a payment with no receipt says so and signs nothing", async () => {
    const result = await (hostGetPaymentReceipt as any).handler({ payment_id: PAY_SITI }, ctxFor(HOST));
    expect(errorCode(result)).toBe("no_receipt");
    expect(H.signedCalls).toHaveLength(0);
  });

  it("an unknown payment id is not found", async () => {
    const result = await (hostGetPaymentReceipt as any).handler(
      { payment_id: "66666666-6666-4666-8666-666666666666" },
      ctxFor(HOST),
    );
    expect(errorCode(result)).toBe("not_found");
  });

  it("the output carries no phone, email, storage path or payment reference beyond the link itself", async () => {
    const result = await (hostGetPaymentReceipt as any).handler({ payment_id: PAY_A }, ctxFor(HOST));
    const text = allText(result).replace(/https:\/\/storage\.example\/[^"]*/g, "");
    for (const pattern of FORBIDDEN_OUTPUT) expect(text).not.toMatch(pattern);
  });
});
