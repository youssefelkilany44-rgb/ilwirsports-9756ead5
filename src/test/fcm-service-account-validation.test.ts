/**
 * Validates that fcm.server's runtime guard surfaces a production-friendly
 * error message before any FCM HTTP exchange, for all three exit points:
 *   - sendFcmMessage
 *   - mintAccessToken (indirectly, via sendFcmMessage when SA is missing)
 *   - iidBatch (subscribeTokensToTopic / unsubscribeTokensFromTopic)
 *
 * If validation regresses, callers would see a generic "service_account_missing"
 * or a noisy OAuth failure, which would block ops from diagnosing FCM outages.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

async function freshImport() {
  vi.resetModules();
  return await import("@/lib/fcm.server");
}

describe("fcm.server service-account validation", () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch");

  beforeEach(() => {
    fetchSpy.mockReset();
    // Default: any unexpected network call fails the test.
    fetchSpy.mockImplementation(async () => {
      throw new Error("Network must not be reached when SA validation fails");
    });
  });

  afterEach(() => {
    if (ORIGINAL_ENV === undefined) delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    else process.env.FIREBASE_SERVICE_ACCOUNT_JSON = ORIGINAL_ENV;
  });

  it("validateServiceAccount: missing_env when FIREBASE_SERVICE_ACCOUNT_JSON is unset", async () => {
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const { validateServiceAccount, fcmConfigStatus } = await freshImport();
    const v = validateServiceAccount();
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.code).toBe("missing_env");
      expect(v.message).toMatch(/FIREBASE_SERVICE_ACCOUNT_JSON/);
    }
    const status = fcmConfigStatus();
    expect(status.serviceAccount).toBe(false);
    expect(status.serviceAccountErrorCode).toBe("missing_env");
    expect(status.serviceAccountError).toMatch(/not configured/i);
  });

  it("validateServiceAccount: invalid_json when env is not parseable", async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "{not-json";
    const { validateServiceAccount } = await freshImport();
    const v = validateServiceAccount();
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.code).toBe("invalid_json");
  });

  it("validateServiceAccount: missing_client_email / missing_private_key / missing_project_id", async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      private_key: "x",
      project_id: "p",
    });
    let mod = await freshImport();
    expect(mod.validateServiceAccount()).toMatchObject({ ok: false, code: "missing_client_email" });

    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      client_email: "a@b",
      project_id: "p",
    });
    mod = await freshImport();
    expect(mod.validateServiceAccount()).toMatchObject({ ok: false, code: "missing_private_key" });

    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      client_email: "a@b",
      private_key: "x",
    });
    mod = await freshImport();
    expect(mod.validateServiceAccount()).toMatchObject({ ok: false, code: "missing_project_id" });
  });

  it("validateServiceAccount: invalid_private_key_pem when PEM markers are missing", async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      client_email: "svc@proj.iam.gserviceaccount.com",
      private_key: "not-a-real-pem",
      project_id: "proj",
    });
    const { validateServiceAccount } = await freshImport();
    const v = validateServiceAccount();
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.code).toBe("invalid_private_key_pem");
      expect(v.message).toMatch(/BEGIN PRIVATE KEY/);
    }
  });

  it("sendFcmMessage returns the structured serviceAccountError without touching the network", async () => {
    delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const { sendFcmMessage } = await freshImport();
    const result = await sendFcmMessage({ token: "tok", title: "t", body: "b" });
    expect(result.ok).toBe(false);
    expect(result.status).toBe(0);
    expect(result.error).toMatch(/FIREBASE_SERVICE_ACCOUNT_JSON/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("subscribeTokensToTopic (iidBatch) returns the structured serviceAccountError", async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "{broken";
    const { subscribeTokensToTopic, unsubscribeTokensFromTopic } = await freshImport();
    const sub = await subscribeTokensToTopic("topic", ["tok"]);
    expect(sub.ok).toBe(false);
    expect(sub.error).toMatch(/valid JSON/);
    const unsub = await unsubscribeTokensFromTopic("topic", ["tok"]);
    expect(unsub.ok).toBe(false);
    expect(unsub.error).toMatch(/valid JSON/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("mintAccessToken (via sendFcmMessage) fails fast on invalid PEM without OAuth exchange", async () => {
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      client_email: "svc@proj.iam.gserviceaccount.com",
      private_key: "missing-pem",
      project_id: "proj",
    });
    const { sendFcmMessage } = await freshImport();
    const r = await sendFcmMessage({ token: "tok", title: "t", body: "b" });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/PEM/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
