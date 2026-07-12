import { test, expect, request } from "@playwright/test";
import { encode } from "@tanstack/router-core";
import { toJSONAsync } from "seroval";

// Smoke tests across multiple /_serverFn endpoints. We don't need
// authenticated payloads — we just need to prove the dispatcher
// resolves each fn without the version-mismatch crash:
//   "Cannot read properties of undefined (reading 'method')"
// A protected fn without auth should return 401/403/3xx, never 500.

type Case = { name: string; file: string; export: string };

const CASES: Case[] = [
  {
    name: "getXpFeedPage",
    file: "/src/lib/profile.functions.ts?tss-serverfn-split",
    export: "getXpFeedPage_createServerFn_handler",
  },
  {
    name: "getPlanCompletions",
    file: "/src/lib/profile.functions.ts?tss-serverfn-split",
    export: "getPlanCompletions_createServerFn_handler",
  },
  {
    name: "logAuthEvent",
    file: "/src/lib/auth-log.functions.ts?tss-serverfn-split",
    export: "logAuthEvent_createServerFn_handler",
  },
  {
    name: "listArticles",
    file: "/src/lib/admin-articles.functions.ts?tss-serverfn-split",
    export: "listArticles_createServerFn_handler",
  },
  {
    name: "getMyAttendancePass",
    file: "/src/lib/attendance.functions.ts?tss-serverfn-split",
    export: "getMyAttendancePass_createServerFn_handler",
  },
];

function encodeFnId(file: string, exp: string): string {
  const json = JSON.stringify({ file, export: exp });
  const b64 = Buffer.from(json, "utf8").toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function payloadQuery(data?: unknown) {
  if (data === undefined) return "";
  return encode({ payload: JSON.stringify(await toJSONAsync({ data })) });
}

for (const c of CASES) {
  test(`server-fn dispatcher: ${c.name} does not 500`, async ({ baseURL }) => {
    const ctx = await request.newContext({ baseURL });
    const fnId = encodeFnId(c.file, c.export);
    const representativeData =
      c.name === "getXpFeedPage"
        ? { cursor: null, limit: 1, reasons: null, sort: "newest" }
        : undefined;
    const query = await payloadQuery(representativeData);
    const res = await ctx.get(`/_serverFn/${fnId}${query ? `?${query}` : ""}`, {
      maxRedirects: 0,
      failOnStatusCode: false,
    });

    expect(res.status(), `${c.name} returned ${res.status()}`).not.toBe(500);

    if (res.status() >= 400 && res.status() < 500) {
      const body = await res.text().catch(() => "");
      expect(body, `${c.name} body shows dispatcher crash`).not.toContain(
        "Cannot read properties of undefined (reading 'method')",
      );
      expect(body, `${c.name} body shows SERVER_FN_LOOKUP_FAILED`).not.toContain(
        '"SERVER_FN_LOOKUP_FAILED"',
      );
    }
  });
}
