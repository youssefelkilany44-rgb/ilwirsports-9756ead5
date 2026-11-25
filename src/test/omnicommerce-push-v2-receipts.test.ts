// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
const mock = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: mock.rpc } }));
vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
}));
import {
  signPushTrackCapability,
  verifyPushTrackCapability,
  signPushTrackToken,
  type PushTrackClaims,
} from "@/lib/push-track-token.server";
import { handlePushTrack } from "@/routes/api.public.push-track";
import { cleanupRejectedFcmRegistration } from "@/lib/fcm-registration.server";
import { pushTrackingUrl, recordPushClientEvent } from "@/lib/push-tracking-client";
import { pushMetricsCsv, pushReceiptRate } from "@/lib/push-metrics";
import { buildFcmPayload } from "@/lib/fcm.server";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const now = Math.floor(new Date("2026-11-25T04:00:00Z").getTime() / 1000);
const claims: PushTrackClaims = {
  v: 2,
  deliveryId: id(1),
  notificationId: id(2),
  campaignId: id(3),
  recipientId: id(4),
  registrationId: id(5),
  registrationVersion: id(6),
  exp: now + 3600,
};
const request = (body: unknown, origin = "https://ilwirsports.app") =>
  new Request("https://ilwirsports.app/api/public/push-track", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify(body),
  });
