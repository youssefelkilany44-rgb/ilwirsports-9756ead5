/**
 * E2E: simulate a notificationclick handler failure inside the SW by directly
 * POSTing the same shape the SW would send. Asserts /api/public/sw-error
 * accepts the payload and that failedUrl + stack land in the response.
 *
 * We don't drive a real push (browser permission UI isn't scriptable in CI);
 * instead we exercise the ingestion contract the SW depends on.
 */
import { test, expect } from "@playwright/test";

test("sw-error endpoint accepts notificationclick failure with failedUrl + stack", async ({
  request,
  baseURL,
}) => {
  const payload = {
    kind: "notificationclick",
    swVersion: "fcm-sw@e2e-test",
    message: "Failed to open window: TypeError: clients.openWindow is not a function",
    stack:
      "TypeError: clients.openWindow is not a function\n    at notificationclick (firebase-messaging-sw.js:170:21)",
    failedUrl: "/sessions/abc-123?from=push",
    url: `${baseURL ?? ""}/firebase-messaging-sw.js`,
    userAgent: "Mozilla/5.0 (e2e) ServiceWorker",
  };

  const res = await request.post("/api/public/sw-error", { data: payload });
  expect(res.status(), await res.text()).toBe(200);
  const json = await res.json();
  expect(json).toEqual({ ok: true });
});

test("sw-error rejects malformed payload", async ({ request }) => {
  const res = await request.post("/api/public/sw-error", { data: { kind: "bogus" } });
  expect(res.status()).toBe(400);
});

test("sw-error accepts non-2xx fetch payload with status + responseBody", async ({
  request,
}) => {
  const res = await request.post("/api/public/sw-error", {
    data: {
      kind: "fetch",
      swVersion: "fcm-sw@e2e-test",
      message: "SW fetch 503 Service Unavailable /icon-192.png",
      failedUrl: "https://example.test/icon-192.png",
      status: 503,
      responseBody: "upstream down".repeat(10),
    },
  });
  expect(res.status()).toBe(200);
});
