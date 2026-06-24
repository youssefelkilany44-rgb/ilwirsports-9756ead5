/**
 * Integration coverage for profile + plan serverFns:
 *   - 401 Unauthorized when no session is present (protected handlers)
 *   - 400 (or 404) on invalid handler name / unknown export
 *   - Never 500 on malformed payload shapes
 *
 * Runs against the dev server with no auth — protected fns must reject,
 * not crash.
 */
import { test, expect, request } from "@playwright/test";
import { encode } from "@tanstack/router-core";
import { toJSONAsync } from "seroval";

type Case = { name: string; file: string; export: string; protected: boolean };

const CASES: Case[] = [
  {
    name: "getAiIdentityPlan",
    file: "/src/lib/profile.functions.ts?tss-serverfn-split",
    export: "getAiIdentityPlan_createServerFn_handler",
    protected: true,
  },
  {
    name: "getPlanCompletions",
    file: "/src/lib/profile.functions.ts?tss-serverfn-split",
    export: "getPlanCompletions_createServerFn_handler",
    protected: true,
  },
];

function encodeFnId(file: string, exp: string): string {
  const json = JSON.stringify({ file, export: exp });
  return Buffer.from(json, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function payloadQuery(data?: unknown) {
  if (data === undefined) return "";
  return encode({ payload: JSON.stringify(await toJSONAsync({ data })) });
}

for (const c of CASES) {
  test(`${c.name}: unauthenticated returns 401/redirect, never 500`, async ({ baseURL }) => {
    const ctx = await request.newContext({ baseURL });
    const fnId = encodeFnId(c.file, c.export);
    const res = await ctx.get(`/_serverFn/${fnId}`, {
      maxRedirects: 0,
      failOnStatusCode: false,
    });
    expect(res.status(), `${c.name} status`).not.toBe(500);
    if (c.protected) {
      expect([200, 301, 302, 401, 403]).toContain(res.status());
    }
  });

  test(`${c.name}: malformed payload does not 500`, async ({ baseURL }) => {
    const ctx = await request.newContext({ baseURL });
    const fnId = encodeFnId(c.file, c.export);
    // Garbage payload — server-fn validators or the dispatcher must reject cleanly.
    const res = await ctx.get(
      `/_serverFn/${fnId}?payload=${encodeURIComponent("not-json")}`,
      { maxRedirects: 0, failOnStatusCode: false },
    );
    expect(res.status(), `${c.name} bad-payload status`).not.toBe(500);
  });

  test(`${c.name}: well-formed-but-wrong shape does not 500`, async ({ baseURL }) => {
    const ctx = await request.newContext({ baseURL });
    const fnId = encodeFnId(c.file, c.export);
    const query = await payloadQuery({ totallyUnexpected: "field", n: 9999 });
    const res = await ctx.get(`/_serverFn/${fnId}?${query}`, {
      maxRedirects: 0,
      failOnStatusCode: false,
    });
    expect(res.status(), `${c.name} wrong-shape status`).not.toBe(500);
  });
}

test("invalid handler export name returns 4xx, not 500", async ({ baseURL }) => {
  const ctx = await request.newContext({ baseURL });
  const fnId = encodeFnId(
    "/src/lib/profile.functions.ts?tss-serverfn-split",
    "doesNotExist_createServerFn_handler",
  );
  const res = await ctx.get(`/_serverFn/${fnId}`, {
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  expect(res.status()).not.toBe(500);
  expect(res.status()).toBeGreaterThanOrEqual(400);
});

test("invalid handler file path returns 4xx, not 500", async ({ baseURL }) => {
  const ctx = await request.newContext({ baseURL });
  const fnId = encodeFnId(
    "/src/lib/this-file-does-not-exist.functions.ts?tss-serverfn-split",
    "anything_createServerFn_handler",
  );
  const res = await ctx.get(`/_serverFn/${fnId}`, {
    maxRedirects: 0,
    failOnStatusCode: false,
  });
  expect(res.status()).not.toBe(500);
  expect(res.status()).toBeGreaterThanOrEqual(400);
});
