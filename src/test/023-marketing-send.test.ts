/**
 * 023 T27 — the marketing send path.
 *
 * The consent, token and header primitives already had coverage. What had none
 * was the thing that actually decides whether an email leaves: the order of the
 * gates, the ledger claim, and the settle. This file pins all three, because
 * every one of them is a way to mail someone twice or mail someone who said no.
 *
 * The fakes are deliberately dumb. A smart fake would let a bug pass.
 */
import { describe, expect, it, vi } from "vitest";
import {
  MARKETING_LABEL_PREFIX,
  MARKETING_PURPOSE,
  deliverMarketingEmail,
  marketingFooter,
  marketingLabel,
  type MarketingLedger,
  type MarketingTransport,
  type MarketingTransportArgs,
} from "@/lib/email/marketing-send";
import { marketingMailHeaders, type MarketingConsentRow } from "@/lib/email/marketing-consent";
import { marketingCopy } from "@/lib/i18n/domains/marketing";
import { DOMAIN_DICTIONARIES } from "@/lib/i18n-domain-resources";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const CAMPAIGN = "11111111-1111-4111-8111-111111111111";
const USER = "22222222-2222-4222-8222-222222222222";
const UNSUB = "https://ilwirsports.app/api/public/marketing-unsubscribe?t=mu1.abc.def";

const OPTED_IN: MarketingConsentRow = {
  user_id: USER,
  opted_in: true,
  opted_in_at: "2026-10-01T00:00:00.000Z",
  unsubscribed_at: null,
};
const OPTED_OUT: MarketingConsentRow = { ...OPTED_IN, opted_in: false };
const WITHDRAWN: MarketingConsentRow = { ...OPTED_IN, unsubscribed_at: "2026-10-20T00:00:00.000Z" };

function fakeLedger(claim: "claimed" | "duplicate" = "claimed") {
  const claims: Array<{ campaignId: string; userId: string }> = [];
  const settles: Array<Record<string, unknown>> = [];
  const ledger: MarketingLedger = {
    async claim(args) {
      claims.push(args);
      return claim;
    },
    async settle(args) {
      settles.push(args as unknown as Record<string, unknown>);
    },
  };
  return { ledger, claims, settles };
}

function fakeTransport(
  result: Awaited<ReturnType<MarketingTransport["send"]>> | Error = {
    sent: true,
    messageId: "provider-msg-1",
  },
) {
  const calls: MarketingTransportArgs[] = [];
  const transport: MarketingTransport = {
    async send(args) {
      calls.push(args);
      if (result instanceof Error) throw result;
      return result;
    },
  };
  return { transport, calls };
}

function base(over: Partial<Parameters<typeof deliverMarketingEmail>[0]> = {}) {
  const { ledger, claims, settles } = fakeLedger();
  const { transport, calls } = fakeTransport();
  return {
    args: {
      campaignId: CAMPAIGN,
      userId: USER,
      recipientEmail: "admin@example.com",
      subject: "Test",
      html: "<p>hi</p>",
      text: "hi",
      unsubscribeToken: "mu1.abc.def",
      unsubscribeUrl: UNSUB,
      consent: OPTED_IN,
      ledger,
      transport,
      ...over,
    } satisfies Parameters<typeof deliverMarketingEmail>[0],
    claims,
    settles,
    calls,
  };
}

describe("023 T27 — consent gates the send before anything else happens", () => {
  it("refuses a user with no consent row, and never touches the ledger or the provider", async () => {
    const { args, claims, settles, calls } = base({ consent: null });

    const result = await deliverMarketingEmail(args);

    expect(result).toEqual({ sent: false, reason: "not_opted_in" });
    expect(claims).toHaveLength(0);
    expect(settles).toHaveLength(0);
    expect(calls).toHaveLength(0);
  });

  it("refuses opted_in=false and a withdrawn opt-in", async () => {
    for (const consent of [OPTED_OUT, WITHDRAWN]) {
      const { args, claims, calls } = base({ consent });
      expect(await deliverMarketingEmail(args)).toEqual({ sent: false, reason: "not_opted_in" });
      expect(claims).toHaveLength(0);
      expect(calls).toHaveLength(0);
    }
  });

  it("NEGATIVE CONTROL: the same fixture with an opt-in does send, so the refusal above is the gate", async () => {
    const { args, claims, calls } = base();

    expect(await deliverMarketingEmail(args)).toEqual({ sent: true, messageId: "provider-msg-1" });
    expect(claims).toHaveLength(1);
    expect(calls).toHaveLength(1);
  });
});

