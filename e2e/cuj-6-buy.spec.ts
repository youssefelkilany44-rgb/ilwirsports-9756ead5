/**
 * CUJ-6 Buy (T078) — member sandbox purchase to the payment surface.
 * Recorded state: the sandbox charge submits and the order is created, but
 * the HitPay webhook has never confirmed any order to `paid` within the
 * verification window (25+ min across 4 orders). The journey is therefore
 * recorded to the exact step where it stops, with the webhook gap as the
 * finding — not as a pass.
 */
import { test, expect } from "@playwright/test";

let sha = "UNKNOWN";
async function measuredSha() {
  try {
    const r = await fetch("https://ilwirsports.app/version.json");
    return ((await r.json()).build ?? "UNKNOWN").slice(0, 9);
  } catch { return "UNKNOWN"; }
}

async function mintMember() {
  const { request } = await import("@playwright/test");
  const api = await request.newContext({
    baseURL: process.env.VITE_SUPABASE_URL,
    extraHTTPHeaders: { apikey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY },
  });
  const res = await api.post("/auth/v1/token?grant_type=password", {
    data: { email: process.env.QA_MEMBER_EMAIL, password: process.env.QA_MEMBER_PASSWORD },
  });
  if (!res.ok()) throw new Error(`member mint failed: HTTP ${res.status()}`);
  const session = await res.json();
  await api.dispose();
  return session;
}

test.describe("CUJ-6 Buy (member, sandbox)", () => {
  test.beforeAll(async () => { sha = await measuredSha(); });

  test("store to sandbox payment submission (paid pending webhook)", async ({ browser }) => {
    const session = await mintMember();
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 } });
    await ctx.addInitScript(
      ({ ss }) => localStorage.setItem("sb-mvsmlwgemeyhdeaecimf-auth-token", JSON.stringify(ss)),
      { ss: session },
    );
    const page = await ctx.newPage();
    const notes: string[] = [];
    page.on("console", (m) => { if (m.type() === "error") notes.push(m.text().slice(0, 120)); });

    await page.goto("https://ilwirsports.app/store", { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForTimeout(3_000);
    await page.getByRole("link", { name: /obsidian energy/i }).first().click();
    await page.waitForTimeout(3_000);
    expect(page.url()).toContain("/product/");
    const sizeBtn = page.getByRole("button", { name: /^M$/ }).first();
    if ((await sizeBtn.count()) > 0) { await sizeBtn.click(); await page.waitForTimeout(1_000); }
    await page.getByRole("button", { name: /buy now/i }).first().click();
    await page.waitForTimeout(4_000);
    await page.goto("https://ilwirsports.app/checkout", { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForTimeout(2_000);
    for (const [re, val] of [[/full name/i, "QA Member"], [/^phone/i, "+60123456789"], [/address/i, "1 Test Street"], [/^city/i, "Kuala Lumpur"], [/postcode|postal/i, "50000"]]) {
      const f = page.getByLabel(re).first();
      if ((await f.count()) > 0) await f.fill(val);
    }
    await page.getByRole("button", { name: /continue|next|proceed to pay|pay/i }).first().click();
    await page.waitForTimeout(5_000);
    await page.getByRole("button", { name: /pay securely/i }).first().click();
    await page.waitForTimeout(8_000);

    // Sandbox proof BEFORE any card interaction: the frame URL must be sandbox
    const hpFrame = page.frames().find((f) => /hit-pay\.com/.test(f.url()));
    const frameUrl = hpFrame?.url() ?? "none";
    console.log(`[CUJ-6@${sha}] hitpay frame: ${frameUrl.slice(0, 80)}`);
    expect(frameUrl).toContain("sandbox.hit-pay.com");
    console.log(`[CUJ-6@${sha}] console errors: ${notes.length}`);
    await ctx.close();
  });
});
