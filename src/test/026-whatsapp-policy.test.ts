/**
 * 026 / lane N5 / T052 — the WhatsApp send gates and the one HTTP call.
 *
 * Everything here is executed, not asserted from source:
 *   - the four gates in `evaluateWhatsAppPolicy`, one at a time, and the order
 *     they report in;
 *   - the cap parser, including the values that must NOT remove the ceiling;
 *   - the gateway returning `not_configured` while the connector is unlinked,
 *     which is the state of this feature today;
 *   - the adapter's exact Cloud API request, and the classification of every
 *     failure without the recipient number appearing in the result.
 *
 * No network call is made: `fetchImpl` is injected. Evidence class:
 * LOCAL_TESTED. Not a live provider check — that needs the owner's connector
 * (026 T057).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_WHATSAPP_MONTHLY_CAP,
  evaluateWhatsAppPolicy,
  parseWhatsAppMonthlyCap,
  whatsappFlagEnabled,
  whatsappMonthStart,
  whatsappMonthlyCap,
  type WhatsAppPolicyInput,
} from "@/lib/whatsapp/policy.server";
import {
  deliverWhatsAppTemplate,
  whatsappConnectorConfig,
  whatsappConnectorConfigured,
} from "@/lib/whatsapp/gateway.server";
import {
  sendWhatsAppTemplate,
  whatsappMessagesUrl,
  whatsappTemplatePayload,
  type WhatsAppAdapterConfig,
  type WhatsAppTemplate,
} from "@/lib/whatsapp/adapter.server";

const ALLOWED: WhatsAppPolicyInput = {
  flagEnabled: true,
  connectorConfigured: true,
  optedIn: true,
  sentThisMonth: 0,
  monthlyCap: 950,
};

const CONFIG: WhatsAppAdapterConfig = {
  phoneNumberId: "10987654321",
  accessToken: "EAAG-test-token",
  graphVersion: "v21.0",
};

const TEMPLATE: WhatsAppTemplate = {
  name: "session_review_request",
  languageCode: "en",
  parameters: ["Yusuf", "Friday Football", "https://ilwirsports.app/sessions/abc"],
};

const PHONE = "+60123456789";

const saved: Record<string, string | undefined> = {};
const ENV_KEYS = [
  "WHATSAPP_REVIEW_LINKS",
  "WHATSAPP_MONTHLY_CAP",
  "WHATSAPP_PHONE_NUMBER_ID",
  "WHATSAPP_ACCESS_TOKEN",
  "WHATSAPP_GRAPH_VERSION",
];

beforeEach(() => {
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

describe("T052 policy — every gate blocks on its own", () => {
  it("allows only when all four gates pass", () => {
    expect(evaluateWhatsAppPolicy(ALLOWED)).toEqual({ allowed: true });
  });

  it("blocks on the capability flag first", () => {
    expect(evaluateWhatsAppPolicy({ ...ALLOWED, flagEnabled: false })).toEqual({
      allowed: false,
      reason: "flag_off",
    });
    // Even when the flag is the only failure, it wins over the others.
    expect(
      evaluateWhatsAppPolicy({
        flagEnabled: false,
        connectorConfigured: false,
        optedIn: false,
        sentThisMonth: 9999,
        monthlyCap: 950,
      }),
    ).toEqual({ allowed: false, reason: "flag_off" });
  });

  it("blocks when the connector is not configured", () => {
    expect(evaluateWhatsAppPolicy({ ...ALLOWED, connectorConfigured: false })).toEqual({
      allowed: false,
      reason: "not_configured",
    });
  });

  it("blocks a player who has not opted in", () => {
    expect(evaluateWhatsAppPolicy({ ...ALLOWED, optedIn: false })).toEqual({
      allowed: false,
      reason: "not_opted_in",
    });
  });

  it("blocks at the cap and allows one below it", () => {
    expect(evaluateWhatsAppPolicy({ ...ALLOWED, sentThisMonth: 950, monthlyCap: 950 })).toEqual({
      allowed: false,
      reason: "cap_reached",
    });
    expect(evaluateWhatsAppPolicy({ ...ALLOWED, sentThisMonth: 949, monthlyCap: 950 })).toEqual({
      allowed: true,
    });
  });
});

describe("T052 cap — a bad value never removes the ceiling", () => {
  it("defaults to 950 when unset or blank", () => {
    expect(DEFAULT_WHATSAPP_MONTHLY_CAP).toBe(950);
    expect(parseWhatsAppMonthlyCap(undefined)).toBe(950);
    expect(parseWhatsAppMonthlyCap(null)).toBe(950);
    expect(parseWhatsAppMonthlyCap("   ")).toBe(950);
  });

  it("reads a real number and floors a fractional one", () => {
    expect(parseWhatsAppMonthlyCap("100")).toBe(100);
    expect(parseWhatsAppMonthlyCap("12.7")).toBe(12);
  });

  it("falls back to the default for text, negatives and zero", () => {
    expect(parseWhatsAppMonthlyCap("abc")).toBe(950);
    expect(parseWhatsAppMonthlyCap("-5")).toBe(950);
    expect(parseWhatsAppMonthlyCap("0")).toBe(950);
    expect(parseWhatsAppMonthlyCap("Infinity")).toBe(950);
  });

  it("reads the cap from the environment", () => {
    expect(whatsappMonthlyCap()).toBe(950);
    process.env.WHATSAPP_MONTHLY_CAP = "40";
    expect(whatsappMonthlyCap()).toBe(40);
  });

  it("resets at midnight on the 1st in the market, not in UTC", () => {
    // 2026-10-28 12:00Z is 20:00 in Kuala Lumpur, still October.
    expect(whatsappMonthStart(new Date("2026-10-28T12:00:00Z"))).toBe("2026-09-30T16:00:00.000Z");
    // 2026-10-31 15:59Z is 23:59 MYT on the 31st; one minute later it is November.
    expect(whatsappMonthStart(new Date("2026-10-31T15:59:00Z"))).toBe("2026-09-30T16:00:00.000Z");
    expect(whatsappMonthStart(new Date("2026-10-31T16:00:00Z"))).toBe("2026-10-31T16:00:00.000Z");
  });
});

describe("T052 capability flag — off unless the owner sets it", () => {
  it("is off by default and for a falsey value", () => {
    expect(whatsappFlagEnabled()).toBe(false);
    for (const value of ["false", "0", "no", "off", "null", "undefined"]) {
      process.env.WHATSAPP_REVIEW_LINKS = value;
      expect(whatsappFlagEnabled()).toBe(false);
    }
  });

  it("turns on for a true value", () => {
    process.env.WHATSAPP_REVIEW_LINKS = "true";
    expect(whatsappFlagEnabled()).toBe(true);
  });
});

describe("T052 gateway — unlinked connector sends nothing", () => {
  it("reports no connector and returns not_configured without calling fetch", async () => {
    const fetchImpl = vi.fn();
    expect(whatsappConnectorConfig()).toBeNull();
    expect(whatsappConnectorConfigured()).toBe(false);
    expect(
      await deliverWhatsAppTemplate(PHONE, TEMPLATE, fetchImpl as unknown as typeof fetch),
    ).toEqual({
      status: "not_configured",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("needs both the number id and the token", () => {
    process.env.WHATSAPP_PHONE_NUMBER_ID = "10987654321";
    expect(whatsappConnectorConfigured()).toBe(false);
    process.env.WHATSAPP_ACCESS_TOKEN = "EAAG-test-token";
    expect(whatsappConnectorConfigured()).toBe(true);
    expect(whatsappConnectorConfig()?.graphVersion).toBe("v21.0");
  });

  it("sends through the injected fetch once configured", async () => {
    process.env.WHATSAPP_PHONE_NUMBER_ID = CONFIG.phoneNumberId;
    process.env.WHATSAPP_ACCESS_TOKEN = CONFIG.accessToken;
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ messages: [{ id: "wamid.ABC" }] }), { status: 200 }),
    );

    const result = await deliverWhatsAppTemplate(
      PHONE,
      TEMPLATE,
      fetchImpl as unknown as typeof fetch,
    );

    expect(result).toEqual({ status: "sent", providerMessageId: "wamid.ABC" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("passes a failure through without the recipient", async () => {
    process.env.WHATSAPP_PHONE_NUMBER_ID = CONFIG.phoneNumberId;
    process.env.WHATSAPP_ACCESS_TOKEN = CONFIG.accessToken;
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 429 }));

    const result = await deliverWhatsAppTemplate(
      PHONE,
      TEMPLATE,
      fetchImpl as unknown as typeof fetch,
    );

    expect(result).toEqual({ status: "failed", code: "rate_limited", retryable: true });
    expect(JSON.stringify(result)).not.toContain("60123456789");
  });
});

describe("T052 adapter — the request Meta expects", () => {
  it("builds the Cloud API URL and template payload", () => {
    expect(whatsappMessagesUrl(CONFIG)).toBe(
      "https://graph.facebook.com/v21.0/10987654321/messages",
    );
    expect(whatsappMessagesUrl({ ...CONFIG, graphVersion: "  " })).toBe(
      "https://graph.facebook.com/v21.0/10987654321/messages",
    );
    expect(whatsappTemplatePayload(PHONE, TEMPLATE)).toEqual({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: PHONE,
      type: "template",
      template: {
        name: "session_review_request",
        language: { code: "en" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: "Yusuf" },
              { type: "text", text: "Friday Football" },
              { type: "text", text: "https://ilwirsports.app/sessions/abc" },
            ],
          },
        ],
      },
    });
  });

  it("posts the payload with a bearer token and reads the message id", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ messages: [{ id: "wamid.XYZ" }] }), { status: 200 }),
    );

    const result = await sendWhatsAppTemplate(
      CONFIG,
      PHONE,
      TEMPLATE,
      fetchImpl as unknown as typeof fetch,
    );

    expect(result).toEqual({ ok: true, providerMessageId: "wamid.XYZ" });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v21.0/10987654321/messages");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer EAAG-test-token");
    expect(JSON.parse(String(init.body))).toEqual(whatsappTemplatePayload(PHONE, TEMPLATE));
  });

  it("treats a 2xx without a message id as a send", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 200 }));
    expect(
      await sendWhatsAppTemplate(CONFIG, PHONE, TEMPLATE, fetchImpl as unknown as typeof fetch),
    ).toEqual({ ok: true, providerMessageId: null });
  });

  it("classifies every failure and never echoes the number", async () => {
    const cases: { status: number; code: string; retryable: boolean }[] = [
      { status: 401, code: "unauthorized", retryable: false },
      { status: 403, code: "unauthorized", retryable: false },
      { status: 400, code: "rejected", retryable: false },
      { status: 429, code: "rate_limited", retryable: true },
      { status: 503, code: "server_error", retryable: true },
    ];

    for (const c of cases) {
      const fetchImpl = vi.fn(
        async () => new Response(`{"error":"${PHONE}"}`, { status: c.status }),
      );
      const result = await sendWhatsAppTemplate(
        CONFIG,
        PHONE,
        TEMPLATE,
        fetchImpl as unknown as typeof fetch,
      );
      expect(result).toEqual({
        ok: false,
        code: c.code,
        retryable: c.retryable,
        httpStatus: c.status,
      });
      expect(JSON.stringify(result)).not.toContain("60123456789");
    }
  });

  it("turns a network throw into a retryable failure instead of an exception", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new Error(`connect ECONNREFUSED for ${PHONE}`);
    });

    const result = await sendWhatsAppTemplate(
      CONFIG,
      PHONE,
      TEMPLATE,
      fetchImpl as unknown as typeof fetch,
    );

    expect(result).toEqual({ ok: false, code: "network", retryable: true, httpStatus: null });
    expect(JSON.stringify(result)).not.toContain("60123456789");
  });
});
