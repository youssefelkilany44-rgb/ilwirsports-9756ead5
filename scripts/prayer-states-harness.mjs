/**
 * Captures the three prayer-card states from a local dev server.
 *
 *   BASE=http://localhost:8080 node scripts/prayer-states-harness.mjs
 *
 * The card fetches its own data, so this script intercepts the
 * getVenuePrayerContext server-function response and swaps in one payload per
 * state. It asserts on the rendered DOM (the Estimated chip is present only in
 * the calculated state) so a stale build fails instead of producing a pretty
 * but wrong screenshot.
 *
 * Writes /tmp/prayer-shots/{official,calculated,cannot}.png
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:8080";
const OUT = process.env.OUT ?? "/tmp/prayer-shots";
const SESSION = "527dda96-a25f-4c33-8c83-a3e9cfeeea6b";

const VENUE = {
  venue_name: "Arena Sukan KL",
  label: "Maghrib",
  prayer: "Maghrib",
  time: "19:07",
  before_kickoff: true,
  access_verified: true,
  tz: "Asia/Kuala_Lumpur",
  minutes_before_kickoff: 113,
};

const STATES = {
  official: {
    ...VENUE,
    authority: { kind: "official", label: "JAKIM", sublabel: "W.P. Kuala Lumpur" },
    estimated: false,
  },
  calculated: {
    ...VENUE,
    authority: { kind: "calculated", method: 3 },
    estimated: true,
  },
  cannot: {
    venue_name: "Arena Sukan KL",
    prayer: null,
    label: null,
    time: null,
    before_kickoff: false,
    access_verified: true,
    reason: "no_window",
  },
};

/** Replace the prayer context wherever it sits in the server-fn envelope. */
function patchEnvelope(text, payload) {
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return JSON.stringify({ result: payload });
  }
  const seen = [];
  const walk = (node) => {
    if (!node || typeof node !== "object") return node;
    if (Array.isArray(node)) return node.map(walk);
    if ("before_kickoff" in node) {
      seen.push(node);
      return { ...node, ...payload };
    }
    for (const [k, v] of Object.entries(node)) node[k] = walk(v);
    return node;
  };
  const patched = walk(body);
  return JSON.stringify(seen.length ? patched : { result: payload });
}

const browser = await chromium.launch();
mkdirSync(OUT, { recursive: true });
let failures = 0;

for (const [state, payload] of Object.entries(STATES)) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.route("**/*", async (route) => {
    const req = route.request();
    if (!/_serverFn|serverFn/.test(req.url()) || req.method() === "GET") return route.fallback();
    try {
      const res = await route.fetch();
      const text = await res.text();
      if (!/before_kickoff|prayer/i.test(text)) return route.fulfill({ response: res, body: text });
      await route.fulfill({
        status: 200,
        headers: { "content-type": "application/json" },
        body: patchEnvelope(text, payload),
      });
    } catch {
      await route.fulfill({
        status: 200,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ result: payload }),
      });
    }
  });

  await page.goto(`${BASE}/dev/prayer-states?state=${state}`, {
    waitUntil: "domcontentloaded",
    timeout: 120000,
  });
  const card = page.locator("text=Maghrib").first();
  await card.waitFor({ state: "visible", timeout: 60000 }).catch(() => {});

  const text = (await page.locator("body").innerText()).replace(/\s+/g, " ");
  const hasChip = /\bEstimated\b/i.test(text);
  const expectChip = state === "calculated";
  if (hasChip !== expectChip) {
    failures++;
    console.error(`[${state}] Estimated chip present=${hasChip}, expected ${expectChip}`);
  }
  if (state === "cannot" && !/cannot check/i.test(text)) {
    failures++;
    console.error(`[cannot] card does not say it cannot check`);
  }

  await page.screenshot({ path: `${OUT}/${state}.png`, fullPage: true });
  console.log(`[${state}] captured -> ${OUT}/${state}.png`);
  await page.close();
}

await browser.close();
if (failures) {
  console.error(`FAILED: ${failures} state assertion(s)`);
  process.exit(1);
}
console.log("OK: three states captured");
