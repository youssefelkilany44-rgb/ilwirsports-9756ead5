import { test, expect, request } from "@playwright/test";

// Smoke test for the TanStack server-fn dispatcher. We don't need an
// authenticated payload — we just need to prove the /_serverFn lookup +
// validator chain doesn't 500 from a version mismatch. A protected fn
// without auth should return a structured response (401/403/redirect)
// — NEVER a 500 "Cannot read properties of undefined (reading 'method')".
test("server-fn dispatcher resolves without 500", async ({ baseURL }) => {
  const ctx = await request.newContext({ baseURL });

  // getXpFeedPage in src/lib/profile.functions.ts — base64url of
  // { file: "/src/lib/profile.functions.ts?tss-serverfn-split",
  //   export: "getXpFeedPage_createServerFn_handler" }
  const fnId =
    "eyJmaWxlIjoiL3NyYy9saWIvcHJvZmlsZS5mdW5jdGlvbnMudHM_dHNzLXNlcnZlcmZuLXNwbGl0IiwiZXhwb3J0IjoiZ2V0WHBGZWVkUGFnZV9jcmVhdGVTZXJ2ZXJGbl9oYW5kbGVyIn0";

  const payload = encodeURIComponent(
    JSON.stringify({
      t: {
        t: 10,
        i: 0,
        p: {
          k: ["data"],
          v: [
            {
              t: 10,
              i: 1,
              p: {
                k: ["cursor", "limit", "reasons", "sort"],
                v: [
                  { t: 2, s: 0 },
                  { t: 0, s: 30 },
                  { t: 2, s: 0 },
                  { t: 1, s: "newest" },
                ],
              },
              o: 0,
            },
          ],
        },
        o: 0,
      },
      f: 63,
      m: [],
    }),
  );

  const res = await ctx.get(`/_serverFn/${fnId}?payload=${payload}`, {
    maxRedirects: 0,
    failOnStatusCode: false,
  });

  // Acceptable outcomes: 200 (cached anon redirect), 302/3xx (auth redirect),
  // 401/403 (auth rejection), 404 (fn renamed). Forbidden: 500 — that
  // indicates the @tanstack/* version-mismatch dispatcher crash.
  expect(res.status(), `dispatcher returned ${res.status()}`).not.toBe(500);

  if (res.status() >= 400 && res.status() < 500) {
    const body = await res.text().catch(() => "");
    expect(body).not.toContain("Cannot read properties of undefined (reading 'method')");
    expect(body).not.toContain('"unhandled":true,"message":"HTTPError"');
  }
});
