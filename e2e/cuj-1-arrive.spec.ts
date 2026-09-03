/**
 * CUJ-1 Arrive and belong (T073) — signed out, 375px + desktop.
 * Control: a REVOKED session must not reach personalised home.
 * Each step names the frozen SHA it measured.
 */
import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = "evidence-a3/raw/cuj";
let sha = "UNKNOWN";

async function measuredSha() {
  try {
    const r = await fetch("https://ilwirsports.app/version.json");
    return ((await r.json()).build ?? "UNKNOWN").slice(0, 9);
  } catch { return "UNKNOWN"; }
}

test.describe("CUJ-1 Arrive", () => {
  test.beforeAll(async () => { sha = await measuredSha(); });

  for (const vp of [{ w: 375, h: 667, name: "375px" }, { w: 1280, h: 800, name: "desktop" }]) {
    test(`anon landing @ ${vp.name}`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
      const page = await ctx.newPage();
      await page.goto("https://ilwirsports.app/", { waitUntil: "networkidle", timeout: 60_000 });
      await page.waitForTimeout(2_000);
      const body = ((await page.locator("body").textContent()) ?? "").trim();
      // Personalisation markers that must NOT appear for anon
      const personal = /Hi,?\s+[A-Z][a-z]+|My (Profile|Bookings)|Sign out|Log out|Welcome back,?\s+[A-Z]/i.test(body);
      const rendered = body.length > 200;
      console.log(`[CUJ-1@${sha}] anon ${vp.name}: chars=${body.length} personalised=${personal}`);
      expect(rendered, "anon landing renders").toBeTruthy();
      expect(personal, "anon landing must not personalise").toBeFalsy();
      await ctx.close();
    });
  }

  test("CONTROL: revoked session does not personalise", async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 } });
    await ctx.addInitScript(() => {
      localStorage.setItem(
        "sb-mvsmlwgemeyhdeaecimf-auth-token",
        JSON.stringify({
          access_token: "forged-revoked", refresh_token: "forged",
          user: { id: "00000000-0000-0000-0000-000000000000", aud: "authenticated" },
        }),
      );
    });
    const page = await ctx.newPage();
    await page.goto("https://ilwirsports.app/", { waitUntil: "domcontentloaded", timeout: 45_000 });
    await page.waitForTimeout(4_000);
    const body = ((await page.locator("body").textContent()) ?? "").trim();
    const personal = /Hi,?\s+[A-Z][a-z]+|member since|your upcoming|My (Profile|Bookings)/i.test(body);
    console.log(`[CUJ-1@${sha}] revoked: chars=${body.length} personalised=${personal}`);
    expect(personal, "revoked session must NOT reach personalised home").toBeFalsy();
    await ctx.close();
  });

  test.afterAll(async () => {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(join(OUT, "cuj-1-sha.txt"), sha);
  });
});
