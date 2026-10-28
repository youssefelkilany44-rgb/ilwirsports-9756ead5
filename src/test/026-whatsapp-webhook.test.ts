/* eslint-disable @typescript-eslint/no-explicit-any -- the fake client records arbitrary filter calls */
/**
 * 026 / lane N5 / T054 — the WhatsApp webhook receiver, executed directly.
 *
 * What it pins:
 *   - the handshake answers only with the configured token, and is closed while
 *     no token is configured;
 *   - the event endpoint is closed until the app secret exists, and refuses a
 *     body whose `X-Hub-Signature-256` does not verify — a forged "read" on a
 *     public endpoint would otherwise be free;
 *   - only a status is stored, matched on Meta's message id, and only when the
 *     row has not already moved past it (a late `delivered` cannot undo `read`);
 *   - inbound messages are ignored completely: the payload carries a phone
 *     number this app must not keep.
 *
 * Evidence class: LOCAL_TESTED (happy-dom + fake client). Not a Meta delivery.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  updates: [] as Array<{ payload: Record<string, unknown>; filters: Array<[string, unknown]> }>,
  failNextUpdate: false,
}));

vi.mock("@/integrations/supabase/client.server", () => {
  const from = () => {
    const filters: Array<[string, unknown]> = [];
    const builder: any = {
      update: (payload: Record<string, unknown>) => {
        builder.__payload = payload;
        return builder;
      },
      eq: (column: string, value: unknown) => {
        filters.push([column, value]);
        return builder;
      },
      in: (column: string, values: unknown) => {
        filters.push([`${column} in`, values]);
        return builder;
      },
      then: (resolve: (value: unknown) => unknown) => {
        const failed = h.failNextUpdate;
        h.failNextUpdate = false;
        h.updates.push({ payload: builder.__payload ?? {}, filters: [...filters] });
        return Promise.resolve(
          failed ? { data: null, error: { message: "boom" } } : { data: null, error: null },
        ).then(resolve);
      },
    };
    return builder;
  };
  return { supabaseAdmin: { from } };
});

import {
  extractStatusUpdates,
  handleWhatsAppEvent,
  handleWhatsAppVerification,
  statusesBelow,
  verifyWhatsAppSignature,
} from "@/lib/whatsapp/webhook.server";

const VERIFY_TOKEN = "verify-token-123";
const APP_SECRET = "app-secret-abc";
const MESSAGE_ID = "wamid.HBgM";

const ENV_KEYS = ["WHATSAPP_WEBHOOK_VERIFY_TOKEN", "WHATSAPP_APP_SECRET"];
const saved: Record<string, string | undefined> = {};

async function sign(raw: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(raw)));
  return `sha256=${[...signature].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function statusPayload(status: string, id = MESSAGE_ID) {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "waba-1",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "60123456789", phone_number_id: "10987654321" },
              statuses: [{ id, status, timestamp: "1793188504", recipient_id: "60123456789" }],
            },
          },
        ],
      },
    ],
  };
}

async function post(body: string, secret = APP_SECRET): Promise<Response> {
  return handleWhatsAppEvent(
    new Request("https://ilwirsports.app/api/public/whatsapp/webhook", {
      method: "POST",
      headers: { "x-hub-signature-256": await sign(body, secret) },
      body,
    }),
  );
}

beforeEach(() => {
  for (const key of ENV_KEYS) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
  h.updates = [];
  h.failNextUpdate = false;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

describe("T054 handshake", () => {
  function get(query: string): Promise<Response> {
    return handleWhatsAppVerification(
      new Request(`https://ilwirsports.app/api/public/whatsapp/webhook?${query}`),
    );
  }

  it("is closed while no verify token is configured", async () => {
    const response = await get("hub.mode=subscribe&hub.verify_token=x&hub.challenge=42");
    expect(response.status).toBe(503);
  });

  it("refuses a wrong token or a wrong mode", async () => {
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = VERIFY_TOKEN;
    expect((await get("hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42")).status).toBe(
      403,
    );
    expect(
      (await get("hub.mode=unsubscribe&hub.verify_token=verify-token-123&hub.challenge=42")).status,
    ).toBe(403);
    expect((await get("hub.mode=subscribe&hub.challenge=42")).status).toBe(403);
  });

  it("echoes the challenge for the configured token", async () => {
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = VERIFY_TOKEN;
    const response = await get(
      "hub.mode=subscribe&hub.verify_token=verify-token-123&hub.challenge=1158201444",
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("1158201444");
  });
});

describe("T054 event endpoint — closed until it can verify", () => {
  it("returns not_configured while no app secret exists", async () => {
    const response = await handleWhatsAppEvent(
      new Request("https://ilwirsports.app/api/public/whatsapp/webhook", {
        method: "POST",
        body: JSON.stringify(statusPayload("delivered")),
      }),
    );
    expect(response.status).toBe(503);
    expect(h.updates).toEqual([]);
  });

  it("refuses a missing or wrong signature", async () => {
    process.env.WHATSAPP_APP_SECRET = APP_SECRET;
    const body = JSON.stringify(statusPayload("delivered"));

    const unsigned = await handleWhatsAppEvent(
      new Request("https://ilwirsports.app/api/public/whatsapp/webhook", { method: "POST", body }),
    );
    expect(unsigned.status).toBe(401);

    const forged = await post(body, "some-other-secret");
    expect(forged.status).toBe(401);
    expect(h.updates).toEqual([]);
  });

  it("verifies a correct signature", async () => {
    process.env.WHATSAPP_APP_SECRET = APP_SECRET;
    const raw = JSON.stringify(statusPayload("sent"));
    expect(await verifyWhatsAppSignature(raw, await sign(raw, APP_SECRET), APP_SECRET)).toBe(true);
    expect(await verifyWhatsAppSignature(raw, await sign(raw, "other"), APP_SECRET)).toBe(false);
    expect(await verifyWhatsAppSignature(raw, "sha256=zz", APP_SECRET)).toBe(false);
    expect(await verifyWhatsAppSignature(raw, null, APP_SECRET)).toBe(false);
  });
});

describe("T054 event endpoint — status only, matched on the provider id", () => {
  beforeEach(() => {
    process.env.WHATSAPP_APP_SECRET = APP_SECRET;
  });

  it("stores the status against the message id and nothing else", async () => {
    const response = await post(JSON.stringify(statusPayload("delivered")));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, processed: 1 });
    expect(h.updates).toEqual([
      {
        payload: { status: "delivered" },
        filters: [
          ["provider_message_id", MESSAGE_ID],
          ["status in", ["queued", "sent"]],
        ],
      },
    ]);
  });

  it("never moves a row backwards", () => {
    expect(statusesBelow("sent")).toEqual(["queued"]);
    expect(statusesBelow("delivered")).toEqual(["queued", "sent"]);
    expect(statusesBelow("read")).toEqual(["queued", "sent", "delivered"]);
    expect(statusesBelow("failed")).toEqual(["queued", "sent"]);
  });

  it("ignores an inbound message entirely", async () => {
    const inbound = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "waba-1",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                messages: [
                  {
                    from: "60123456789",
                    id: MESSAGE_ID,
                    type: "text",
                    text: { body: "thanks!" },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    const response = await post(JSON.stringify(inbound));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, processed: 0 });
    expect(h.updates).toEqual([]);
    expect(JSON.stringify(h.updates)).not.toContain("60123456789");
  });

  it("ignores a status it does not store, and dedupes a repeated id", () => {
    expect(extractStatusUpdates(statusPayload("deleted"))).toEqual([]);

    const twice = {
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            { value: { statuses: [{ id: MESSAGE_ID, status: "delivered" }] } },
            { value: { statuses: [{ id: MESSAGE_ID, status: "read" }] } },
          ],
        },
      ],
    };
    expect(extractStatusUpdates(twice)).toEqual([
      { providerMessageId: MESSAGE_ID, status: "read" },
    ]);
  });

  it("rejects a signed but malformed body", async () => {
    const response = await post("{not json");
    expect(response.status).toBe(400);
    expect(h.updates).toEqual([]);
  });

  it("asks Meta to retry when the status cannot be stored", async () => {
    h.failNextUpdate = true;
    const response = await post(JSON.stringify(statusPayload("read")));
    expect(response.status).toBe(500);
  });
});
