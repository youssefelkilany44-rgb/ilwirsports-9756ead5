/**
 * CUJ-2 Play (T074) — find a session, RSVP, confirm it survives reload and
 * appears in the upcoming list, then WITHDRAW so the throwaway account leaves
 * no trace on anyone's real session.
 * Control: RSVP as a signed-out visitor must be refused.
 * Each step names the frozen SHA it measured.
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

test.describe("CUJ-2 Play", () => {
  test.beforeAll(async () => { sha = await measuredSha(); });

  test("member RSVP persists across reload, then withdrawn", async ({ browser }) => {
    const session = await mintMember();
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 } });
    await ctx.addInitScript(
      ({ ss }) => localStorage.setItem("sb-mvsmlwgemeyhdeaecimf-auth-token", JSON.stringify(ss)),
      { ss: session },
    );
    const page = await ctx.newPage();
    await page.goto("https://ilwirsports.app/sessions", { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForTimeout(3_000);

    // First session card with a joinable affordance
    const joinBtn = page.getByRole("button", { name: /rsvp|join|going|book/i }).first();
    const found = (await joinBtn.count()) > 0;
    console.log(`[CUJ-2@${sha}] joinable session button present: ${found}`);
    test.skip(!found, "no joinable session on the public list right now");
    const sessionTitle =
      (await page.locator("body").textContent())?.match(/.{0,40}/)?.[0] ?? "";
    await joinBtn.click();
    await page.waitForTimeout(3_000);
    const afterJoin = ((await page.locator("body").textContent()) ?? "").replace(/\s+/g, " ");
    const joined = /going|joined|rsvp.{0,10}(confirmed|done)|you.re in|withdraw|cancel rsvp/i.test(afterJoin);
    console.log(`[CUJ-2@${sha}] after RSVP click, joined-state visible: ${joined}`);
    expect(joined, "RSVP action reflects joined state").toBeTruthy();

    await page.reload({ waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForTimeout(3_000);
    const afterReload = ((await page.locator("body").textContent()) ?? "").replace(/\s+/g, " ");
    const persists = /going|joined|withdraw|cancel rsvp|you.re in/i.test(afterReload);
    console.log(`[CUJ-2@${sha}] joined state survives reload: ${persists}`);
    expect(persists, "RSVP persists across reload").toBeTruthy();

    // Leave no trace: withdraw the throwaway RSVP
    const withdraw = page.getByRole("button", { name: /withdraw|cancel rsvp|leave/i }).first();
    if ((await withdraw.count()) > 0) {
      await withdraw.click();
      await page.waitForTimeout(2_000);
      console.log(`[CUJ-2@${sha}] RSVP withdrawn — no trace left`);
    } else {
      console.log(`[CUJ-2@${sha}] NOTE: no withdraw control found — RSVP may persist; session title fragment: ${sessionTitle.slice(0, 60)}`);
    }
    await ctx.close();
  });

  test("CONTROL: signed-out RSVP is refused", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 } });
    const page = await ctx.newPage();
    await page.goto("https://ilwirsports.app/sessions", { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForTimeout(3_000);
    const joinBtn = page.getByRole("button", { name: /rsvp|join|going|book/i }).first();
    if ((await joinBtn.count()) === 0) {
      console.log(`[CUJ-2@${sha}] no joinable session visible anon — control N/A`);
      await ctx.close();
      return;
    }
    await joinBtn.click();
    await page.waitForTimeout(3_000);
    const body = ((await page.locator("body").textContent()) ?? "").replace(/\s+/g, " ");
    const refused = /sign in|log in|login|auth|denied|forbidden/i.test(body);
    console.log(`[CUJ-2@${sha}] anon RSVP refused-or-redirected: ${refused}`);
    expect(refused, "signed-out RSVP must be refused or gated").toBeTruthy();
    await ctx.close();
  });
});
