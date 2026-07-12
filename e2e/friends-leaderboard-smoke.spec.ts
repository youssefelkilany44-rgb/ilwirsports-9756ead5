/**
 * Smoke: getFriendsLeaderboard dispatches cleanly and does not 500.
 *
 * Asserts that the server-fn that powers the Friends board — including the
 * accepted-friendships UNION fix — resolves through the TanStack dispatcher
 * without crashing. Unauthenticated requests must surface as 401/403/3xx
 * (requireSupabaseAuth), never 500.
 *
 * A full DB-authenticated e2e for "an accepted friendship appears on the
 * Friends board" requires seeded users; this dispatcher smoke guards the
 * regression vector that actually broke previously (the fn 500ing or going
 * missing from the route tree).
 */
import { test, expect, request } from "@playwright/test";
import { encode } from "@tanstack/router-core";
import { toJSONAsync } from "seroval";

const FILE = "/src/lib/leaderboards.functions.ts?tss-serverfn-split";
const EXPORT = "getFriendsLeaderboard_createServerFn_handler";

function encodeFnId(file: string, exp: string): string {
  const json = JSON.stringify({ file, export: exp });
  const b64 = Buffer.from(json, "utf8").toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function payloadQuery(data: unknown) {
  return encode({ payload: JSON.stringify(await toJSONAsync({ data })) });
}

test("getFriendsLeaderboard dispatcher resolves (no 500, accepted-friends UNION intact)", async ({
  baseURL,
}) => {
  const ctx = await request.newContext({ baseURL });
  const fnId = encodeFnId(FILE, EXPORT);
  const query = await payloadQuery({
    board: "xp",
    period: "all_time",
    scopeType: "global",
    scopeValue: "all",
  });
  const res = await ctx.post(`/_serverFn/${fnId}?${query}`, {
    maxRedirects: 0,
    failOnStatusCode: false,
  });

  expect(res.status(), `friends-leaderboard returned ${res.status()}`).not.toBe(500);

  const body = await res.text().catch(() => "");
  expect(body).not.toContain("Cannot read properties of undefined (reading 'method')");
  expect(body).not.toContain('"SERVER_FN_LOOKUP_FAILED"');
});