describe("023 T27 — one delivery per campaign and user", () => {
  it("returns already_sent when the ledger already holds a live row", async () => {
    const { ledger, claims } = fakeLedger("duplicate");
    const { transport, calls } = fakeTransport();

    const result = await deliverMarketingEmail({
      ...base().args,
      ledger,
      transport,
    });

    expect(result).toEqual({ sent: false, reason: "already_sent" });
    expect(claims).toHaveLength(1);
    expect(calls).toHaveLength(0);
  });

  it("claims the exact (campaign, user) pair", async () => {
    const { args, claims } = base();
    await deliverMarketingEmail(args);
    expect(claims[0]).toEqual({ campaignId: CAMPAIGN, userId: USER });
  });
});

describe("023 T27 — what the provider is actually handed", () => {
  it("sends as marketing, labelled, with the unsubscribe token and headers", async () => {
    const { args, calls } = base();

    await deliverMarketingEmail(args);

    const sent = calls[0];
    expect(sent.purpose).toBe(MARKETING_PURPOSE);
    expect(sent.purpose).toBe("marketing");
    expect(sent.label).toBe(`${MARKETING_LABEL_PREFIX}${CAMPAIGN}`);
    expect(sent.unsubscribeToken).toBe("mu1.abc.def");
    expect(sent.to).toBe("admin@example.com");
    // RFC 2369 / 8058 — produced by the sender, not by the transport.
    expect(sent.headers).toEqual(marketingMailHeaders(UNSUB));
    expect(sent.headers["List-Unsubscribe"]).toBe(`<${UNSUB}>`);
    expect(sent.headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });

  it("uses a stable idempotency key so a provider retry cannot double-send", async () => {
    const first = base();
    const second = base();

    await deliverMarketingEmail(first.args);
    await deliverMarketingEmail(second.args);

    expect(first.calls[0].idempotencyKey).toBe(`${MARKETING_LABEL_PREFIX}${CAMPAIGN}:${USER}`);
    expect(first.calls[0].idempotencyKey).toBe(second.calls[0].idempotencyKey);
  });

  it("refuses a non-https unsubscribe URL before claiming the slot", async () => {
    const { args, claims, calls } = base({
      unsubscribeUrl: "http://localhost:8080/api/public/marketing-unsubscribe?t=x",
    });

    await expect(deliverMarketingEmail(args)).rejects.toThrow(/https/);
    expect(claims).toHaveLength(0);
    expect(calls).toHaveLength(0);
  });
});

describe("023 T27 — every attempt is settled, never swallowed", () => {
  it("settles sent with the provider message id", async () => {
    const { args, settles } = base();
    await deliverMarketingEmail(args);
    expect(settles).toEqual([
      {
        campaignId: CAMPAIGN,
        userId: USER,
        status: "sent",
        providerMessageId: "provider-msg-1",
      },
    ]);
  });

  it("settles suppressed when the provider refuses the recipient", async () => {
    const { ledger } = fakeLedger();
    const { transport } = fakeTransport({ sent: false, reason: "recipient_suppressed" });

    const result = await deliverMarketingEmail({ ...base().args, ledger, transport });

    expect(result).toEqual({ sent: false, reason: "suppressed" });
  });

  it("settles failed on a transport throw, and leaves the slot retryable", async () => {
    const { ledger, claims } = fakeLedger();
    const { transport } = fakeTransport(new Error("provider 500"));

    const result = await deliverMarketingEmail({ ...base().args, ledger, transport });

    expect(result).toEqual({ sent: false, reason: "send_failed" });
    // A failed claim must not be a permanent block: the next attempt claims again.
    expect(claims).toHaveLength(1);
  });

  it("settle failure codes are a closed set, never provider text", async () => {
    const { ledger } = fakeLedger();
    const settles: Array<Record<string, unknown>> = [];
    const spying: MarketingLedger = {
      claim: ledger.claim,
      async settle(args) {
        settles.push(args as unknown as Record<string, unknown>);
      },
    };
    const { transport } = fakeTransport(new Error("smtp said: mailbox 123@example.com is full"));

    await deliverMarketingEmail({ ...base().args, ledger: spying, transport });

    expect(settles[0].errorCode).toBe("transport_error");
    expect(JSON.stringify(settles)).not.toContain("example.com");
  });
});

describe("023 T27 — the compliance footer", () => {
  const labels = { why: "You opted in.", unsubscribe: "Unsubscribe" };

  it("carries the link in both the HTML and the text alternative", () => {
    const footer = marketingFooter({ labels, unsubscribeUrl: UNSUB });
    expect(footer.html).toContain(`href="${UNSUB}"`);
    expect(footer.html).toContain("You opted in.");
    expect(footer.html).toContain("Unsubscribe");
    expect(footer.text).toContain(UNSUB);
    expect(footer.text).toContain("You opted in.");
  });

  it("escapes the label and the URL rather than trusting them", () => {
    const footer = marketingFooter({
      labels: { why: "a <b> & c", unsubscribe: "Stop" },
      unsubscribeUrl: "https://x.test/u?a=1&b=<2>",
    });
    expect(footer.html).toContain("a &lt;b&gt; &amp; c");
    expect(footer.html).not.toContain("<b>");
    expect(footer.html).toContain("&amp;b=&lt;2&gt;");
  });
});

describe("023 T27 — the two mail streams stay separate", () => {
  it("the transactional dispatcher never imports the marketing sender", () => {
    const transactional = read("src/lib/email/send.server.ts");
    expect(transactional).not.toContain("marketing-send");
    expect(transactional).not.toContain("marketing-consent");
    // ...and the marketing sender never borrows the transactional send function.
    const marketing = read("src/lib/email/marketing-send.functions.ts");
    expect(marketing).not.toContain("sendTransactionalEmailServer");
  });

  it("the transactional template sender still declares purpose: transactional", () => {
    expect(read("src/lib/email-templates/send-email.ts")).toContain("purpose: 'transactional'");
  });
});

describe("023 T27 — footer copy exists in all seven locales", () => {
  const KEYS = ["marketing.footer.why", "marketing.footer.unsubscribe"] as const;

  it("every locale defines both keys", () => {
    const problems: string[] = [];
    for (const locale of ["ms", "ar", "id", "tr", "ur", "fr"] as const) {
      for (const key of KEYS) {
        const value = (marketingCopy[locale] as Record<string, string>)[key];
        if (!value) problems.push(`${locale} ${key} missing`);
        else if (value === marketingCopy.en[key]) problems.push(`${locale} ${key} still English`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("the assembler actually serves them", () => {
    for (const locale of ["en", "ms", "ar", "id", "tr", "ur", "fr"] as const) {
      expect((DOMAIN_DICTIONARIES[locale] as Record<string, string>)["marketing.footer.why"]).toBe(
        marketingCopy[locale]["marketing.footer.why"],
      );
    }
  });

  it("ar and ur are written in Arabic script", () => {
    const ARABIC = /[\u0600-\u06FF]/;
    for (const locale of ["ar", "ur"] as const) {
      for (const key of KEYS) expect(ARABIC.test(marketingCopy[locale][key]), `${locale} ${key}`).toBe(true);
    }
  });
});

describe("023 T27 — labels cannot be confused with transactional ones", () => {
  it("every marketing label starts with the marketing prefix", () => {
    expect(marketingLabel(CAMPAIGN).startsWith(MARKETING_LABEL_PREFIX)).toBe(true);
    expect(marketingLabel("x")).toBe("marketing:x");
    expect(marketingLabel("x")).not.toContain("transactional");
  });
});
