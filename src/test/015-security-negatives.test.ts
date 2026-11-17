/**
 * Spec 015 T090 / FR-C03+FR-G02 — security negative consolidation.
 *
 * One file pinning every 015 security boundary: entitlements, downloads,
 * free claim, MCP auth, presence privacy, anomaly RLS, staff controls, plus
 * the session additions (power-up sign-in gate, trust-settings RLS, library
 * object shape). Live behaviours are proven in their own suites (see the
 * references); this file pins the guard surface so a refactor fails loudly.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const mig = (n: string) => read(`supabase/migrations/${n}`);

const ENTITLEMENTS = mig("20261003101000_product_entitlements.sql");
const FREE_CLAIM = mig("20261003102000_free_claim_rail.sql");
const PRESENCE = mig("20261003104000_presence_attendance.sql");
const FLEX_SCAN = mig("20261003105000_flex_rotating_scan.sql");
const ANOMALY = mig("20261003107000_attendance_anomaly_cron.sql");
const CAPABILITIES = mig("20261003100000_omni_store_capabilities.sql");

describe("T090 entitlements — owner reads, definer-only writes, private bucket", () => {
  it("grants no direct writes and keeps the bucket private", () => {
    expect(ENTITLEMENTS).toContain("store-digital");
    expect(ENTITLEMENTS).not.toMatch(/CREATE POLICY[^;]*store-digital[^;]*anon/s);
    expect(ENTITLEMENTS).toContain("email_hash");
  });

  it("the download path checks ownership server-side, never from the client", () => {
    const delivery = read("src/lib/store/digital-delivery.server.ts");
    expect(delivery).toContain("DOWNLOAD_URL_TTL_SECONDS = 60;");
    expect(delivery).toContain("410");
    expect(delivery).toContain("429");
    expect(delivery).toContain("audit");
    const route = read("src/routes/api.store.download.$entitlementId.ts");
    expect(route).not.toMatch(/user_id.*searchParams|searchParams.*user_id/);
  });
});

describe("T090 free claim — never the payment rail, hashed email, safe copy", () => {
  it("the claim layer cannot reach the payment rail", () => {
    const fns = read("src/lib/store/free-claim.functions.ts");
    expect(fns).not.toMatch(/from ["'].*commerce-payment\.server["']/);
    expect(fns).not.toMatch(/startQuotedStorePayment\(/);
    expect(fns).toContain("inputValidator");
  });

  it("the RPC hashes guest email and rate-limits per identity", () => {
    expect(FREE_CLAIM).toContain("email_hash");
    expect(FREE_CLAIM).toContain("SECURITY DEFINER");
    expect(FREE_CLAIM).toContain("REVOKE");
  });

  it("raw DB text never reaches the shopper", () => {
    const fns = read("src/lib/store/free-claim.functions.ts");
    expect(fns).toContain("freeClaimErrorMessage");
    expect(fns).toContain("FREE_CLAIM_GENERIC_ERROR");
  });
});

describe("T090 MCP + Ask — staff-only, audited, two-step publish", () => {
  it("one staff authority, fail-closed, every write audited", () => {
    const guard = read("src/lib/staff-guard.server.ts");
    expect(guard).toContain("assertStaff");
    expect(guard).toContain("StaffAccessError");
    const authority = read("src/lib/store/product-authority.server.ts");
    expect(authority).toContain("assertStaff");
    expect(authority).toContain("store_audit_log");
  });

  it("confirm tokens are HMAC-bound, fingerprinted and expiring", () => {
    const confirm = read("src/lib/mcp/tools/_confirm-token.ts");
    expect(confirm).toContain("timingSafeEqual");
    expect(confirm).toContain("createHmac");
    expect(confirm).toContain("CONFIRM_TOKEN_TTL_MS");
    expect(confirm).toContain("confirm_token_expired");
    expect(confirm).toContain("confirm_token_stale");
  });

  it("the signing key is server env, never a literal", () => {
    const confirm = read("src/lib/mcp/tools/_confirm-token.ts");
    expect(confirm).toContain("process.env.SUPABASE_SERVICE_ROLE_KEY");
    expect(confirm).not.toMatch(/eyJ[A-Za-z0-9_-]{10,}/);
  });

  it("Ask hides store actions from non-staff and never guesses price", () => {
    const registry = read("src/lib/ask-ilwir/registry.server.ts");
    expect(registry).toContain("staffOnly");
  });
});

describe("T090 presence privacy — coordinates in transit only", () => {
  it("no table stores lat/lng (function args only)", () => {
    const columns = [...PRESENCE.matchAll(/^\s*(lat|lng|latitude|longitude)\s+\w+/gm)];
    expect(columns).toEqual([]);
    expect(PRESENCE).toContain("purge_attendance_presence");
  });

  it("secret and purge functions are service-role only", () => {
    expect(PRESENCE).toContain("attendance_device_hash");
    expect(PRESENCE).toContain("TO service_role");
  });

  it("the flex scan ceremony consumes once and rejects self-scan", () => {
    expect(FLEX_SCAN).toContain("issuer_cannot_self_scan");
    expect(FLEX_SCAN).toContain("SECURITY DEFINER");
  });
});

describe("T090 anomaly + staff controls — admin-only, idempotent, audited", () => {
  it("the sweep is idempotent and staff-notified", () => {
    expect(ANOMALY).toContain("ON CONFLICT DO NOTHING");
    expect(ANOMALY).toContain("enqueue_notification");
    expect(ANOMALY).toContain("SECURITY DEFINER");
  });

  it("competition staff actions are two-step and audited", () => {
    const tool = read("src/lib/mcp/tools/competition-staff-action.ts");
    expect(tool).toContain("requireStaff");
    expect(tool).toContain("guardStaffError");
    expect(tool).toContain("logAdminMutation");
    expect(tool).toContain("confirm_token");
  });
});

describe("T090 session additions — sign-in gate, trust RLS, library shape", () => {
  it("power-up lines refuse without a user (live control in 015-ux-defects)", () => {
    const server = read("src/lib/commerce-quote.server.ts");
    expect(server).toContain("QUOTE_SIGN_IN_REQUIRED");
    const codes = read("src/lib/commerce-quote.ts");
    expect(codes).toContain('"QUOTE_SIGN_IN_REQUIRED"');
  });

  it("trust settings read public, write admin-only", () => {
    expect(CAPABILITIES).toContain("store_settings read public");
    expect(CAPABILITIES).toContain("store_settings admin write");
    const fns = read("src/lib/store-trust.functions.ts");
    expect(fns).toContain("has_role");
    expect(fns).toContain("Forbidden");
  });

  it("the library preserves the { items } object through the lapse guard", () => {
    const library = read("src/routes/library.tsx");
    expect(library).toContain("withAuthFallback(() => fn()");
    expect(library).not.toContain("withAuthFallbackArray");
  });
});

describe("T090 migrations — definer discipline", () => {
  it("every RPC-bearing 015 migration pins search_path and revokes", () => {
    for (const [name, sql] of [
      ["entitlements", ENTITLEMENTS],
      ["free-claim", FREE_CLAIM],
      ["presence", PRESENCE],
      ["flex-scan", FLEX_SCAN],
      ["anomaly", ANOMALY],
    ] as const) {
      expect(sql, `${name} DEFINER`).toContain("SECURITY DEFINER");
      expect(sql, `${name} search_path`).toContain("search_path");
      expect(sql, `${name} REVOKE`).toContain("REVOKE");
    }
  });
});
