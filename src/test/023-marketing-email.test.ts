// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  MARKETING_HEADER_UNSUBSCRIBE,
  MARKETING_HEADER_UNSUBSCRIBE_POST,
  MARKETING_UNSUBSCRIBE_POST_VALUE,
  applyUnsubscribe,
  handleMarketingUnsubscribe,
  isMarketingOptedIn,
  marketingMailHeaders,
  selectMarketingAudience,
  signUnsubscribeToken,
  unsubscribeUrlFor,
  verifyUnsubscribeToken,
  type ConsentStore,
  type MarketingConsentRow,
} from "@/lib/email/marketing-consent";

// Repo-relative, like every other source-scanning test. A hardcoded absolute
// path made the whole separation block skip on any other machine.
const ROOT = process.cwd();
const SECRET = "marketing-test-secret-0123456789abcdef-0123456789";
const UID_A = "11111111-1111-4111-8111-111111111111";
const UID_B = "22222222-2222-4222-8222-222222222222";
const UID_C = "33333333-3333-4333-8333-333333333333";
const NOW = Date.parse("2026-10-26T10:00:00Z");

const row = (
  user_id: string,
  opted_in: boolean,
  unsubscribed_at: string | null = null,
): MarketingConsentRow => ({
  user_id,
  opted_in,
  opted_in_at: opted_in ? "2026-10-01T00:00:00Z" : null,
  unsubscribed_at,
});

describe("marketing consent is opt-in and defaults OFF", () => {
  it("a user with no consent row is excluded from the campaign audience", () => {
    const consents = new Map<string, MarketingConsentRow>();
    expect(selectMarketingAudience([UID_A, UID_B], consents)).toEqual([]);
    expect(isMarketingOptedIn(undefined)).toBe(false);
    expect(isMarketingOptedIn(null)).toBe(false);
  });

  it("a row with opted_in=false is excluded", () => {
    const consents = new Map([[UID_A, row(UID_A, false)]]);
    expect(selectMarketingAudience([UID_A], consents)).toEqual([]);
  });

  it("only explicitly opted-in, not-unsubscribed users are included, deduplicated, in input order", () => {
    const consents = new Map([
      [UID_A, row(UID_A, true)],
      [UID_B, row(UID_B, true, "2026-10-20T00:00:00Z")],
      [UID_C, row(UID_C, true)],
    ]);
    expect(selectMarketingAudience([UID_C, UID_A, UID_B, UID_A], consents)).toEqual([UID_C, UID_A]);
  });
});

describe("unsubscribe token flips consent off", () => {
  it("a valid token verifies to its user and applyUnsubscribe turns consent off", async () => {
    const token = await signUnsubscribeToken({ userId: UID_A, secret: SECRET, nowMs: NOW });
    const verified = await verifyUnsubscribeToken({ token, secret: SECRET, nowMs: NOW + 1000 });
    expect(verified).toEqual({ ok: true, userId: UID_A });

    const before = row(UID_A, true);
    const after = applyUnsubscribe(before, "2026-10-26T10:00:01.000Z");
    expect(after.opted_in).toBe(false);
    expect(after.unsubscribed_at).toBe("2026-10-26T10:00:01.000Z");
    expect(isMarketingOptedIn(after)).toBe(false);
    expect(selectMarketingAudience([UID_A], new Map([[UID_A, after]]))).toEqual([]);
  });

  it("handler: a valid one-click POST flips consent via the store and answers 200", async () => {
    const token = await signUnsubscribeToken({ userId: UID_A, secret: SECRET, nowMs: NOW });
    const calls: Array<{ userId: string; nowIso: string }> = [];
    const store: ConsentStore = {
      async unsubscribe(userId, nowIso) {
        calls.push({ userId, nowIso });
        return true;
      },
    };
    const res = await handleMarketingUnsubscribe({ token, secret: SECRET, nowMs: NOW, store });
    expect(res.status).toBe(200);
    expect(calls).toEqual([{ userId: UID_A, nowIso: new Date(NOW).toISOString() }]);
    expect(res.body).not.toContain(token);
  });
});