const body = () => ({
  campaignId: claims.campaignId,
  notificationId: claims.notificationId,
  trackToken: signPushTrackCapability(claims),
  type: "clicked",
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(now * 1000));
  vi.stubEnv("PUSH_TRACK_SECRET", "fixture-only-secret");
  mock.rpc.mockReset();
  mock.rpc.mockResolvedValue({
    data: { recorded: true, duplicate: false, metrics_version: 2 },
    error: null,
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("expiring delivery-bound tracking capability", () => {
  it("matches independent Node HMAC and binds all immutable identities", () => {
    const token = signPushTrackCapability(claims)!;
    const [version, payload, signature] = token.split(".");
    expect(version).toBe("v2");
    expect(signature).toBe(
      createHmac("sha256", "push-track:v2:fixture-only-secret").update(payload).digest("base64url"),
    );
    expect(verifyPushTrackCapability(token)).toEqual(claims);
  });
  it("rejects tampering, expiry, excessive validity, legacy and missing secret", () => {
    const token = signPushTrackCapability(claims)!;
    const altered = Buffer.from(JSON.stringify({ ...claims, recipientId: id(99) })).toString(
      "base64url",
    );
    expect(verifyPushTrackCapability(`v2.${altered}.${token.split(".")[2]}`)).toBeNull();
    expect(verifyPushTrackCapability(token, claims.exp)).toBeNull();
    expect(signPushTrackCapability({ ...claims, exp: now + 9 * 86400 })).toBeNull();
    expect(verifyPushTrackCapability(signPushTrackToken(claims.notificationId))).toBeNull();
    vi.stubEnv("PUSH_TRACK_SECRET", "");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    expect(signPushTrackCapability(claims)).toBeNull();
  });
});
describe("one atomic receipt RPC behind the public endpoint", () => {
  it("submits all bindings and acknowledges only a typed database receipt", async () => {
    const response = await handlePushTrack(request(body()));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, duplicate: false, metrics_version: 2 });
    expect(mock.rpc).toHaveBeenCalledTimes(1);
    expect(mock.rpc.mock.calls[0]).toEqual([
      "record_push_tracking_receipt",
      {
        p_delivery_id: claims.deliveryId,
        p_notification_id: claims.notificationId,
        p_campaign_id: claims.campaignId,
        p_recipient_id: claims.recipientId,
        p_registration_id: claims.registrationId,
        p_registration_version: claims.registrationVersion,
        p_expires_at: new Date(claims.exp * 1000).toISOString(),
        p_event: "clicked",
      },
    ]);
  });
  it("rejects forged campaign or notification bindings before the database", async () => {
    for (const changed of [
      { campaignId: id(99) },
      { notificationId: id(99) },
      { trackToken: signPushTrackToken(claims.notificationId) },
    ]) {
      expect((await handlePushTrack(request({ ...body(), ...changed }))).status).toBe(403);
    }
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it("keeps replay acknowledgement separate from a second increment", async () => {
    mock.rpc.mockResolvedValue({
      data: { recorded: true, duplicate: true, metrics_version: 2 },
      error: null,
    });
    expect(await (await handlePushTrack(request(body()))).json()).toEqual({
      ok: true,
      duplicate: true,
      metrics_version: 2,
    });
  });
  it.each([
    { data: null, error: null },
    { data: { recorded: true }, error: null },
    { data: null, error: { message: "private SQL failure" } },
  ])("refuses unverified database result %s", async (result) => {
    mock.rpc.mockResolvedValue(result);
    const response = await handlePushTrack(request(body()));
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private SQL");
  });
  it("returns binding failure without disclosing database details", async () => {
    mock.rpc.mockResolvedValue({
      data: null,
      error: { message: "push_receipt_binding_invalid private recipient" },
    });
    const response = await handlePushTrack(request(body()));
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("private recipient");
  });
  it("bounds request bytes, restricts methods/origins and supports native CORS", async () => {
    expect((await handlePushTrack(request({ blob: "a".repeat(4096) }))).status).toBe(413);
    expect((await handlePushTrack(request(body(), "https://other.invalid"))).status).toBe(403);
    expect(
      (await handlePushTrack(new Request("https://ilwirsports.app/api/public/push-track"))).status,
    ).toBe(405);
    const preflight = await handlePushTrack(
      new Request("https://ilwirsports.app/api/public/push-track", {
        method: "OPTIONS",
        headers: { origin: "capacitor://localhost" },
      }),
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("capacitor://localhost");
    expect(mock.rpc).not.toHaveBeenCalled();
  });
});
describe("registration cleanup and platform receipt semantics", () => {
  const registration = {
    id: id(5),
    user_id: id(4),
    token: "fixture-token",
    registration_version: id(6),
    platform: "web",
  };
  const rejection = {
    ok: false,
    status: 404,
    outcome: "rejected" as const,
    invalidToken: true,
    error: "fcm_unregistered",
  };
  it("CAS cleanup carries owner, token and exact version; stale owner is retained", async () => {
    mock.rpc.mockResolvedValue({ data: false, error: null });
    expect(await cleanupRejectedFcmRegistration(registration, rejection)).toBe(false);
    expect(mock.rpc).toHaveBeenCalledWith("delete_stale_fcm_registration", {
      p_id: id(5),
      p_user_id: id(4),
      p_token: "fixture-token",
      p_registration_version: id(6),
    });
  });
  it("never infers invalid tokens from raw text or general invalid arguments", async () => {
    for (const result of [
      { ...rejection, status: 400 },
      { ...rejection, error: "UNREGISTERED raw error" },
      { ...rejection, outcome: "unknown" as const },
      { ...rejection, invalidToken: false },
    ])
      expect(await cleanupRejectedFcmRegistration(registration, result)).toBe(false);
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it("never claims cleanup after a failed or untyped CAS reply", async () => {
    mock.rpc.mockResolvedValue({ data: null, error: { message: "unavailable" } });
    expect(await cleanupRejectedFcmRegistration(registration, rejection)).toBe(false);
  });
  it("uses one manual web display payload, preserving native OS alerts", () => {
    const input = {
      token: "fixture",
      title: "Title",
      body: "Body",
      notificationId: claims.notificationId,
      campaignId: claims.campaignId,
      trackingCapability: signPushTrackCapability(claims)!,
    };
    const web = buildFcmPayload({ ...input, platform: "web" }).message;
    expect(web.notification).toBeUndefined();
    expect(web.data).toMatchObject({ title: "Title", body: "Body" });
    expect(web.webpush).not.toHaveProperty("notification");
    for (const platform of ["android-apk", "ios-app"])
      expect(buildFcmPayload({ ...input, platform }).message.notification).toEqual({
        title: "Title",
        body: "Body",
      });
  });
  it("keeps urgent legacy web actions on the manual display path", () => {
    const web = buildFcmPayload({
      token: "fixture",
      title: "RSVP",
      body: "Reply",
      platform: "web",
      urgent: true,
      yesUrl: "/yes",
    }).message;
    expect(web.notification).toBeUndefined();
    expect(web.data).toMatchObject({ urgent: "1", yesUrl: "/yes", title: "RSVP" });
  });
  it("uses the hosted receipt endpoint in a bundled native shell", async () => {
    expect(pushTrackingUrl(true)).toBe("https://ilwirsports.app/api/public/push-track");
    expect(pushTrackingUrl(false)).toBe("/api/public/push-track");
    const fetch = vi.fn().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    vi.stubGlobal("window", { Capacitor: { isNativePlatform: () => true } });
    await recordPushClientEvent(body(), "received");
    expect(fetch.mock.calls[0][0]).toBe(pushTrackingUrl(true));
    expect(fetch.mock.calls[0][1]).toMatchObject({ credentials: "omit" });
    expect(JSON.parse(fetch.mock.calls[0][1].body).type).toBe("received");
  });
});
describe("truthful rates and export units", () => {
  it("leaves unknown/empty denominators blank instead of a fabricated zero percent", () => {
    expect(pushReceiptRate(null, 3)).toBeNull();
    expect(pushReceiptRate(0, 0)).toBeNull();
    expect(pushReceiptRate(0, 3)).toBe(0);
    expect(pushReceiptRate(1, 2)).toBe(0.5);
  });
  it("exports explicit device/recipient metric names and neutralizes formula text", () => {
    const csv = pushMetricsCsv([
      {
        id: id(1),
        title: "=formula",
        category: null,
        status: "sent",
        scheduled_at: null,
        sent_at: null,
        created_at: "2026-11-25",
        proof_state: "legacy_ambiguous",
        audience_complete: false,
        audience_device_count: null,
        audience_recipient_count: null,
        provider_started_count: null,
        provider_accepted_count: null,
        received_count: null,
        displayed_count: null,
        opened_count: null,
        clicked_count: null,
        permanent_failure_count: null,
        uncertain_count: null,
      } as never,
    ]);
    expect(csv).toContain("provider_accepted_count,received_count,displayed_count");
    expect(csv).toContain("'=formula");
    expect(csv).toContain("legacy_ambiguous");
    expect(csv.endsWith(",")).toBe(true);
  });
});
