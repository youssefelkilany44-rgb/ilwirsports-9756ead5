/**
 * T190 — HitPay deprecated the `webhook` parameter on payment-request creation.
 *
 * Delivery is now governed entirely by the dashboard-registered endpoints
 * (Developers → Webhook Endpoints). The parameter is ignored, but leaving it in
 * the body is worse than removing it: a reader concludes the URL on that line is
 * what delivers the event, when nothing in the create call does. If the dashboard
 * endpoint is ever removed, the code looks correct while every payment silently
 * stops confirming.
 *
 * Three call sites sent it. This pins all three closed.
 *
 * Source: https://docs.hitpayapp.com/apis/guide/online-payments — FAQ, "Do I pass
 * a webhook URL in the API request?" ("deprecated and should not be used").
 * Accessed 2026-10-22.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// This file lives in src/test, so the repo root is two levels up.
const root = resolve(__dirname, "..", "..");

/** Every site that POSTs to /v1/payment-requests. */
const CREATE_SITES = [
  "src/lib/commerce-payment.server.ts",
  "src/lib/entry-checkout.server.ts",
  "src/lib/club-fees.functions.ts",
  // C2-05: flex league entry also POSTs to /v1/payment-requests and sent the deprecated key until this commit.
  "src/lib/flex-leagues.functions.ts",
] as const;

function read(rel: string): string {
  return readFileSync(resolve(root, rel), "utf8");
}

/** A form-encoded key named `webhook`, with a string or template value. */
const DEPRECATED_KEY = /webhook:\s*[`"']/;

describe("no payment-request body sends the deprecated webhook parameter", () => {
  for (const site of CREATE_SITES) {
    describe(site, () => {
      it("contains no `webhook:` form key", () => {
        const src = read(site);
        const hits: string[] = [];
        src.split("\n").forEach((line, i) => {
          if (DEPRECATED_KEY.test(line)) hits.push(`${site}:${i + 1}  ${line.trim()}`);
        });
        expect(hits, `deprecated webhook parameter still sent:\n${hits.join("\n")}`).toEqual([]);
      });

      it("still sends the fields that actually create the request", () => {
        // Guards the fix being "delete the whole body".
        const src = read(site);
        for (const field of ["amount", "currency", "reference_number", "redirect_url"]) {
          // A shorthand property (`currency,`) sends the same key as `currency: currency`; flex uses it.
          expect(src, `${site} lost ${field}`).toMatch(new RegExp(`${field}[:,]`));
        }
        expect(src, `${site} no longer posts to the payment-requests endpoint`).toContain(
          "hitpayPaymentRequestsUrl(mode)",
        );
      });

      it("names the dashboard as the only place delivery is configured", () => {
        const src = read(site);
        // The comment must point somewhere real, not just say "removed".
        expect(src, `${site} has no pointer to where webhooks are now configured`).toMatch(
          /Webhook Endpoints|dashboard/i,
        );
      });
    });
  }

  it("is not merely renamed — no other key carries the webhook URL", () => {
    for (const site of CREATE_SITES) {
      const src = read(site);
      // The URL may still appear in comments and in the route path; it must not
      // be a *value* being sent to HitPay.
      const asValue = src
        .split("\n")
        .filter((l) => /api\/public\/webhooks\/hitpay/.test(l))
        .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
        .filter((l) => !/import|from/.test(l));
      expect(asValue, `${site} still ships the webhook URL as a value:\n${asValue.join("\n")}`).toEqual([]);
    }
  });

  it("drops the now-dead origin parameter instead of leaving it to be reused", () => {
    // The signature took `origin` only to build the deprecated webhook URL. A
    // dead parameter is an invitation: someone rebuilds the URL later and the
    // deprecation comes back through the front door.
    const commerce = read("src/lib/commerce-payment.server.ts");
    expect(commerce).toContain(
      "export async function startQuotedStorePayment(order: any, email: string, redirectUrl: string)",
    );
    expect(commerce).not.toMatch(/startQuotedStorePayment\([^)]*origin/);
    for (const caller of ["src/lib/orders.functions.ts", "src/lib/guest-checkout.functions.ts"]) {
      expect(read(caller), `${caller} still passes a 4th origin argument`).not.toMatch(
        /startQuotedStorePayment\((?:[^()]|\([^()]*\))*,\s*origin\s*\)/,
      );
    }
  });
});