describe("tampered, expired or foreign tokens are refused", () => {
  it("a tampered payload is refused and the store is never touched", async () => {
    const token = await signUnsubscribeToken({ userId: UID_A, secret: SECRET, nowMs: NOW });
    const [prefix, payload, sig] = token.split(".");
    const forgedPayload = btoa(JSON.stringify({ v: 1, sub: UID_B, exp: 9999999999 }))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    const tampered = `${prefix}.${forgedPayload}.${sig}`;
    expect(payload).not.toBe(forgedPayload);
    expect(await verifyUnsubscribeToken({ token: tampered, secret: SECRET, nowMs: NOW })).toEqual({
      ok: false,
      error: "INVALID",
    });

    let touched = false;
    const store: ConsentStore = {
      async unsubscribe() {
        touched = true;
        return true;
      },
    };
    const res = await handleMarketingUnsubscribe({
      token: tampered,
      secret: SECRET,
      nowMs: NOW,
      store,
    });
    expect(res.status).toBe(400);
    expect(touched).toBe(false);
  });

  it("a token signed with another secret is refused", async () => {
    const token = await signUnsubscribeToken({ userId: UID_A, secret: SECRET, nowMs: NOW });
    const other = "a-different-marketing-secret-0123456789abcdef-99";
    expect(await verifyUnsubscribeToken({ token, secret: other, nowMs: NOW })).toEqual({
      ok: false,
      error: "INVALID",
    });
  });

  it("an expired token is refused", async () => {
    const token = await signUnsubscribeToken({
      userId: UID_A,
      secret: SECRET,
      nowMs: NOW,
      ttlSeconds: 3600,
    });
    const later = NOW + 3600 * 1000 + 1;
    expect(await verifyUnsubscribeToken({ token, secret: SECRET, nowMs: later })).toEqual({
      ok: false,
      error: "EXPIRED",
    });
  });

  it("garbage, missing and non-mu1 tokens are refused without throwing", async () => {
    for (const bad of [
      "",
      "mu1.only-two",
      "sa1.aaaa.bbbb",
      "not a token",
      "mu1..",
      "mu1.%%%.%%%",
    ]) {
      const v = await verifyUnsubscribeToken({ token: bad, secret: SECRET, nowMs: NOW });
      expect(v.ok).toBe(false);
    }
    const res = await handleMarketingUnsubscribe({
      token: null,
      secret: SECRET,
      nowMs: NOW,
      store: {
        async unsubscribe() {
          return true;
        },
      },
    });
    expect(res.status).toBe(400);
  });

  it("fails closed when the secret is missing or too short", async () => {
    const token = await signUnsubscribeToken({ userId: UID_A, secret: SECRET, nowMs: NOW });
    expect(await verifyUnsubscribeToken({ token, secret: undefined, nowMs: NOW })).toEqual({
      ok: false,
      error: "CONFIG",
    });
    expect(await verifyUnsubscribeToken({ token, secret: "short", nowMs: NOW })).toEqual({
      ok: false,
      error: "CONFIG",
    });
    const res = await handleMarketingUnsubscribe({
      token,
      secret: undefined,
      nowMs: NOW,
      store: {
        async unsubscribe() {
          throw new Error("must not run");
        },
      },
    });
    expect(res.status).toBe(503);
  });
});

describe("marketing mail headers", () => {
  it("carries List-Unsubscribe and RFC 8058 one-click POST headers", () => {
    const url = unsubscribeUrlFor("https://ilwirsports.app", "mu1.abc.def");
    const headers = marketingMailHeaders(url);
    expect(headers[MARKETING_HEADER_UNSUBSCRIBE]).toBe(`<${url}>`);
    expect(headers[MARKETING_HEADER_UNSUBSCRIBE_POST]).toBe("List-Unsubscribe=One-Click");
    expect(MARKETING_UNSUBSCRIBE_POST_VALUE).toBe("List-Unsubscribe=One-Click");
    expect(url.startsWith("https://ilwirsports.app/api/public/marketing-unsubscribe?t=")).toBe(
      true,
    );
  });

  it("refuses a non-https unsubscribe URL", () => {
    expect(() => marketingMailHeaders("http://ilwirsports.app/x")).toThrow();
  });
});

describe("transactional mail path is untouched", () => {
  it("the transactional dispatcher and templates do not import the marketing module", () => {
    const files = [
      "src/lib/email/send.server.ts",
      "src/lib/email/router.ts",
      "src/lib/email-templates/send-email.ts",
      "src/lib/email-templates/registry.ts",
    ];
    for (const f of files) {
      const src = readFileSync(join(ROOT, f), "utf8");
      expect(src, f).not.toContain("marketing-consent");
      expect(src, f).not.toContain("List-Unsubscribe");
    }
    const send = readFileSync(join(ROOT, "src/lib/email/send.server.ts"), "utf8");
    expect(send).toContain("sendTemplateEmail");
  });
});
